# 🛰️ GCS — Ground Control Station Architecture Blueprint

**Document Version**: 1.0.0
**Classification**: Technical Architecture Document
**Last Updated**: 2026-06-24
**Authors**: Systems Architecture Team

---

## 1. Executive Summary

### Vision

GCS is a **web-based, hardware-agnostic, cloud-ready** Ground Control Station designed to command and monitor unmanned vehicles (UAVs, UGVs, USVs) via the MAVLink protocol. The system architecture is built around three core principles:

1. **Protocol-Native Translation**: A dedicated telemetry bridge translates raw MAVLink binary frames into structured JSON, enabling any web client to consume vehicle telemetry without MAVLink-specific knowledge.

2. **Dynamic Shape-Shifting UI**: The React-based frontend renders a full-screen map overlay with floating glass-panel HUD elements. The UI is designed to adapt to different vehicle types (multicopter, fixed-wing, rover) by mapping vehicle-specific MAVLink mode tables to contextual control surfaces.

3. **Separation of Concerns**: The architecture decouples the **protocol layer** (MAVLink parsing), **transport layer** (UDP/WebSocket bridging), and **presentation layer** (React UI) into independently deployable units.

### Current State

The system is in **Alpha/SITL-validation stage**, proven functional with ArduPilot SITL (Software-In-The-Loop) running inside a Multipass Ubuntu VM. Core capabilities include:

- Real-time telemetry streaming at 10Hz (position, attitude, battery, link quality)
- ARM / DISARM / TAKEOFF / LAND / RTL / mode switching
- Mission planning with visual waypoint placement and MAVLink mission upload protocol
- Auto-reconnecting WebSocket with visual fail-safe overlay
- Dark/Light theme with glassmorphism HUD design

---

## 2. System Architecture

### 2.1 High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        DEPLOYMENT BOUNDARY                         │
│                                                                     │
│  ┌──────────────┐     UDP/14550      ┌──────────────────────────┐  │
│  │              │ ◄────────────────► │                          │  │
│  │  ArduPilot   │   MAVLink v1/v2    │   gcs-telemetry-bridge   │  │
│  │  SITL/FCU    │   Binary Frames    │      (Node.js)           │  │
│  │              │                    │                          │  │
│  │  ┌────────┐  │                    │  ┌────────────────────┐  │  │
│  │  │Copter/ │  │   Heartbeat (1Hz)  │  │  MAVLink Parser    │  │  │
│  │  │Plane/  │  │ ──────────────────►│  │  (mavlink npm)     │  │  │
│  │  │Rover   │  │                    │  │                    │  │  │
│  │  └────────┘  │   Telemetry (10Hz) │  │  Receiver (sysid=0)│  │  │
│  │              │ ◄──────────────────│  │  Sender (sysid=254)│  │  │
│  └──────────────┘                    │  └─────────┬──────────┘  │  │
│                                      │            │             │  │
│                                      │  ┌─────────▼──────────┐  │  │
│                                      │  │  State Aggregator  │  │  │
│                                      │  │  (telemetryState)  │  │  │
│                                      │  │  ┌───┐ ┌───┐ ┌───┐ │  │  │
│                                      │  │  │nav│ │sys│ │arm│ │  │  │
│                                      │  │  └───┘ └───┘ └───┘ │  │  │
│                                      │  └─────────┬──────────┘  │  │
│                                      │            │             │  │
│                                      │  ┌─────────▼──────────┐  │  │
│                                      │  │  WebSocket Server  │  │  │
│                                      │  │  (ws, port 8080)   │  │  │
│                                      │  │  Broadcast @ 10Hz  │  │  │
│                                      │  └─────────┬──────────┘  │  │
│                                      └────────────┼─────────────┘  │
│                                                   │                │
│                           WS://localhost:8080     │  JSON          │
│                           (bidirectional)         │                │
│                                                   │                │
│                                      ┌────────────▼─────────────┐  │
│                                      │                          │  │
│                                      │    gcs-web-client        │  │
│                                      │    (React + Vite)        │  │
│                                      │                          │  │
│                                      │  ┌────────────────────┐  │  │
│                                      │  │  Dashboard.jsx     │  │  │
│                                      │  │  ┌──────────────┐  │  │  │
│                                      │  │  │  Leaflet Map │  │  │  │
│                                      │  │  │ (full-screen)│  │  │  │
│                                      │  │  └──────────────┘  │  │  │
│                                      │  │  ┌──────────────┐  │  │  │
│                                      │  │  │  HUD Panels  │  │  │  │
│                                      │  │  │  (floating)  │  │  │  │
│                                      │  │  └──────────────┘  │  │  │
│                                      │  │  ┌──────────────┐  │  │  │
│                                      │  │  │  C2 Controls │  │  │  │
│                                      │  │  │  (ARM/MODE)  │  │  │  │
│                                      │  │  └──────────────┘  │  │  │
│                                      │  └────────────────────┘  │  │
│                                      └──────────────────────────┘  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Data Flow Pipeline

