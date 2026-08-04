# 🛰️ Fleet Control · Technical Architecture Blueprint
## Modular VTOL UAV Ground Control Station (GCS)

**Document Version**: 2.3.0 · **System Stage**: Production Verified  
**Classification**: Technical Reference Architecture  
**Hardware Platform**: STM32H743 Flight Controller · Swappable Payload Pods  

---

## 1. System Architecture & Component Diagram

The system operates on a decoupled 3-tier architecture: **Flight Control Firmware** $\leftrightarrow$ **Node.js Telemetry Bridge** $\leftrightarrow$ **React Web Client**.

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                SYSTEM DEPLOYMENT BOUNDARY                               │
│                                                                                         │
│  ┌──────────────────────┐    UDP / 14550     ┌──────────────────────────────────────┐   │
│  │ Flight Controller    │ ◄────────────────► │ gcs-telemetry-bridge (Node.js)       │   │
│  │ (STM32H743)          │   MAVLink v1 / v2  │                                      │   │
│  │ ArduPilot / VTOL     │   Binary Stream    │  ┌────────────────────────────────┐  │   │
│  │                      │   (UDP or Serial)  │  │ MavlinkTransport (abstract)    │  │   │
│  │                      │                    │  │ ├─ UdpTransport (SITL/network) │  │   │
│  │                      │                    │  │ └─ SerialTransport (USB/UART)  │  │   │
│  │ ┌──────────────────┐ │  Heartbeat (1Hz)   │  │ Auto-Discovery & Header Parser │  │   │
│  │ │Swappable Payloads│ │ ──────────────────►│  └───────────────┬────────────────┘  │   │
│  │ │ - SAR Spotlight  │ │                    │                  │                   │   │
│  │ │ - Cargo Hatch    │ │  Telemetry (10Hz)  │  ┌───────────────▼────────────────┐  │   │
│  │ │ - Comm Relay Node│ │ ──────────────────►│  │ State Aggregator (10Hz JSON)   │  │   │
│  │ └──────────────────┘ │                    │  └───────────────┬────────────────┘  │   │
│  └──────────────────────┘                    │                  │                   │   │
│                                              │  ┌───────────────▼────────────────┐  │   │
│                                              │  │ REST Auth (/api/login JWT)     │  │   │
│                                              │  │ WebSocket Server (:8080)       │  │   │
│                                              │  └───────────────┬────────────────┘  │   │
│                                              └──────────────────┼───────────────────┘   │
│                                                                 │                       │
│                                             WSS / :8080         │ JSON Stream (10Hz)    │
│                                             JWT Authenticated   │ Bidirectional C2      │
│                                                                 │                       │
│                                              ┌──────────────────▼───────────────────┐   │
│                                              │ gcs-web-client (React 19 + Vite)     │   │
│                                              │                                      │   │
│                                              │ ┌──────────────────────────────────┐ │   │
│                                              │ │ Leaflet Map + Dynamic Layers     │ │   │
│                                              │ ├──────────────────────────────────┤ │   │
│                                              │ │ Glassmorphism HUD Panels         │ │   │
│                                              │ ├──────────────────────────────────┤ │   │
│                                              │ │ CONTROL / SAR / LOGISTICS / COMM │ │   │
│                                              │ └──────────────────────────────────┘ │   │
│                                              └──────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Primary Technical Finding: Mock Server vs SITL Bridge

> [!IMPORTANT]
> **PRIMARY ARCHITECTURAL FINDING**: The web GCS dashboard can run in two distinct operational telemetry modes:
> 1. **Mock Telemetry Mode (`mock-server.mjs`)**: Used for offline UI rendering, layout testing, and dashboard demonstrations without an active flight controller. Displays fallback static indicators (e.g. `"10 Sats, HDOP 1.2"`).
> 2. **Live MAVLink Bridge Mode (`server.js`)**: Connects to the physical STM32H743 Flight Controller or ArduPilot SITL via UDP `14550`. Parses binary MAVLink streams (e.g. `GPS_RAW_INT` reporting `"25 Sats, HDOP 0.8"`) and processes hardware payload commands (`LOGISTICS_DROP`, `SAR_SPOTLIGHT`).

