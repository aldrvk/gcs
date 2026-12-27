/**
 * Mock WebSocket server for GCS Dashboard development.
 * Broadcasts realistic telemetry at 10Hz on ws://localhost:8080
 *
 * Usage: node mock-server.mjs
 */

import { WebSocketServer } from "ws";

const wss = new WebSocketServer({ port: 8080 });

let lat = 3.592105;
let lng = 98.674311;
let alt = 15.2;
let hdg = 275;
let spd = 5.4;
let bat_pct = 82;
let bat_vol = 14.8;
let link = 98;
let mode = "GUIDED";
let is_armed = true;
let alert = null;

// Random walk helper
function drift(value, min, max, step) {
  const delta = (Math.random() - 0.5) * step;
  return Math.max(min, Math.min(max, value + delta));
}

let seq = 0;

function generateTelemetry() {
  seq++;
  lat = drift(lat, 3.58, 3.61, 0.00005);
  lng = drift(lng, 98.66, 98.69, 0.00005);
  alt = drift(alt, 5, 120, 0.3);
  hdg = (hdg + (Math.random() - 0.48) * 2 + 360) % 360;
  spd = drift(spd, 0, 18, 0.2);
  bat_pct = Math.max(0, bat_pct - Math.random() * 0.02);
  bat_vol = 11.0 + (bat_pct / 100) * 5.0;
  link = Math.round(drift(link, 40, 100, 1));

  // Occasionally toggle state for testing
  if (Math.random() < 0.002) {
    mode = ["GUIDED", "LOITER", "RTL", "AUTO", "STABILIZE"][Math.floor(Math.random() * 5)];
  }
  if (Math.random() < 0.001) {
    is_armed = !is_armed;
  }
  if (Math.random() < 0.003) {
    alert = alert ? null : "LOW ALTITUDE WARNING — TERRAIN PROXIMITY";
  }

  return {
    schema_version: "1.1.0",
    vehicleId: "1",
    seq,
    timestamp: Date.now(),
    nav: {
      lat: parseFloat(lat.toFixed(6)),
      lng: parseFloat(lng.toFixed(6)),
      alt: parseFloat(alt.toFixed(1)),
      hdg: Math.round(hdg),
      spd: parseFloat(spd.toFixed(1)),
    },
    sys: {
      bat_pct: Math.round(bat_pct),
      bat_vol: parseFloat(bat_vol.toFixed(1)),
      link,
    },
    state: {
      mode,
      is_armed,
      alert,
    },
  };
}

wss.on("connection", (ws) => {
  console.log("✅ Client connected");

  const telemetryInterval = setInterval(() => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(generateTelemetry()));
    }
  }, 100); // 10Hz

  const mockLogs = [
    "GPS 1: detected as u-blox at 115200 baud",
    "✅ EKF3 IMU0 is using GPS",
    "Barometer 1: calibration complete",
    "GPS 1: 3D Fix acquired (12 satellites)",
    "Arming pre-check: OK",
    "❌ Arming Rejected: Low battery threshold",
    "Takeoff command received: Target altitude 15m",
    "❌ Takeoff Rejected: Altitude check failed",
    "Waypoint 1 reached (lat: 3.5950, lng: 98.6750)",
    "Failsafe: Telemetry link signal low!"
  ];

  // Send a random log every 6 seconds to show in the console
  const logInterval = setInterval(() => {
    if (ws.readyState === ws.OPEN) {
      const randomLogText = mockLogs[Math.floor(Math.random() * mockLogs.length)];
      ws.send(JSON.stringify({
        type: "SYS_LOG",
        text: randomLogText,
        time: Date.now()
      }));
    }
  }, 6000);

  // Send initial startup logs immediately
  setTimeout(() => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "SYS_LOG", text: "GPS 1: detected as u-blox at 115200 baud", time: Date.now() }));
    }
  }, 1000);
  setTimeout(() => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "SYS_LOG", text: "✅ EKF3 IMU0 is using GPS", time: Date.now() }));
    }
  }, 2000);

  ws.on("message", (message) => {
    try {
      const parsed = JSON.parse(message);
      if (parsed.action === "PING") {
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({
            type: "PONG",
            client_ts: parsed.client_ts,
            time: Date.now()
          }));
        }
      }
      if (parsed.action === "ARM") {
        setTimeout(() => {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({
              type: "SYS_LOG",
              text: "✅ COMMAND 400 EXECUTED (ARMED)",
              time: Date.now()
            }));
          }
        }, 300);
      }
    } catch {
      // Ignore
    }
  });

  ws.on("close", () => {
    console.log("❌ Client disconnected");
    clearInterval(telemetryInterval);
    clearInterval(logInterval);
  });
});

console.log("🛰️  Mock GCS telemetry server running on ws://localhost:8080 (10Hz)");
