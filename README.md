# 🛰️ Fleet Control TD · VTOL GCS

A real-time, hardware-agnostic Ground Control Station (GCS) designed for modular VTOL UAV operations featuring swappable payload pods (Search & Rescue, Logistics, and Airborne Communication Relay).

---

## KRTI 2026

This is the ground control station for our team's entry in the Technology Development division of KRTI 2026, Indonesia's national flying robot contest. The entry received funding and was eliminated in the regional round.

I designed and built all of the software in this repository, using an AI coding assistant.

- **Telemetry server (Node.js):** reads MAVLink over UDP or serial and streams it to the browser as JSON ten times a second.
- **Dashboard (React):** shows the map and flight instruments, sends takeoff and mode commands, and uploads missions.
- **Why not Mission Planner:** the interface is built for people who are not drone pilots, with separate controls for search and rescue, logistics drops, and communication relay.

---

## 📌 Project Overview

The **Fleet Control GCS** translates binary MAVLink telemetry from an onboard Flight Controller (STM32H743) into structured JSON over WebSockets (10Hz stream). The React dashboard provides dynamic layout surfaces, interactive Leaflet mission planning, real-time Primary Flight Display (PFD) horizon gauges, 2-step safety actuators for payload drops, and high-power searchlight controls.

---

## ⚡ Tech Stack

| Component | Technology | Description |
|-----------|------------|-------------|
| **Frontend** | React 19, Vite, Leaflet, Tailwind CSS | Full-screen interactive map & glassmorphism HUD |
| **Backend** | Node.js, WebSocket (`ws`), MAVLink parser | Telemetry bridge & JWT PIN authentication server |
| **Protocol** | MAVLink v1 / v2, JSON over WebSocket | 10Hz telemetry stream & bidirectional command bridge |
| **Flight Control** | ArduPilot (ArduCopter / QuadPlane VTOL) | STM32H743 micro-controller architecture |

---

## 🚀 Quick Start

### 1. Backend Telemetry Bridge
```bash
cd gcs-telemetry-bridge
npm install
cp .env.example .env
node server.js
```
*(Default WebSocket server runs on `ws://localhost:8080` with the PIN set in `.env`)*

### 2. Frontend Web Dashboard
```bash
cd gcs-web-client
npm install
npm run dev
```
Open `http://localhost:5173/` in your browser and enter the PIN from your `.env`.

---

## 📚 Master Documentation Index

- 📖 **[Panduan_GCS.md](./Panduan_GCS.md)** — Comprehensive Operator Manual (Bahasa Indonesia) covering flight mode panels, 2-step logistics drop procedures, SAR spotlight operation, Comm Relay calibration, failsafes, and log dictionary.
- 📐 **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Technical Architecture Blueprint covering FC-MAVLink-Node-React data pipelines, verified flight mode tables, MAV_CMD_DO_SET_SERVO specifications, and dynamic network discovery.
- 📁 **[docs/archive/](./docs/archive/)** — Preserved historical technical documentation (`sistem-uav-modular.md` and `DYNAMIC_NETWORK_ARCHITECTURE.md`).

---

## 📄 License
ISC License