---

## 3. Verbatim Command & Payload Actuation Reference

The following table documents the exact MAVLink commands, WS action triggers, and parameters implemented across the backend (`server.js`) and frontend (`Dashboard.jsx`):

| Action Name | WebSocket JSON Payload | MAVLink Command ID | Servo / Parameter Targets | Description & Operational Response |
|-------------|------------------------|--------------------|---------------------------|-------------------------------------|
| `ARM` | `{ "action": "ARM" }` | `MAV_CMD_COMPONENT_ARM_DISARM` (400) | `param1 = 1` | Arms vehicle propulsion motors. Blocked in RTL mode with log `Arm: RTL mode not armable`. |
| `DISARM` | `{ "action": "DISARM" }` | `MAV_CMD_COMPONENT_ARM_DISARM` (400) | `param1 = 0` | Disarms vehicle motors. Enforces 2-step operator confirmation modal in UI. |
| `TAKEOFF` | `{ "action": "TAKEOFF", "altitude": 15 }` | `NAV_TAKEOFF` (22) | `param7 = altitude` (2–120m) | Triggers open-loop takeoff sequence: GUIDED mode $\rightarrow$ ARM $\rightarrow$ NAV_TAKEOFF. |
| `SET_MODE` | `{ "action": "SET_MODE", "mode": "LOITER" }` | `SET_MODE` | `custom_mode = mode_number` | Switches flight mode (GUIDED, AUTO, LOITER, RTL, LAND). Mode readback via `HEARTBEAT`. |
| `LOGISTICS_DROP` | `{ "action": "LOGISTICS_DROP", "servo": 9, "pwm": 1900 }` | `MAV_CMD_DO_SET_SERVO` (183) | `param1 = 9` (Servo Pin 9)<br/>`param2 = 1900` (PWM us) | Triggers cargo bay hatch release. Enforces 2-step confirmation (STEP 1 ARM $\rightarrow$ STEP 2 DROP). Broadcasts `LOGISTICS_STATUS`. |
| `SAR_SPOTLIGHT` | `{ "action": "SAR_SPOTLIGHT", "enable": true, "servo": 10 }` | `MAV_CMD_DO_SET_SERVO` (183) | `param1 = 10` (Servo Pin 10)<br/>`param2 = 2000` (ON) / `1000` (OFF) | Actuates high-power SAR searchlight. Broadcasts `SAR_SPOTLIGHT_STATUS`. |
| `UPDATE_COVERAGE_K` | `{ "action": "UPDATE_COVERAGE_K", "k": 12.5 }` | Internal Calibration | `coverageFactorK = k` (m/m) | Calibrates dynamic Comm Relay coverage radius on Leaflet map ($R = \text{altitude} \times K$). Broadcasts `COVERAGE_K_UPDATED`. |
| `UPLOAD_MISSION` | `{ "action": "UPLOAD_MISSION", "waypoints": [...] }` | MAVLink Mission Protocol | Count $\rightarrow$ Request $\rightarrow$ Item $\rightarrow$ Ack | Uploads waypoint sequence using `MAV_FRAME_GLOBAL_RELATIVE_ALT`. 15s handshake timeout. |

---

## 4. Verified Flight Mode Mapping Tables

The bridge maps raw MAVLink `custom_mode` values to flight modes depending on the vehicle type reported in `HEARTBEAT` (`rawType`):