```
              UPSTREAM (Telemetry: Vehicle → Operator)
              ════════════════════════════════════════

  ArduPilot SITL          Node.js Bridge              React Dashboard
  ──────────────          ──────────────              ───────────────
  │                       │                           │
  │  HEARTBEAT (1Hz)      │                           │
  │  ─────────────────►   │ mavReceiver.on(           │
  │  GLOBAL_POSITION_INT  │   'HEARTBEAT')            │
  │  ─────────────────►   │ → telemetryState.state    │
  │  SYS_STATUS           │                           │
  │  ─────────────────►   │ mavReceiver.on(           │
  │  VFR_HUD              │   'GLOBAL_POSITION_INT')  │
  │  ─────────────────►   │ → telemetryState.nav      │
  │  STATUSTEXT            │                           │
  │  ─────────────────►   │ setInterval(100ms)        │
  │                       │ broadcastToWeb(            │
  │                       │   telemetryState)          │
  │                       │ ─────────────────────────► │ ws.onmessage()
  │                       │   JSON over WebSocket      │ → setData(parsed)
  │                       │                           │ → React re-render
  │                       │                           │

              DOWNSTREAM (Commands: Operator → Vehicle)
              ═════════════════════════════════════════

  React Dashboard         Node.js Bridge              ArduPilot SITL
  ───────────────         ──────────────              ──────────────
  │                       │                           │
  │ User clicks ARM       │                           │
  │ → sendCommand(        │                           │
  │   {action:"ARM"})     │                           │
  │ ─────────────────────►│ ws.on('message')          │
  │   JSON over WebSocket │ → executeMavlinkCommand(  │
  │                       │     400, [1,...])          │
  │                       │ → mavSender.createMessage( │
  │                       │     "COMMAND_LONG")        │
  │                       │ ─────────────────────────► │
  │                       │   MAVLink binary frame     │ COMMAND_LONG
  │                       │                           │ → ARM motors
  │                       │                           │
  │                       │ ◄─────────────────────────│
  │                       │   COMMAND_ACK             │ ACK result
  │ ◄─────────────────────│                           │
  │   {type:"SYS_LOG",    │ broadcastToWeb(           │
  │    text:"CMD OK"}     │   {type:"SYS_LOG"})      │
  │                       │                           │
```

---

## 3. Tech Stack & Libraries

### 3.1 Backend — `gcs-telemetry-bridge`

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| Runtime | **Node.js** | ≥18 | Server-side JavaScript runtime |
| MAVLink | **mavlink** (npm) | ^1.0.1 | MAVLink v1.0 message parser/serializer. Parses binary frames from vehicle, creates binary frames for commands. Uses xml2js internally for MAVLink XML definitions |
| Transport (Vehicle) | **dgram** (Node built-in) | — | UDP socket for MAVLink communication with SITL/vehicle on port 14550 |
| Transport (Client) | **ws** | ^8.21.0 | WebSocket server for real-time bidirectional communication with web clients on port 8080 |

### 3.2 Frontend — `gcs-web-client`

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| Framework | **React** | ^19.2.6 | Component-based UI with hooks for state management |
| Build Tool | **Vite** | ^8.0.12 | HMR dev server and production bundler |
| Styling | **Tailwind CSS** | ^4.3.0 | Utility-first CSS framework (v4 with `@tailwindcss/vite` plugin) |
| Map Engine | **Leaflet** | ^1.9.4 | Interactive slippy map with tile layers, markers, polylines |
| React-Leaflet | **react-leaflet** | ^5.0.0 | React bindings for Leaflet (declarative map components) |
| Icons | **lucide-react** | ^1.17.0 | Modern icon set (Navigation, Battery, Radio, etc.) |
| Tile Provider | **CARTO** (CDN) | — | Light/dark basemap tiles via `{s}.basemaps.cartocdn.com` |

