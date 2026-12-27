# 📡 gcs-telemetry-bridge

**MAVLink ↔ WebSocket Telemetry Bridge & Authentication Middleware**

Node.js backend service that translates MAVLink binary frames from an onboard Flight Controller (or ArduPilot SITL) into structured JSON over WebSocket (10Hz stream) and handles JWT authentication for Ground Control Station web clients.

---

## ⚡ Features

- **Dynamic Network Auto-Discovery**: Automatically discovers and binds to drone UDP endpoints (`0.0.0.0:14550`).
- **JWT PIN Authentication**: REST endpoint `POST /api/login` verifies PIN and issues signed JWT tokens for WebSocket connections.
- **Payload Actuation Handlers**: Handlers for `LOGISTICS_DROP` (Servo 9, PWM 1900us), `SAR_SPOTLIGHT` (Servo 10, PWM 2000/1000us), and `UPDATE_COVERAGE_K` (Comm Relay factor).
- **MAVLink Mission Protocol**: Complete handshake implementation (`MISSION_COUNT`, `MISSION_REQUEST`, `MISSION_ITEM_INT`, `MISSION_ACK`) with 15s timeout.
- **Flight Mode Validation**: Verified mode lookup tables for ArduCopter and ArduPlane/VTOL.

---

## 🚀 Execution

```bash
npm install
cp .env.example .env
# Edit .env -> configure LOGIN_PIN and JWT_SECRET
node server.js
```

---

## ⚙️ Environment Variables (`.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `DISCOVERY_MODE` | `auto` | Network UDP discovery strategy (`auto`, `static`, or `broadcast`) |
| `SITL_UDP_PORT` | `14550` | MAVLink incoming UDP port |
| `WS_PORT` | `8080` | HTTP REST and WebSocket server port |
| `TRANSMISSION_RATE` | `100` | Telemetry WebSocket broadcast interval (ms) |
| `LOGIN_PIN` | *(required)* | 6-digit operator PIN for login authentication |
| `JWT_SECRET` | *(auto-generated)* | Secret key for signing session tokens |

---

## 📄 Documentation Links
For system architecture details, see **[ARCHITECTURE.md](../ARCHITECTURE.md)**.