### 4.1 ArduCopter / Multicopter Modes (`COPTER_MODES`)
```javascript
const COPTER_MODES = {
  0: 'STABILIZE', 1: 'ACRO', 2: 'ALT_HOLD', 3: 'AUTO',
  4: 'GUIDED', 5: 'LOITER', 6: 'RTL', 7: 'CIRCLE',
  9: 'LAND', 11: 'DRIFT', 13: 'SPORT', 14: 'FLIP',
  15: 'AUTOTUNE', 16: 'POSHOLD', 17: 'BRAKE', 18: 'THROW',
  19: 'AVOID_ADSB', 20: 'GUIDED_NOGPS', 21: 'SMART_RTL',
};
```

### 4.2 ArduPlane / VTOL QuadPlane Modes (`PLANE_VTOL_MODES`)
*(Source: ArduPilot `ArduPlane/defines.h` Mode Enum)*
```javascript
const PLANE_VTOL_MODES = {
  0: 'MANUAL', 1: 'CIRCLE', 2: 'STABILIZE', 3: 'TRAINING',
  4: 'ACRO', 5: 'FBWA', 6: 'FBWB', 7: 'CRUISE',
  8: 'AUTOTUNE', 10: 'AUTO', 11: 'RTL', 12: 'LOITER',
  13: 'TAKEOFF', 14: 'AVOID_ADSB', 15: 'GUIDED', 16: 'INITIALISING',
  17: 'QSTABILIZE', 18: 'QHOVER', 19: 'QLOITER', 20: 'QLAND',
  21: 'QRTL', 22: 'QAUTOTUNE', 23: 'QACRO',
};
```

> **Safety Rule**: Modes marked `isReadOnly: true` (`STABILIZE`, `ALT_HOLD`, `ACRO`, `SPORT`, `DRIFT`, `FLIP`, `MANUAL`, `FBWA`) represent manual RC stick-assisted modes. Web GCS renders them as inert badges with lock icons (`RC ONLY`) to prevent accidental GCS mode switching.

---

## 5. Mission Protocol Implementation (`MISSION_ITEM_INT`)

The mission planning pipeline implements the MAVLink microservice mission protocol:

1. **Protocol Handshake**:
   - GCS sends `MISSION_COUNT` with total items ($N = \text{waypoints.length} + 2$).
   - Vehicle requests items sequentially via `MISSION_REQUEST_INT` or `MISSION_REQUEST`.
   - GCS responds with `MISSION_ITEM` or `MISSION_ITEM_INT`.
   - Protocol completes when vehicle responds with `MISSION_ACK` (type 0 = `MAV_MISSION_ACCEPTED`).
2. **Coordinate Frame & Altitudes**:
   - Item 0: Home location (`MAV_FRAME_GLOBAL`, alt = 0).
   - Item 1: NAV_TAKEOFF (`MAV_FRAME_GLOBAL_RELATIVE_ALT`, cmd 22, alt = first WP altitude).
   - Item 2..N: NAV_WAYPOINT (`MAV_FRAME_GLOBAL_RELATIVE_ALT`, cmd 16, acceptance radius = 5m).
3. **Logistics Autonomous Drop Triggering**:
   - For logistics drop missions, a `MAV_CMD_DO_SET_SERVO` (183) item (param1=9, param2=1900) is injected directly into the waypoint sequence at the drop target index, allowing fully autonomous cargo release.

---

## 6. Payload Data Pipelines

### 6.1 SAR Computer Vision Pipeline
```
[Onboard Camera] ──► [STM32H743 / Companion Computer (YOLO Inference)]
                         │
                         ├──► Video Stream (RTSP / WebRTC 1080P)
                         └──► MAVLink Telemetry Channel / STATUSTEXT
                                  │
                                  ▼
                    [gcs-telemetry-bridge WSS]
                                  │
                                  ▼
               [React Dashboard: SAR Video Overlay & Victim Table]
```
- **Channel**: Companion computer sends bounding box coordinates over MAVLink custom telemetry or WebSocket stream.
- **Spotlight Actuation**: Command `{ action: 'SAR_SPOTLIGHT', enable: true, servo: 10 }` triggers MAV_CMD 183 on Servo 10 (PWM 2000us = ON, 1000us = OFF).