### 3.3 Development & Testing

| Tool | Purpose |
|------|---------|
| `mock-server.mjs` | Standalone WebSocket server simulating telemetry for UI development without SITL |
| `test-ws.js` | Automated integration test script exercising ARM → TAKEOFF → MISSION → MODE sequence |
| `index.html` (bridge) | Raw telemetry validator page for debugging MAVLink data |

---

## 4. Core Modules Breakdown

### 4.1 Telemetry Routing — MAVLink → JSON Translation

The telemetry pipeline transforms MAVLink binary frames into a normalized JSON structure that the web client consumes.

**MAVLink Message Mapping**:

| MAVLink Message | Msg ID | Fields Extracted | JSON Path |
|----------------|--------|-----------------|-----------|
| `GLOBAL_POSITION_INT` | 33 | `lat`, `lon`, `relative_alt`, `hdg` | `nav.lat`, `nav.lng`, `nav.alt`, `nav.hdg` |
| `SYS_STATUS` | 1 | `battery_remaining`, `voltage_battery` | `sys.bat_pct`, `sys.bat_vol` |
| `HEARTBEAT` | 0 | `base_mode`, `custom_mode` | `state.is_armed`, `state.mode` |
| `VFR_HUD` | 74 | `groundspeed` | `nav.spd` |
| `STATUSTEXT` | 253 | `text` | Broadcast as `{type: "SYS_LOG"}` event |
| `COMMAND_ACK` | 77 | `command`, `result` | Broadcast as `{type: "SYS_LOG"}` event |

**State Aggregation Pattern**: Rather than forwarding each MAVLink message individually, the bridge maintains a single `telemetryState` object that is continuously mutated by incoming messages. A 10Hz `setInterval` broadcasts a snapshot of this aggregated state to all WebSocket clients. This design:
- Decouples MAVLink message frequency from client update rate
- Provides a single consistent state object per frame
- Avoids partial-update rendering on the client

**Battery Fallback Logic**: SITL often reports `battery_remaining = -1` (unknown). The bridge implements a 3S LiPo voltage-to-percentage linear derivation as fallback:
```
percentage = ((voltage - 10.5V) / (12.6V - 10.5V)) × 100
```

**ArduCopter Mode Translation**: Custom mode numbers (MAVLink `custom_mode` field) are translated via a static lookup table (`COPTER_MODES`) mapping 22 flight modes to human-readable names (STABILIZE, GUIDED, AUTO, RTL, LAND, etc.).

---

### 4.2 Command & Control (C2) — Web → Drone

The C2 pipeline enables operators to send flight commands from the web UI to the vehicle.

**Command Architecture**:

```
┌──────────────┐     JSON Command      ┌──────────────┐     MAVLink        ┌──────────┐
│   Web UI     │ ──────────────────────►│  WS Handler  │ ──────────────────►│ Vehicle  │
│              │  {action:"ARM"}        │  switch()    │  COMMAND_LONG      │          │
│  sendCommand │                        │              │  msg ID 76         │          │
│  (useCallback)│                       │              │                    │          │
└──────────────┘                        └──────────────┘                    └──────────┘
```

**Supported Commands**:

| Frontend Action | Backend Handler | MAVLink Message | Command ID | Key Params |
|----------------|----------------|-----------------|------------|------------|
| `ARM` | `executeMavlinkCommand(400, [1,...])` | `COMMAND_LONG` | MAV_CMD_COMPONENT_ARM_DISARM (400) | param1=1 (arm) |
| `DISARM` | `executeMavlinkCommand(400, [0,...])` | `COMMAND_LONG` | MAV_CMD_COMPONENT_ARM_DISARM (400) | param1=0 (disarm) |
| `TAKEOFF` | `executeFullTakeoff(alt)` | Sequential: `SET_MODE` → `COMMAND_LONG(400)` → `COMMAND_LONG(22)` | 22 (NAV_TAKEOFF) | param7=altitude |
| `SET_MODE` | `setFlightMode(name)` | `SET_MODE` | — | base_mode + custom_mode |
| `UPLOAD_MISSION` | `uploadMission(waypoints)` | Mission Protocol (see §4.3) | — | — |

