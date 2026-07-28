# 🛰️ GCS — Web-Based Ground Control Station

<p align="center">
  <strong>A real-time, web-based Ground Control Station for MAVLink-compatible autonomous vehicles.</strong><br/>
  Built with Node.js, React, Leaflet, and the MAVLink protocol.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/protocol-MAVLink_v1-blue" alt="MAVLink v1"/>
  <img src="https://img.shields.io/badge/frontend-React_19-61DAFB" alt="React 19"/>
  <img src="https://img.shields.io/badge/backend-Node.js_18+-339933" alt="Node.js"/>
  <img src="https://img.shields.io/badge/map-Leaflet_1.9-199900" alt="Leaflet"/>
  <img src="https://img.shields.io/badge/status-Alpha-orange" alt="Status"/>
</p>

---

## Overview

GCS is a **hardware-agnostic, protocol-native** ground control station that provides real-time telemetry monitoring, flight control, and mission planning through a modern web interface. It communicates with any MAVLink-compatible autopilot (ArduPilot, PX4) over UDP and exposes a WebSocket API for web clients.

### Key Features

| Feature | Description |
|---------|-------------|
| 🛩️ **Real-Time Telemetry** | 10Hz position, altitude, speed, heading, battery, and signal streaming |
| 🎮 **Flight Control** | ARM, DISARM, TAKEOFF, LAND, RTL, and mode switching (GUIDED, AUTO, LOITER) |
| 🗺️ **Mission Planning** | Visual waypoint placement on map with per-waypoint altitude editing + MAVLink mission upload |
| 🔒 **Authenticated** | PIN-based JWT authentication on WebSocket connections |
| 🌓 **Dark/Light Theme** | Glassmorphism HUD design with full dark mode support |
| 🛡️ **Fail-Safe UI** | Auto-reconnect, link-lost overlay, connection-aware controls, React Error Boundary |
| 📡 **Flight Trail** | Real-time breadcrumb trail recording on the map |
| 🧭 **Compass Rose** | Live heading indicator with cardinal directions |

---

## Architecture

```
┌──────────────┐     UDP/14550      ┌────────────────────┐     WSS/8080      ┌──────────────┐
│  ArduPilot   │ ◄────────────────► │  Telemetry Bridge  │ ◄───────────────► │  Web Client   │
│  SITL / FCU  │   MAVLink Binary   │    (Node.js)       │   JSON over WS    │  (React+Vite) │
└──────────────┘                    └────────────────────┘                    └──────────────┘
```

**Data Flow:**
- **Upstream (Telemetry):** Vehicle → MAVLink UDP → Node.js Parser → JSON Aggregation → WebSocket Broadcast (10Hz) → React Dashboard
- **Downstream (Commands):** React UI → WebSocket JSON → Node.js Handler → MAVLink COMMAND_LONG → Vehicle

> For detailed architecture documentation, see [ARCHITECTURE.md](./ARCHITECTURE.md).

---

## Project Structure

```
gcs/
├── README.md                    ← This file
├── ARCHITECTURE.md              ← Technical architecture blueprint
├── Panduan_GCS.md               ← Operator guide (Bahasa Indonesia)
│
├── gcs-telemetry-bridge/        ← Backend: MAVLink ↔ WebSocket bridge
│   ├── .env.example             ← Environment config template
│   ├── server.js                ← Main server (~800 lines)
│   ├── package.json             ← Dependencies: mavlink, ws
│   ├── index.html               ← Raw telemetry debug viewer
│   └── test-ws.js               ← Integration test script
│
└── gcs-web-client/              ← Frontend: React + Vite dashboard
    ├── .env.example             ← Environment config template
    ├── src/
    │   ├── main.jsx             ← Entry point + Error Boundary
    │   ├── Dashboard.jsx        ← Main GCS dashboard component
    │   └── index.css            ← Global styles + Tailwind config
    ├── mock-server.mjs          ← Mock telemetry for UI development
    ├── vite.config.js           ← Vite + React + Tailwind plugins
    └── package.json             ← Dependencies
```

---

## Quick Start

### Prerequisites

