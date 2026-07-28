# gcs-telemetry-bridge

**MAVLink ↔ WebSocket Telemetry Bridge** — The backend middleware that translates MAVLink binary frames from the vehicle into structured JSON over WebSocket for web clients.

## What It Does

1. **Receives** MAVLink v1.0 binary frames via UDP from ArduPilot SITL or a real flight controller
2. **Parses** telemetry messages (HEARTBEAT, GLOBAL_POSITION_INT, SYS_STATUS, VFR_HUD, STATUSTEXT)
3. **Aggregates** into a single `telemetryState` JSON object
4. **Broadcasts** at 10Hz to all authenticated WebSocket clients
5. **Receives** commands from web clients (ARM, DISARM, TAKEOFF, SET_MODE, UPLOAD_MISSION)
6. **Translates** commands back into MAVLink COMMAND_LONG / SET_MODE / Mission Protocol messages

## Quick Start

```bash
npm install
cp .env.example .env
# Edit .env → set JWT_SECRET and LOGIN_PIN
node server.js
```

## Environment Variables

| Variable | Default | Required | Description |
|----------|---------|----------|-------------|
| `DISCOVERY_MODE` | `auto` | No | `auto`, `static`, or `broadcast` — how the bridge finds the drone |
| `SITL_HOST` | — | Only if `static` | IP of SITL / vehicle |
| `SITL_UDP_PORT` | `14550` | No | MAVLink UDP port |
| `WS_PORT` | `8080` | No | WebSocket server port |
| `TRANSMISSION_RATE` | `100` | No | Broadcast interval in ms |
| `STALE_TIMEOUT_MS` | `5000` | No | Heartbeat timeout before STALE state (ms) |
| `JWT_SECRET` | *(auto-generated)* | No | Secret key for signing JWTs. Set a fixed value to persist sessions across restarts |
| `LOGIN_PIN` | `123456` | No | PIN required to authenticate via the login screen |

## MAVLink Messages Handled

### Incoming (Vehicle → Bridge)

| Message | ID | Fields Used | Maps To |
|---------|-----|-------------|---------|
| HEARTBEAT | 0 | `base_mode`, `custom_mode` | `state.is_armed`, `state.mode` |
| SYS_STATUS | 1 | `battery_remaining`, `voltage_battery` | `sys.bat_pct`, `sys.bat_vol` |
| GLOBAL_POSITION_INT | 33 | `lat`, `lon`, `relative_alt`, `hdg` | `nav.lat/lng/alt/hdg` |
| VFR_HUD | 74 | `groundspeed` | `nav.spd` |
| STATUSTEXT | 253 | `text` | `SYS_LOG` event |
| COMMAND_ACK | 77 | `command`, `result` | `COMMAND_ACK` event |
| MISSION_REQUEST | 40 | `seq` | Mission protocol handler |
| MISSION_REQUEST_INT | 51 | `seq` (raw parse) | Mission protocol handler |
| MISSION_ACK | 47 | `type` | Mission protocol handler |

### Outgoing (Bridge → Vehicle)

| Message | Triggered By | Purpose |
|---------|-------------|---------|
| HEARTBEAT | 1Hz interval | Maintain UDP link |
| COMMAND_LONG | ARM/DISARM/TAKEOFF commands | Send flight commands |
| SET_MODE | SET_MODE command | Change flight mode |
| MISSION_COUNT | UPLOAD_MISSION | Start mission upload protocol |
| MISSION_ITEM | MISSION_REQUEST response | Send individual mission items |
| MISSION_SET_CURRENT | Post-upload | Reset mission index |

## WebSocket Authentication

Clients authenticate via a two-step flow:

1. **Login**: `POST /api/login` with `{ "pin": "<LOGIN_PIN>" }` → receives a JWT
2. **Connect**: `ws://localhost:8080?token=<jwt>` — the JWT is verified on WebSocket upgrade

Unauthorized connections are rejected with HTTP 401 during the WebSocket handshake.

## Safety Features

- **Input Validation**: Altitude clamped to 2–120m, mode whitelist, lat/lng bounds check
- **Takeoff Guard Checks**: Verifies GUIDED mode before ARM, verifies ARM before TAKEOFF
- **Mission Timeout**: Auto-cancels upload after 15 seconds of no MISSION_ACK
- **Heartbeat Liveness**: Marks drone disconnected after 5s without heartbeat
- **Backpressure**: Skips slow WebSocket clients (bufferedAmount > 64KB)
- **Graceful Shutdown**: SIGINT/SIGTERM handlers notify clients, close WS server and UDP socket
- **Rate-Limited Error Logging**: MAVLink parse errors logged once per 10 seconds

## Testing

```bash
# Integration test (requires running SITL + bridge)
node test-ws.js
```

The test script runs: ARM → TAKEOFF → UPLOAD_MISSION → SET_MODE LOITER → SET_MODE RTL.

## Files

| File | Description |
|------|-------------|
| `server.js` | Main server (~800 lines) |
| `.env.example` | Environment variable template |
| `package.json` | Dependencies: `mavlink` ^1.0.1, `ws` ^8.21.0 |
| `index.html` | Raw telemetry debug viewer (open in browser while bridge is running) |
| `test-ws.js` | Automated integration test script |