**Takeoff Sequence**: The takeoff command implements a three-step open-loop sequence:
1. **T+0ms**: Switch to GUIDED mode (`SET_MODE`)
2. **T+1500ms**: ARM motors (`COMMAND_LONG #400, param1=1`)
3. **T+4000ms**: Issue TAKEOFF (`COMMAND_LONG #22, param7=altitude`)

**SET_MODE Implementation**: The `SET_MODE` message requires both `base_mode` and `custom_mode`. The bridge dynamically computes `base_mode` by preserving the current armed bit:
```javascript
const baseMode = 1 | (telemetryState.state.is_armed ? 128 : 0);
```

---

### 4.3 Mission Planning Protocol

The mission upload follows the **MAVLink Mission Protocol** (microservices pattern):

```
┌────────────┐                          ┌────────────┐
│  GCS       │                          │  Vehicle   │
│  (Bridge)  │                          │  (SITL)    │
│            │   MISSION_COUNT(N)       │            │
│            │ ─────────────────────────►            │
│            │                          │            │
│            │   MISSION_REQUEST(seq=0) │            │
│            │ ◄─────────────────────────            │
│            │                          │            │
│            │   MISSION_ITEM(seq=0)    │            │
│            │ ─────────────────────────►            │
│            │                          │            │
│            │   MISSION_REQUEST(seq=1) │            │
│            │ ◄─────────────────────────            │
│            │                          │            │
│            │   MISSION_ITEM(seq=1)    │            │
│            │ ─────────────────────────►            │
│            │                          │            │
│            │   ...repeats for N items │            │
│            │                          │            │
│            │   MISSION_ACK(type=0)    │            │
│            │ ◄─────────────────────────            │
│            │                          │            │
│            │   MISSION_SET_CURRENT(1) │            │
│            │ ─────────────────────────►            │
└────────────┘                          └────────────┘
```

**Mission Item Structure**: Each mission consists of:
- **seq=0**: HOME position (current lat/lng, alt=0, frame=MAV_FRAME_GLOBAL [0])
- **seq=1**: TAKEOFF (cmd=22, alt from first waypoint, frame=MAV_FRAME_GLOBAL_RELATIVE_ALT [3])
- **seq=2..N**: WAYPOINT items (cmd=16, frame=3, hold time=0s, acceptance radius=5m)

**Timeout Protection**: A 15-second timeout auto-cancels the upload if the full handshake doesn't complete. On success, `MISSION_SET_CURRENT(seq=1)` is sent to reset the mission index.

**Frontend Mission Planning**: The web UI provides:
- Click-to-place waypoints on the map (with amber crosshair markers)
- Per-waypoint altitude editing (2–120m range)
- Visual polyline route with distance calculation (Haversine formula)
- Dashed connection line from drone to first waypoint
- Upload progress with spinner and MISSION_ACK feedback

---

## 5. Fail-Safe & Error Handling Mechanisms

### 5.1 Current Implementations

| Mechanism | Layer | Description |
|-----------|-------|-------------|
| **Link Lost Overlay** | Frontend | Full-screen modal with backdrop blur activates when WebSocket disconnects. All flight controls enter `disabled` state. Shows reconnecting status |
| **Auto-Reconnect** | Frontend | WebSocket reconnects automatically every 2 seconds (`RECONNECT_DELAY`) after connection loss |
| **Pending Timer** | Frontend | 2-second grace period before showing Link Lost overlay (prevents flash during initial connect) |
| **Command Disable** | Frontend | All flight control buttons are disabled when `connected === false` |
| **Mission Timeout** | Backend | 15-second timeout cancels mission upload if protocol handshake stalls |
| **Battery Fallback** | Backend | Derives battery percentage from voltage when SITL reports invalid percentage |
| **GCS Heartbeat** | Backend | Sends HEARTBEAT at 1Hz to maintain UDP link with vehicle |
| **Drone Heartbeat Filter** | Backend | Filters HEARTBEAT messages by `system === 1` to ignore echo of own heartbeat |
| **MAVLink SysID Separation** | Backend | Receiver uses sysid=0 (accept all), Sender uses sysid=254 (avoids conflict with MAVProxy sysid=255) |

### 5.2 Known Gaps (from QA Audit)