- **Node.js** ≥ 18 and **npm**
- **Multipass** with a `drone-sitl` VM running ArduPilot SITL
- A modern web browser

### 1. Install Dependencies

```bash
# Backend
cd gcs-telemetry-bridge
npm install

# Frontend
cd ../gcs-web-client
npm install
```

### 2. Configure Authentication

The backend uses **JWT authentication** with a PIN-based login. Configure the backend `.env`:

```bash
cd gcs-telemetry-bridge
cp .env.example .env
# Edit .env → set JWT_SECRET and LOGIN_PIN
```

The frontend does **not** require any auth environment variables — it authenticates at runtime via the login screen.

> ⚠️ If `JWT_SECRET` is not set, a random secret is generated each startup (all sessions invalidated on restart).

### 3. Launch (3 Terminals)

**Terminal 1 — Start SITL:**
```bash
multipass exec drone-sitl -- bash -c \
  "export PATH=\$PATH:/home/ubuntu/.local/bin && \
   cd ~/ardupilot/ArduCopter && \
   python3 ~/ardupilot/Tools/autotest/sim_vehicle.py \
     -v ArduCopter --no-rebuild \
     -P SERIAL0_PROTOCOL=1 \
     --out=udpin:0.0.0.0:14550"
```

**Terminal 2 — Start Telemetry Bridge:**
```bash
cd gcs-telemetry-bridge
node server.js
```

**Terminal 3 — Start Web Dashboard:**
```bash
cd gcs-web-client
npm run dev
```

Open your browser at the URL shown (typically `http://localhost:5173/`).

### Development Mode (No Drone Required)

To work on the frontend without a real SITL instance:

```bash
# Terminal 1: Start mock telemetry server
cd gcs-web-client
node mock-server.mjs

# Terminal 2: Start dev server
npm run dev
```

---

## Tech Stack

### Backend (`gcs-telemetry-bridge`)

| Technology | Version | Purpose |
|-----------|---------|---------|
| Node.js | ≥ 18 | Server runtime |
| `mavlink` (npm) | ^1.0.1 | MAVLink v1.0 parser/serializer |
| `ws` | ^8.21.0 | WebSocket server |
| `dgram` (built-in) | — | UDP socket for MAVLink comms |

### Frontend (`gcs-web-client`)

| Technology | Version | Purpose |
|-----------|---------|---------|
| React | ^19.2.6 | Component-based UI |
| Vite | ^8.0.12 | Dev server + bundler |
| Tailwind CSS | ^4.3.0 | Utility-first styling |
| Leaflet | ^1.9.4 | Interactive map engine |
| react-leaflet | ^5.0.0 | React bindings for Leaflet |
| lucide-react | ^1.17.0 | Icon library |

---

## Configuration Reference

### Backend Environment Variables (`gcs-telemetry-bridge/.env`)

| Variable | Default | Required | Description |
|----------|---------|----------|-------------|
| `DISCOVERY_MODE` | `auto` | No | `auto`, `static`, or `broadcast` — how the bridge finds the drone |
| `SITL_HOST` | — | Only if `static` | IP address of the SITL/vehicle |
| `SITL_UDP_PORT` | `14550` | No | MAVLink UDP port |
| `WS_PORT` | `8080` | No | WebSocket server port |
| `TRANSMISSION_RATE` | `100` | No | Telemetry broadcast interval in ms (100 = 10Hz) |
| `STALE_TIMEOUT_MS` | `5000` | No | Heartbeat timeout before STALE state (ms) |
| `JWT_SECRET` | *(auto-generated)* | No | Secret key for signing JWTs. Set a fixed value to persist sessions across restarts |
| `LOGIN_PIN` | `123456` | No | PIN required to authenticate via the login screen |

### Frontend Environment Variables (`gcs-web-client/.env`)

No environment variables are required. Authentication is handled at runtime via the PIN login screen.

---

## Supported Commands

