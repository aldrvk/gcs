#!/usr/bin/env node
/**
 * Test script: Sends a fake victim_detections message via the /internal WS path.
 * Usage: node test_yolo_relay.js [ws_url] [token]
 * 
 * Defaults:
 *   ws_url = ws://localhost:8080/internal
 *   token  = INTERNAL_WS_TOKEN from .env
 */

const WebSocket = require('ws');

const WS_URL = process.argv[2] || 'ws://localhost:8080/internal';
const TOKEN = process.argv[3] || process.env.INTERNAL_WS_TOKEN;

const fullUrl = `${WS_URL}?token=${encodeURIComponent(TOKEN)}`;
console.log(`[TEST] Connecting to: ${WS_URL}`);

const ws = new WebSocket(fullUrl);

ws.on('open', () => {
  console.log('[TEST] ✅ Connected to /internal path');

  const fakeDetection = {
    type: 'victim_detections',
    timestamp: Date.now() / 1000,
    gps: { lat: 3.5615, lon: 98.6538, alt_m: 42.1, fix_type: 3 },
    detections: [
      { class: 'person', confidence: 0.87, x1: 0.12, y1: 0.30, x2: 0.45, y2: 0.88 },
      { class: 'person', confidence: 0.72, x1: 0.55, y1: 0.20, x2: 0.78, y2: 0.75 },
    ]
  };

  console.log('[TEST] Sending fake victim_detections:', JSON.stringify(fakeDetection, null, 2));
  ws.send(JSON.stringify(fakeDetection));

  // Send a second message with null GPS to verify graceful handling
  setTimeout(() => {
    const nullGpsDetection = {
      type: 'victim_detections',
      timestamp: Date.now() / 1000,
      gps: { lat: null, lon: null, alt_m: null, fix_type: null },
      detections: [
        { class: 'person', confidence: 0.65, x1: 0.30, y1: 0.40, x2: 0.50, y2: 0.90 },
      ]
    };
    console.log('[TEST] Sending detection with null GPS:', JSON.stringify(nullGpsDetection, null, 2));
    ws.send(JSON.stringify(nullGpsDetection));
  }, 2000);

  // Close after 5 seconds
  setTimeout(() => {
    console.log('[TEST] Closing connection...');
    ws.close();
  }, 5000);
});

ws.on('message', (data) => {
  console.log('[TEST] Received (unexpected):', data.toString().substring(0, 200));
});

ws.on('error', (err) => {
  console.error('[TEST] ❌ Error:', err.message);
});

ws.on('close', (code, reason) => {
  console.log(`[TEST] Disconnected (code=${code}, reason=${reason || 'none'})`);
  process.exit(0);
});