| Gap | Risk | Mitigation Priority |
|-----|------|---------------------|
| No authentication on WebSocket | Unauthorized control | P0 |
| ARM/DISARM button logic bug | Safety-critical | P0 |
| Open-loop takeoff sequence | Command sequence failure | P1 |
| No input validation on commands | Malformed commands | P1 |
| No error boundary in React | White screen on crash | P1 |
| No graceful shutdown handler | Orphaned connections | P2 |
| Debug logs in production | Performance degradation | P2 |

---

## 6. Future Scalability Roadmap

### 6.1 Fleet Management (Multi-Vehicle / Swarm)

**Current Limitation**: The backend maintains a single `telemetryState` object and hardcodes `target_system: 1` in all commands. Only one vehicle is supported.

**Proposed Architecture**:

```
┌──────────────────────────────────────────────────┐
│              Fleet Manager Service               │
│                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐      │
│  │ Vehicle  │  │ Vehicle  │  │ Vehicle  │ ...   │
│  │ Bridge 1 │  │ Bridge 2 │  │ Bridge N │       │
│  │ sysid=1  │  │ sysid=2  │  │ sysid=N  │      │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘      │
│       │              │              │            │
│  ┌────▼──────────────▼──────────────▼────┐      │
│  │         State Aggregator              │      │
│  │  vehicles: Map<sysid, TelemetryState> │      │
│  └───────────────────┬───────────────────┘      │
│                      │                           │
│  ┌───────────────────▼───────────────────┐      │
│  │       WebSocket Broker                │      │
│  │  Channels: /fleet, /vehicle/{id}      │      │
│  └───────────────────────────────────────┘      │
└──────────────────────────────────────────────────┘
```

**Key Changes**:
- `telemetryState` becomes `Map<sysid, TelemetryState>`
- Commands include `vehicleId` parameter
- Frontend renders multiple drone markers with vehicle selector
- WebSocket messages scoped by vehicle ID

### 6.2 BVLOS Operations (4G/5G Connectivity)

**Current Limitation**: The system uses local UDP + WebSocket, requiring line-of-sight proximity.

**Proposed Architecture for Beyond Visual Line of Sight**:

```
                    FIELD                         CLOUD                      OPERATOR
              ─────────────────           ───────────────────          ─────────────────
              │               │           │                 │          │               │
              │  ┌─────────┐  │   4G/5G   │  ┌───────────┐ │   WSS    │  ┌─────────┐ │
              │  │  Drone   │  │ ─────────►│  │ MQTT/NATS │ │ ────────►│  │ Web GCS │ │
              │  │  + LTE   │  │           │  │  Broker   │ │          │  │ Client  │ │
              │  │  Modem   │  │           │  └───────────┘ │          │  └─────────┘ │
              │  └─────────┘  │           │                 │          │               │
              │               │           │  ┌───────────┐ │          │               │
              │               │           │  │ Auth +    │ │          │               │
              │               │           │  │ Fleet DB  │ │          │               │
              │               │           │  └───────────┘ │          │               │
              │               │           │                 │          │               │
              └───────────────┘           └─────────────────┘          └───────────────┘
```

**Key Components**:
- **Companion Computer**: Raspberry Pi / Jetson on-board with LTE modem
- **MAVLink Router**: `mavlink-router` or `mavp2p` forwards MAVLink over 4G
- **Cloud Broker**: MQTT or NATS for reliable pub/sub with QoS guarantees
- **WebSocket Gateway**: WSS (TLS) endpoint with JWT authentication
- **Latency Compensation**: Client-side prediction and server reconciliation for high-latency links

### 6.3 Dynamic Shape-Shifting UI

**Vision**: The UI adapts its control surfaces based on the connected vehicle type:

| Vehicle Type | Detected Via | UI Adaptations |
|-------------|-------------|----------------|
| **Multicopter** | `HEARTBEAT.type = 2` | Altitude/Speed panels, GUIDED/LOITER/RTL modes |
| **Fixed-Wing** | `HEARTBEAT.type = 1` | Airspeed indicator, FBWA/CRUISE/CIRCLE modes, no LAND-in-place |
| **Rover** | `HEARTBEAT.type = 10` | No altitude panel, HOLD/MANUAL modes, ground track overlay |
| **Submarine** | `HEARTBEAT.type = 12` | Depth gauge, DEPTH_HOLD mode, water temp sensor |

**Implementation**: A `VehicleProfile` configuration object maps `HEARTBEAT.type` to:
- Available flight modes (filter `MODE_NAME_TO_NUM`)
- Visible HUD panels
- Control button set
- Icon shape