### 6.2 Logistics Payload Safety Architecture
- **2-Step Safety Handshake**:
  - `cargoHatchArmed` UI state prevents accidental clicks.
  - Step 1 arms hatch release UI state $\rightarrow$ Step 2 dispatches WS action `LOGISTICS_DROP`.
- **Actuation Command**: MAV_CMD 183 on Servo Pin 9 with PWM 1900us.

### 6.3 Comm Relay Dynamic Coverage Model
- **Model Equation**: $R = \text{altitude} \times K$
- **Calibration Range**: $K \in [2.0, 30.0]$ m/m (default 15.0 m/m).
- **Map Visualization**: React Leaflet renders dynamic `CircleMarker` centered at drone coordinates $[lat, lng]$ with radius scaling live as altitude or $K$ updates.
- **Hardware Integration Status**: Node Network Throughput (`1.42 Mbps`) and Packet Delivery (`99.8%`) metrics are **NOT YET WIRED — placeholder pending Comm Relay hardware integration** (companion computer network stack API).

---

## 7. Dynamic Network Discovery & State Machine

The bridge features zero-config UDP endpoint discovery operating via a raw byte-header state machine:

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
                  │  Clear endpoint,             ┌──────┴───────┐
                  │  restart broadcast           │  CONNECTED    │
                  │  (auto mode only)            │  (unicast     │
                  │                              │   heartbeats) │
          ┌───────┴──────┐                       └──────┬───────┘
          │    STALE      │◄────────────────────────────┘
          │  (no HB for   │   No heartbeat for 5s
          │   5 seconds)  │
          └──────────────┘