| Command | MAVLink | Description |
|---------|---------|-------------|
| ARM | `COMMAND_LONG #400` (param1=1) | Arm motors |
| DISARM | `COMMAND_LONG #400` (param1=0) | Disarm motors |
| TAKEOFF | `SET_MODE` → `ARM` → `COMMAND_LONG #22` | Full takeoff sequence with guard checks |
| SET_MODE | `SET_MODE` | Switch flight mode (GUIDED, AUTO, LOITER, RTL, LAND, etc.) |
| UPLOAD_MISSION | MAVLink Mission Protocol | Upload waypoint mission with HOME + TAKEOFF + N waypoints |

---

## Safety Features

| Feature | Layer | Description |
|---------|-------|-------------|
| JWT Auth | Backend | WebSocket connections rejected without a valid JWT (issued via PIN login at `/api/login`) |
| Input Validation | Backend | Altitude (2-120m), mode whitelist, lat/lng bounds check |
| Link Lost Overlay | Frontend | Full-screen modal + disabled controls on WS disconnect |
| Auto-Reconnect | Frontend | Reconnects every 2 seconds on connection loss |
| Connection-Aware UI | Frontend | All flight controls disabled when disconnected |
| Takeoff Guard Checks | Backend | Verifies GUIDED mode before ARM, verifies ARM before TAKEOFF |
| Mission Timeout | Backend | Auto-cancels upload after 15 seconds |
| Heartbeat Liveness | Backend | Marks drone as disconnected after 5s without heartbeat |
| Error Boundary | Frontend | Catches React runtime errors with styled fallback UI |
| Graceful Shutdown | Backend | SIGINT/SIGTERM handlers notify clients and close cleanly |
| Backpressure | Backend | Skips slow WebSocket clients to prevent memory growth |

---

## API Reference

### WebSocket Messages — Client → Server

```jsonc
// ARM motors
{ "action": "ARM" }

// DISARM motors
{ "action": "DISARM" }

// Full takeoff sequence (GUIDED → ARM → TAKEOFF)
{ "action": "TAKEOFF", "altitude": 15 }

// Switch flight mode
{ "action": "SET_MODE", "mode": "GUIDED" }

// Upload mission waypoints
{
  "action": "UPLOAD_MISSION",
  "waypoints": [
    { "lat": 3.593, "lng": 98.675, "alt": 20 },
    { "lat": 3.594, "lng": 98.676, "alt": 20 }
  ]
}
```

### WebSocket Messages — Server → Client

```jsonc
// Telemetry frame (10Hz)
{
  "timestamp": 1719244800000,
  "nav": { "lat": 3.592105, "lng": 98.674311, "alt": 15.2, "hdg": 275, "spd": 5.4 },
  "sys": { "bat_pct": 82, "bat_vol": 14.8, "link": 98 },
  "state": { "mode": "GUIDED", "is_armed": true, "alert": null }
}

// System log
{ "type": "SYS_LOG", "text": "✅ CMD 400 OK", "time": 1719244800000 }

// Command acknowledgment
{ "type": "COMMAND_ACK", "command": 400, "result": 0, "text": "✅ CMD 400 OK", "time": 1719244800000 }

// Mission upload result
{ "type": "MISSION_ACK", "success": true, "text": "✅ MISSION UPLOADED (5 items)", "time": 1719244800000 }
```

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Login screen shows "Bridge unreachable" | Verify the telemetry bridge is running (`node server.js`). Check that `WS_PORT` matches (default 8080). |
| Login screen shows "Authentication failed" | Verify the PIN entered matches `LOGIN_PIN` in the bridge `.env` (default: `123456`). |
| SITL not sending data | Check VM IP: `multipass info drone-sitl`. Ensure `--out=udpin:0.0.0.0:14550` flag is present. |
| ARM rejected | Check Vehicle Console. Usually GPS not locked or pre-arm checks failing. Wait 30s after SITL starts. |
| Map tiles not loading | Requires internet for CARTO tiles. Consider offline tile bundles for field use. |

---

## Documentation

| Document | Description |
|----------|-------------|
| [README.md](./README.md) | This file — project overview, setup, and reference |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Technical architecture, data flow diagrams, core module breakdown, future roadmap |
| [Panduan_GCS.md](./Panduan_GCS.md) | Operator guide in Bahasa Indonesia — UI walkthrough, SOPs, troubleshooting |

---

## License

ISC
