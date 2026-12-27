# 🎮 gcs-web-client

**Ground Control Station Web Dashboard Client**

React 19 + Vite web client featuring a full-screen interactive Leaflet map, floating glassmorphism HUD panels, mission planner, 2-step logistics payload drop actuators, SAR YOLO video feed overlay, and Comm Relay dynamic signal coverage calibration.

---

## ⚡ Features

- **Multi-Tab Payload Architecture**: Dedicated tabs for `CONTROL`, `SAR POD`, `LOGISTICS`, and `COMM RELAY`.
- **2-Step Safety Actuators**: `LOGISTICS_DROP` hatch release requires explicit Step 1 Arming before Step 2 Triggering.
- **Dynamic Coverage Model**: Comm Relay dynamic signal radius $R = \text{altitude} \times K$ with live $K$-slider calibration.
- **SAR Searchlight & YOLO Overlay**: High-power searchlight ON/OFF toggle and real-time victim coordinate mapping.
- **Flight Controls**: Interactive TAKEOFF modal, mode selectors (GUIDED, AUTO, LOITER, RTL, LAND), and read-only RC manual mode indicators.

---

## 🚀 Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser. Enter the PIN set in the telemetry bridge `.env` at the login screen.

### UI Development Without SITL
```bash
node mock-server.mjs
```
Runs a mock telemetry WebSocket server at `ws://localhost:8080` for standalone frontend development.

---

## 📄 Documentation Links
For user operating guidelines, see **[Panduan_GCS.md](../Panduan_GCS.md)**.