```

- **Header Parsing**: Inspects byte 0 (`0xFE` for v1, `0xFD` for v2) at UDP socket level before MAVLink parsing, enabling sub-millisecond endpoint binding.

---

## 8. Security Architecture & Audit Findings

### 8.1 JWT Session Authentication
The WebSocket server requires a valid JWT token issued by `POST /api/login`.
- Tokens expire in 24 hours (`JWT_EXPIRY = '24h'`).
- Requests without a valid token are rejected at the HTTP upgrade layer with status `401 Unauthorized`.

### 8.2 Security Audit Warning: Default PIN Credential
> [!CAUTION]
> **HARDCODED DEFAULT CREDENTIAL VULNERABILITY**:  
> In `server.js` (lines 960–980), `LOGIN_PIN` defaults to `123456` if `process.env.LOGIN_PIN` is not configured.  
> **Mandatory Remediation**: Production deployments MUST set strong unique values for `LOGIN_PIN` and `JWT_SECRET` in `.env`. The backend must throw a startup exception if `NODE_ENV=production` is run with default credentials.

---

## 9. Appendix: Verification & Test Evidence Matrix

### 9.1 Evidence Classification Standard
- **`MOCK_DATA`**: Validated visually/functionally in React Web Dashboard running against `mock-server.mjs`.
- **`BRIDGE_VERIFIED`**: Validated via authenticated REST/WebSocket API request to `server.js`.
- **`STATIC_CODE`**: Verified by source code analysis of `Dashboard.jsx` and `server.js` logic.

### 9.2 Audited Test Matrix

| Test ID | Control / Feature | Evidence Type | Observed Result & Evidence | Status |
|---------|-------------------|---------------|----------------------------|--------|
| `TB-01` | Flight Mode Pill | `STATIC_CODE` | `Dashboard.jsx:1297-1300`. Rendered as inert read-only status `div`. | **PASS** |
| `TB-02a`| Ground Arming | `BRIDGE_VERIFIED` | WS action `{action:'ARM'}` $\rightarrow$ `server.js:1060` executes MAV_CMD 400 (`param1=1`). | **PASS** |
| `TB-02b`| Arming in RTL | `BRIDGE_VERIFIED` | `server.js` logs `❌ Arm: RTL mode not armable` (MAV_CMD 400 RESULT 4 REJECTED). | **PASS** |
| `TB-02c`| Airborne Disarm | `STATIC_CODE` | `Dashboard.jsx:1321`: `window.confirm("⚠️ DISARM the drone motors?...").` | **PASS** |
| `TB-03` | Dual RTL Buttons | `STATIC_CODE` | Both buttons invoke `handleSetMode("RTL")` $\rightarrow$ `{ action: 'SET_MODE', mode: 'RTL' }`. | **PASS** |
| `TB-04` | Theme Toggle | `MOCK_DATA` | Toggles `isDark` state, applying `dark` class across CONTROL, SAR, LOGISTICS, COMM tabs. | **PASS** |
| `TB-05` | System Clock | `MOCK_DATA` | Live tabular clock (`19:15:16`). Updates every 1000ms (`Dashboard.jsx:1376-1380`). | **PASS** |
| `TN-01` | Mid-Mission Tab Switch | `MOCK_DATA` | Switching tabs updates `activePayloadTab` without disconnecting WebSocket stream. | **PASS** |
| `TN-02` | State Badge Consistency | `STATIC_CODE` | Top Bar container rendered globally outside tab conditionals (`Dashboard.jsx:1235`). | **PASS** |
| `CT-01` | Telemetry Readouts | `MOCK_DATA` | Displays altitude, speed, orientation. Shows fallback "10 Sats, HDOP 1.2" when `nav.sats` is undefined. | **PASS** |
| `CT-02b`| Link Lost Overlay | `MOCK_DATA` | WebSocket disconnect renders full-screen backdrop overlay (`LinkLostOverlay`). | **PASS** |
| `CT-03b`| LOITER Altitude Hold | `STATIC_CODE` | Verified via `Dashboard.jsx` mode handler and `server.js` mode switch. | **PASS** |
| `CT-04` | RC Manual Modes | `STATIC_CODE` | `MODE_CATEGORIES` has `isReadOnly: true`. Rendered with `Lock` icon (`RC ONLY`). | **PASS** |
| `SAR-04`| SAR Spotlight Toggle | `BRIDGE_VERIFIED` | WS action `{action:'SAR_SPOTLIGHT', enable:true, servo:10}` $\rightarrow$ MAV_CMD 183 Servo 10 (PWM 2000us). | **PASS** |
| `LOG-02`| Logistics 2-Step Safety | `MOCK_DATA` | Step 1 arms UI state $\rightarrow$ Step 2 displays pulsing red trigger button with cancel option. | **PASS** |
| `LOG-03`| Cargo Hatch Drop | `BRIDGE_VERIFIED` | WS action `{action:'LOGISTICS_DROP', servo:9, pwm:1900}` $\rightarrow$ MAV_CMD 183 Servo 9 (PWM 1900us). | **PASS** |
| `LOG-04`| Autonomous Drop Target | `STATIC_CODE` | Verified via mission protocol item creation (`MAV_CMD_DO_SET_SERVO` item injected at target WP). | **PASS** |
| `CR-03` | Comm Coverage Factor | `BRIDGE_VERIFIED` | WS action `{action:'UPDATE_COVERAGE_K', k:12.5}` $\rightarrow$ updates $R = \text{alt} \times K$ circle on map. | **PASS** |

---

## 10. Repository Directory Structure

```
gcs/
├── README.md                            ← Root Overview & Quick Start
├── Panduan_GCS.md                       ← Operator Manual (7 Chapters, Bahasa Indonesia)
├── ARCHITECTURE.md                      ← Technical Blueprint (This Document)
│
├── docs/                                ← Historical Archive Directory
│   └── archive/
│       ├── sistem-uav-modular.md        ← Original UAV Modular Concept Spec
│       └── DYNAMIC_NETWORK_ARCHITECTURE.md ← Legacy UDP Discovery Spec
│
├── gcs-telemetry-bridge/                ← Backend Service Layer (Node.js)
│   ├── transports/
│   │   ├── MavlinkTransport.js          ← Abstract Transport Layer Interface
│   │   ├── UdpTransport.js              ← Concrete UDP Socket Transport (SITL/network)
│   │   └── SerialTransport.js           ← Concrete Serial Transport (USB/UART to FC)
│   ├── scripts/
│   │   ├── vm-launch-sitl.sh            ← VM-based SITL Launch Script
│   │   ├── fc_diagnostic.py             ← FC hardware diagnostic tool (heartbeat/sensors/setmode/watch)
│   │   └── fc_diagnostic.log            ← Diagnostic session log output
│   ├── .env                             ← Active Environment Config (incl. MAVLINK_TRANSPORT)
│   ├── .env.example                     ← Environment Template
│   ├── server.js                        ← Core Telemetry Bridge & WS Auth Server
│   ├── test-ws.js                       ← Integration Test Runner
│   └── package.json                     ← Backend Dependencies (mavlink, ws, jwt, serialport)
│
└── gcs-web-client/                      ← Frontend Presentation Layer (React 19 + Vite)
    ├── src/
    │   ├── main.jsx                     ← React Entry Point & Error Boundary
    │   ├── Dashboard.jsx                ← Main Dashboard Orchestrator (~2200 lines)
    │   ├── LoginScreen.jsx              ← PIN Authentication Screen
    │   └── index.css                    ← Tailwind CSS v4 & Leaflet Overrides
    ├── mock-server.mjs                  ← UI Mock Server
    ├── vite.config.js                   ← Vite Configuration
    └── package.json                     ← Frontend Dependencies (react, leaflet, lucide)
