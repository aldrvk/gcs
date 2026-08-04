# Dynamic Network Architecture — Zero-Config GCS Telemetry Bridge

> **Version**: 1.0 · **Sprint**: 5 · **Last Updated**: 2026-07-21

## Table of Contents

1. [Problem Statement](#problem-statement)
2. [Architectural Overview](#architectural-overview)
3. [Connection State Machine](#connection-state-machine)
4. [Auto-Discovery Protocol](#auto-discovery-protocol)
5. [Implementation Guide — Node.js Server](#implementation-guide--nodejs-server)
6. [Implementation Guide — Ubuntu VM (MAVProxy)](#implementation-guide--ubuntu-vm-mavproxy)
7. [Configuration Reference](#configuration-reference)
8. [Network Topology Diagrams](#network-topology-diagrams)
9. [Troubleshooting Guide](#troubleshooting-guide)
10. [Security Considerations](#security-considerations)

---

## Problem Statement

### The Static IP Trap

The original GCS telemetry bridge relied on **hardcoded static IP addresses** at three critical coupling points:

| Component | Hardcoded Value | Failure Scenario |
|---|---|---|
| `.env` → `SITL_HOST` | `192.168.252.5` | Node.js sends heartbeats to stale IP |
| `server.js` → `writeMavlink()` | `SITL_HOST:14550` | All outbound MAVLink → black hole |
| MAVProxy startup | `--out udp:192.168.x.x:14550` | Telemetry never reaches the bridge |

**Every Wi-Fi network change** (home → office → hotspot) assigns new DHCP IPs to both the Mac host and the UTM Ubuntu guest, breaking the telemetry bridge and requiring manual reconfiguration.

### Design Goal

**Zero-config, network-agnostic operation.** The GCS bridge must:

- ✅ Start with **no pre-configured drone IP**
- ✅ **Auto-discover** the drone from the first incoming MAVLink HEARTBEAT
- ✅ **Detect network changes** and rebind to the new drone IP mid-session
- ✅ **Recover gracefully** from heartbeat loss via a state machine
- ✅ Maintain **backward compatibility** via `DISCOVERY_MODE=static`

---

## Architectural Overview

### Before (Static)

```
┌──────────────────────┐         ┌──────────────────────┐
│   Mac Host           │         │   Ubuntu VM (UTM)    │
│                      │         │                      │
│  server.js           │  UDP    │  SITL + MAVProxy     │
│  SITL_HOST=          │◄───────►│  --out udp:          │
│   192.168.252.5      │  14550  │   192.168.252.4:     │
│  (hardcoded)         │         │   14550 (hardcoded)  │
└──────────────────────┘         └──────────────────────┘
         ❌ Breaks on DHCP change
```

### After (Dynamic Discovery)

```
┌──────────────────────┐         ┌──────────────────────┐
│   Mac Host           │         │   Ubuntu VM (UTM)    │
│                      │         │                      │
│  server.js           │  UDP    │  SITL + MAVProxy     │
│  droneEndpoint=null  │◄───────►│  vm-autoroute.sh     │
│  → auto-learns from  │  14550  │  → auto-detects      │
│    rinfo.address     │         │    gateway IP         │
└──────────────────────┘         └──────────────────────┘
         ✅ Works on any network
```

---

## Connection State Machine

The bridge operates in one of three connection states:

```
                    ┌─────────────────────────────────────┐
                    │                                     │
                    ▼                                     │
            ┌──────────────┐   HEARTBEAT from sysid=1    │
    Start──►│  DISCOVERING  │────────────────────────────►│
            │  (broadcast   │   (cache rinfo as endpoint) │
            │   heartbeats) │                             │
            └──────────────┘                              │
                    ▲                                     │
                    │                              ┌──────┴───────┐
                    │  Clear endpoint,             │  CONNECTED    │
                    │  restart broadcast            │  (unicast     │
                    │  (auto mode only)             │   heartbeats) │
                    │                              └──────┬───────┘
            ┌───────┴──────┐                             │
            │    STALE      │◄────────────────────────────┘
            │  (no HB for   │   No heartbeat for
            │   5 seconds)  │   STALE_TIMEOUT_MS
            └──────────────┘
```

### State Descriptions

| State | Behavior | Heartbeat Target | Duration |
|---|---|---|---|
| **DISCOVERING** | Broadcast GCS heartbeats to `255.255.255.255:14550`. Wait for any HEARTBEAT from sysid=1. | Broadcast | Until first HEARTBEAT |
| **CONNECTED** | Unicast heartbeats to cached `droneEndpoint`. Process all MAVLink normally. If source IP changes → rebind. | Cached endpoint | Until heartbeat timeout |
| **STALE** | Heartbeat lost. In `auto` mode: clear endpoint → transition to DISCOVERING. In `static` mode: wait for reconnection at same IP. | Previous or broadcast | Until re-acquired |

### Frontend Notifications

The state machine broadcasts `CONN_STATE` messages to all WebSocket clients:

```json
{
    "type": "CONN_STATE",
    "state": "CONNECTED",
    "reason": "Drone discovered at 192.168.64.4:14550",
    "time": 1721544000000
}
```

---

## Auto-Discovery Protocol

### How It Works (Node.js Side)

The discovery operates at the **raw UDP layer**, inspecting packet headers before MAVLink parsing. Both **MAVLink v1 and v2** formats are supported:

```
Incoming UDP Packet
       │
       ▼
┌──────────────────────────────────────┐
│ Check raw MAVLink header             │
│                                      │
│ v1: data[0]=0xFE, data[3]=sysid,    │
│     data[5]=msgid                    │
│                                      │
│ v2: data[0]=0xFD, data[5]=sysid,    │
│     data[7..9]=msgid (24-bit)        │
└──────────┬───────────────────────────┘
           │
     Is HEARTBEAT (msgid=0)
     from sysid=1?
           │
     ┌─────┴─────┐
     │YES        │NO
     ▼            ▼
┌─────────────┐  Continue to
│ Cache rinfo │  mavReceiver.parse()
│ .address    │
│ .port       │
│ as endpoint │
└─────────────┘
```

### Header Field Reference

| Field | MAVLink v1 (`0xFE`) | MAVLink v2 (`0xFD`) |
|---|---|---|
| Magic | `data[0]` | `data[0]` |
| Payload length | `data[1]` | `data[1]` |
| Sequence | `data[2]` | `data[4]` |
| System ID | `data[3]` | `data[5]` |
| Component ID | `data[4]` | `data[6]` |
| Message ID | `data[5]` (8-bit) | `data[7..9]` (24-bit LE) |

**Why raw header inspection?** The MAVLink npm library parses asynchronously. By inspecting the raw byte header at the UDP layer, we can discover the endpoint **before** the parser even processes the packet — zero latency.

### How It Works (VM Side)

The `vm-launch-sitl.sh` script (replaces `vm-autoroute.sh`):

1. Runs `ip route show default` to find the gateway IP (= Mac host in UTM Shared Network)
2. Launches `sim_vehicle.py` with `--out=udp:<gateway-ip>:14550` injected
3. By default uses SITL's **built-in physics engine** (no Gazebo dependency)
4. Use `--gazebo` flag only if Gazebo is running and connected

> **⚠️ Gazebo Dependency Warning:** The `-f gazebo-iris` frame requires Gazebo simulator to be running and connected via UDP ports 9002/9003. Without Gazebo, SITL will not generate heartbeats or telemetry. If you don't need Gazebo's 3D visualization, use the default SITL physics by omitting the frame flag.

---

## Implementation Guide — Node.js Server

### Key Code Changes in `server.js`

#### 1. Configuration (replaces static `SITL_HOST`)

```javascript
// Sprint 5: Dynamic discovery — SITL_HOST is now optional.
const DISCOVERY_MODE = (process.env.DISCOVERY_MODE || 'auto').toLowerCase();
const SITL_HOST = process.env.SITL_HOST || null;
const STALE_TIMEOUT_MS = parseInt(process.env.STALE_TIMEOUT_MS, 10) || 5000;
const DISCOVERY_BROADCAST_ADDR = process.env.DISCOVERY_BROADCAST_ADDR || '255.255.255.255';
```

#### 2. Dynamic Endpoint State

```javascript
// Endpoint learned from incoming HEARTBEAT rinfo
let droneEndpoint = DISCOVERY_MODE === 'static'
    ? { address: SITL_HOST, port: SITL_UDP_PORT }
    : null;

const ConnState = { DISCOVERING: 'DISCOVERING', CONNECTED: 'CONNECTED', STALE: 'STALE' };
let connectionState = ConnState.DISCOVERING;
```

#### 3. UDP Auto-Discovery (raw header inspection)

```javascript
mavSocket.on('message', (data, rinfo) => {
    // MAVLink v1: [0xFE, len, seq, sysid, compid, msgid, ...]
    if (data.length >= 6 && data[0] === 0xFE && data[5] === 0 && data[3] === 1) {
        const sender = `${rinfo.address}:${rinfo.port}`;

        if (!droneEndpoint) {
            droneEndpoint = { address: rinfo.address, port: rinfo.port };
            transitionTo(ConnState.CONNECTED, `Drone discovered at ${sender}`);
        } else if (droneEndpoint.address !== rinfo.address) {
            // Network switch detected — rebind
            droneEndpoint = { address: rinfo.address, port: rinfo.port };
            transitionTo(ConnState.CONNECTED, `Rebind to ${sender}`);
        }
    }
    mavReceiver.parse(data);
});
```

#### 4. Smart Heartbeat Sender

```javascript
// Broadcast during discovery, unicast when connected
if (droneEndpoint) {
    mavSocket.send(msg.buffer, droneEndpoint.port, droneEndpoint.address);
} else if (DISCOVERY_MODE !== 'static') {
    mavSocket.send(msg.buffer, SITL_UDP_PORT, DISCOVERY_BROADCAST_ADDR);
}
```

#### 5. Dynamic `writeMavlink()`

```javascript
function writeMavlink(buffer, callback) {
    if (!droneEndpoint) {
        if (callback) callback(new Error('No drone endpoint discovered'));
        return;
    }
    mavSocket.send(buffer, droneEndpoint.port, droneEndpoint.address, callback);
}
```

---

## Implementation Guide — Ubuntu VM (MAVProxy)

### Option A: Auto-Routing Script (Recommended)

Copy `scripts/vm-autoroute.sh` to the Ubuntu VM and run it:

```bash
# On the Ubuntu VM:
chmod +x vm-autoroute.sh
./vm-autoroute.sh
```

The script will:
1. Auto-detect the Mac host IP from the default gateway
2. Start MAVProxy with the correct `--out` target
3. Monitor for gateway changes and restart if needed

### Option B: Manual with Gateway Detection

If you prefer to start MAVProxy manually:

```bash
# Detect Mac host IP (UTM gateway)
HOST_IP=$(ip route show default | awk '/default via/ {print $3}')
echo "Mac host at: $HOST_IP"

# Start MAVProxy
mavproxy.py \
    --master=tcp:127.0.0.1:5760 \
    --out=udp:${HOST_IP}:14550
```

### Option C: Broadcast Mode

If the above approaches don't work (e.g., UTM blocks directed UDP):

```bash
# Start MAVProxy with broadcast output
mavproxy.py \
    --master=tcp:127.0.0.1:5760 \
    --out=udp:255.255.255.255:14550
```

> **Note:** Broadcast mode works reliably on shared/NAT networks. Some enterprise Wi-Fi APs may block broadcast UDP — use Option A in that case.

---

## Configuration Reference

### `.env` Variables

| Variable | Default | Description |
|---|---|---|
| `DISCOVERY_MODE` | `auto` | `auto`: Learn from HEARTBEAT. `static`: Use SITL_HOST. `broadcast`: Always broadcast. |
| `SITL_HOST` | *(none)* | Only required when `DISCOVERY_MODE=static` |
| `SITL_UDP_PORT` | `14550` | UDP port for MAVLink communication |
| `WS_PORT` | `8080` | WebSocket + HTTP server port |
| `TRANSMISSION_RATE` | `100` | Telemetry broadcast interval (ms) |
| `STALE_TIMEOUT_MS` | `5000` | Heartbeat timeout before STALE transition (ms) |
| `DISCOVERY_BROADCAST_ADDR` | `255.255.255.255` | Broadcast target for discovery heartbeats |

### Discovery Modes Compared

| Feature | `auto` | `static` | `broadcast` |
|---|---|---|---|
| Requires `SITL_HOST` | No | **Yes** | No |
| Auto-discovers drone | **Yes** | No | Yes (via response) |
| Rebinds on IP change | **Yes** | No | Yes |
| Re-discovers on loss | **Yes** (broadcast) | No (waits) | **Yes** |
| Best for | **Development** | Fixed lab | Network debugging |

---

## Network Topology Diagrams

### UTM Shared Network (NAT) — Recommended

```
┌───────────────────────────────────────────────────────┐
│  macOS Host (any Wi-Fi)                               │
│                                                       │
│  ┌──────────────────┐    ┌──────────────────────────┐ │
│  │  React Frontend   │    │  UTM VM (Ubuntu 22.04)   │ │
│  │  :5173            │    │                          │ │
│  └────────┬─────────┘    │  SITL :5760              │ │
│           │               │  MAVProxy                │ │
│  ┌────────▼─────────┐    │  --out udp:<gw>:14550    │ │
│  │  server.js        │    │                          │ │
│  │  :8080 (WS)       │◄──┤  Gateway = Mac host IP   │ │
│  │  :14550 (UDP)     │    │  (e.g., 192.168.64.1)   │ │
│  │  droneEndpoint=   │    │                          │ │
│  │   auto-discovered │    └──────────────────────────┘ │
│  └──────────────────┘                                 │
│                                                       │
│  Key: Gateway IP is STABLE across Wi-Fi changes       │
│       (UTM NAT is host-internal, not DHCP-dependent)  │
└───────────────────────────────────────────────────────┘
```

> **Critical insight:** In UTM Shared Network mode, the VM's gateway IP (typically `192.168.64.1`) is an internal NAT address that does **not change** when you switch Wi-Fi networks. This is the most reliable configuration.

### UTM Bridged Network

```
Router (DHCP) ──── 192.168.1.x ──── Mac host (:14550)
                                       │
                                       │ (bridged)
                                       │
                   192.168.1.y ──── UTM VM (MAVProxy)
```

In bridged mode, both the Mac and VM get IPs from the router's DHCP pool. These **do change** when you switch networks — which is exactly why this auto-discovery architecture exists.

---

## Troubleshooting Guide

### Problem: "No drone endpoint discovered yet"

**Symptom:** Commands fail with `Cannot send: no drone endpoint discovered yet`

**Diagnosis:**
1. Is SITL + MAVProxy running on the VM? Check with:
   ```bash
   # On the Ubuntu VM:
   ss -ulnp | grep 14550
   ```
2. Is MAVProxy sending to the correct host IP?
   ```bash
   # On the Ubuntu VM:
   HOST_IP=$(ip route show default | awk '/default via/ {print $3}')
   echo "Gateway (Mac host): $HOST_IP"
   ```
3. Is the Mac firewall blocking UDP 14550?
   ```bash
   # On the Mac:
   sudo lsof -i :14550
   # Should show node process listening
   ```

### Problem: Stuck in DISCOVERING state

**Symptom:** Server starts but never transitions to CONNECTED

**Most common cause: Gazebo not connected to SITL**

If you launched with `-f gazebo-iris` but Gazebo is not running, SITL will not generate any MAVLink data. Check the MAVProxy terminal — if it shows:
```
Waiting for heartbeat from tcp:127.0.0.1:5760
MAV> link 1 down
```
...and **never** shows `Online system 1` or `STABILIZE>`, then SITL is not sending heartbeats.

**Fix:** Either start Gazebo first, or remove `-f gazebo-iris` to use SITL's built-in physics:
```bash
HOST_IP=$(ip route show default | awk '/default via/ {print $3}')
sim_vehicle.py -v ArduCopter --console --out="udp:${HOST_IP}:14550"
```

**Full checklist:**
- [ ] MAVProxy shows `Online system 1` (if not → SITL/Gazebo issue)
- [ ] MAVProxy `--out` includes `udp:<mac-ip>:14550`
- [ ] No macOS firewall blocking inbound UDP
- [ ] UTM network mode is Shared Network (not Host-Only)
- [ ] SITL is actually generating HEARTBEAT packets

**Quick test** — Send a fake heartbeat from the VM:
```bash
# Install netcat if needed: sudo apt install netcat-openbsd
# Send MAVLink v1 HEARTBEAT (minimal valid packet)
echo -ne '\xfe\x09\x00\x01\x01\x00\x00\x00\x00\x00\x06\x08\x00\x00\x03\xab\xc4' | \
    nc -u -w1 $(ip route show default | awk '/default via/ {print $3}') 14550
```

### Problem: Frequent STALE → DISCOVERING cycles

**Symptom:** Connection keeps dropping and re-discovering

**Causes:**
1. **Network congestion** — Increase `STALE_TIMEOUT_MS` to `10000` in `.env`
2. **MAVProxy overloaded** — Reduce SITL speedup factor
3. **UDP packet loss** — Check `ifconfig` for RX errors on the VM

### Problem: EADDRINUSE on startup

**Symptom:** `Error: bind EADDRINUSE 0.0.0.0:14550`

**Fix:** A previous server.js process is still running:
```bash
# Kill stale processes
lsof -ti :14550 :8080 | xargs kill -9

# Then restart
node server.js
```

### Problem: Broadcast heartbeats not reaching VM

**Symptom:** `auto` mode can't discover when using broadcast

**Causes:**
1. UTM Shared Network blocks broadcast by default — use gateway IP instead (vm-autoroute.sh handles this)
2. `SO_BROADCAST` not enabled — the updated `server.js` sets `mavSocket.setBroadcast(true)` automatically

**Workaround:** Set a known broadcast subnet:
```env
DISCOVERY_BROADCAST_ADDR=192.168.64.255
```

---

## Security Considerations

### Auto-Discovery Risks

The auto-discovery mechanism trusts the **first HEARTBEAT packet from sysid=1** on the bound UDP port. In a controlled development environment (localhost + VM), this is acceptable. For production or field deployment:

1. **Restrict bind address** — Bind to a specific interface instead of `0.0.0.0`
2. **Validate MAVLink** — Check additional header fields (component ID, MAVLink version)
3. **Use MAVLink signing** — MAVLink v2 supports message authentication
4. **Firewall rules** — Only allow UDP 14550 from known subnets

### JWT Authentication

The WebSocket layer remains protected by JWT authentication (Sprint 4). Auto-discovery does not affect the frontend authentication flow — it only changes how the backend locates the drone's UDP endpoint.

---

## Quick-Start Checklist

```
□ 1. Update .env:  Set DISCOVERY_MODE=auto (or just delete SITL_HOST)
□ 2. Start server: node server.js (should show "DISCOVERING" state)
□ 3. On Ubuntu VM: Run ./vm-autoroute.sh (or start MAVProxy manually)
□ 4. Watch logs:   Server should print "🎯 Drone auto-discovered at X.X.X.X:NNNN"
□ 5. Open React:   Frontend connects via ws://localhost:8080
□ 6. Switch Wi-Fi: Telemetry should auto-recover within 5-10 seconds
```