### 6.4 Technology Evolution Path

```
Phase 1 (Current)          Phase 2                    Phase 3
─────────────────          ─────────────────          ─────────────────
Single Vehicle             Multi-Vehicle              Enterprise Fleet
Local Network              Local + Cloud              Full Cloud-Native
UDP MAVLink                UDP + MQTT                 MQTT + gRPC
No Auth                    Token Auth                 OAuth2 + RBAC
React (monolith)           React (modular)            Micro-frontends
WebSocket                  WSS + SSE                  WSS + WebRTC
SITL Only                  SITL + Hardware            Hardware + BVLOS
No Persistence             SQLite Logs                TimescaleDB + S3
Manual Ops                 Semi-Autonomous            Autonomous Swarm
```

---

## 7. Directory Structure

```
gcs/
├── ARCHITECTURE.md                    ← This document
├── Panduan_GCS.md                     ← User guide (Bahasa Indonesia)
│
├── gcs-telemetry-bridge/              ← Backend: MAVLink ↔ WebSocket bridge
│   ├── server.js                      ← Main server (427 lines)
│   ├── package.json                   ← Dependencies: mavlink, ws
│   ├── index.html                     ← Raw telemetry debug viewer
│   └── test-ws.js                     ← Integration test script
│
└── gcs-web-client/                    ← Frontend: React + Vite dashboard
    ├── src/
    │   ├── main.jsx                   ← React entry point → Dashboard
    │   ├── Dashboard.jsx              ← Main GCS UI (1255 lines)
    │   ├── App.jsx                    ← [UNUSED] Vite starter template
    │   ├── index.css                  ← Global styles + Tailwind config
    │   └── assets/                    ← Static assets
    ├── mock-server.mjs                ← Mock telemetry for UI development
    ├── vite.config.js                 ← Vite + React + Tailwind plugins
    └── package.json                   ← Dependencies: react, leaflet, etc.
```

---

## 8. Configuration & Environment

| Parameter | Location | Default Value | Description |
|-----------|----------|---------------|-------------|
| `SITL_HOST` | server.js:8 | `192.168.252.2` | IP of Multipass VM running ArduPilot SITL |
| `SITL_UDP_PORT` | server.js:68 | `14550` | MAVLink UDP port on SITL |
| `WS_PORT` | server.js:9 | `8080` | WebSocket server port for web clients |
| `TRANSMISSION_RATE` | server.js:10 | `100` (ms) | Telemetry broadcast interval (100ms = 10Hz) |
| `WS_URL` | Dashboard.jsx:37 | `ws://localhost:8080` | WebSocket endpoint for frontend |
| `RECONNECT_DELAY` | Dashboard.jsx:38 | `2000` (ms) | Auto-reconnect delay on disconnect |
| `TRAIL_MAX` | Dashboard.jsx:40 | `150` | Max breadcrumb trail points (not currently enforced) |

---

## 9. Key Design Decisions & Rationale

### Why UDP instead of TCP for MAVLink?
MAVLink is designed for lossy links. UDP allows the bridge to receive telemetry without the overhead of TCP connection management. If a packet is lost, the next one arrives 100ms later with fresh data — retransmission would deliver stale data.

### Why a separate telemetry bridge instead of parsing MAVLink in the browser?
1. **Security**: The browser should never have direct network access to the vehicle
2. **Protocol isolation**: MAVLink binary parsing is complex and CPU-intensive; offloading to Node.js keeps the UI thread clean
3. **Multi-client support**: Multiple browser tabs/operators can connect to one bridge
4. **Future-proofing**: The bridge can add authentication, logging, and fleet management without modifying the frontend

### Why 10Hz broadcast instead of forwarding individual MAVLink messages?
1. **Consistency**: Each frame contains the complete vehicle state, not partial updates
2. **Throttling**: MAVLink can produce 50+ messages/second; 10Hz is sufficient for human operators
3. **Simplicity**: The frontend handles one message type (telemetry snapshot) instead of many MAVLink message types

### Why Leaflet instead of Mapbox/Google Maps?
1. **No API key required**: Critical for air-gapped/field deployments
2. **Offline tile support**: Can bundle tiles for BVLOS operations without internet
3. **Open source**: No vendor lock-in or usage-based pricing
4. **Lightweight**: ~40KB gzipped vs ~200KB for Mapbox GL JS

---

*End of Architecture Document*