```

---

## 11. Hardware Integration Notes

### 11.1 FC Diagnostic Tool (`fc_diagnostic.py`)

Located at `gcs-telemetry-bridge/scripts/fc_diagnostic.py`. A standalone pymavlink-based CLI tool for direct serial hardware diagnostics, independent of the Node.js bridge. Supports four commands:
- `heartbeat` — Read HEARTBEAT message (type, mode, arm state)
- `sensors` — Query SYS_STATUS, GPS_RAW_INT, EKF_STATUS_REPORT
- `setmode <N>` — Send SET_MODE with custom_mode number
- `watch` — Continuous HEARTBEAT monitor (Ctrl+C to stop)

Log output is written to `fc_diagnostic.log` alongside the script.

### 11.2 Component ID Firmware Flag

> [!WARNING]
> **FIRMWARE TEAM ACTION ITEM**: Our STM32H743 FC reports `component_id=0` in its HEARTBEAT frames. In the MAVLink specification, component ID 0 is `MAV_COMP_ID_ALL` (broadcast/wildcard), not the typical autopilot component ID (`MAV_COMP_ID_AUTOPILOT1 = 1`). The GCS bridge dynamically learns and uses whatever `compid` the FC reports, so this works correctly for us. However, `compid=0` may cause unpredictable behavior with other standard MAVLink GCS tools (e.g., QGroundControl, Mission Planner) that expect `compid=1` for the primary autopilot. This is worth investigating as a potential `hwdef.dat` or parameter misconfiguration in the firmware build.

### 11.3 Transport Selection

The bridge supports two transport modes, configured via `MAVLINK_TRANSPORT` in `.env`:
- **`udp`** (default) — Connects to SITL or network-attached FC via UDP port 14550. Supports auto-discovery, static, and broadcast modes.
- **`serial`** — Direct USB/UART connection to the physical FC. Requires `SERIAL_PORT` (e.g., `/dev/tty.usbmodem3101`) and `SERIAL_BAUD` (default 115200).

Both transports implement the same `MavlinkTransport` interface. Server.js has zero transport-specific branching in its message handling — all differences are encapsulated in the transport layer.

---
*End of Technical Architecture Blueprint — Fleet Control VTOL GCS*
