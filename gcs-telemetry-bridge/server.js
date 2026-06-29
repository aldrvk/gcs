const WebSocket = require('ws');
const MAVLink = require('mavlink');

// ==========================================
// CONFIGURATION (S-04: Environment variables with fallbacks)
// ==========================================
const SITL_HOST = process.env.SITL_HOST || '192.168.252.2';
const SITL_UDP_PORT = parseInt(process.env.SITL_UDP_PORT, 10) || 14550;
const WS_PORT = parseInt(process.env.WS_PORT, 10) || 8080;
const TRANSMISSION_RATE = parseInt(process.env.TRANSMISSION_RATE, 10) || 100;
const GCS_AUTH_TOKEN = process.env.GCS_AUTH_TOKEN || ''; // Empty = no auth required

// ==========================================
// ARDUCOPTER MODE MAP
// ==========================================
const COPTER_MODES = {
    0:  'STABILIZE', 1: 'ACRO', 2: 'ALT_HOLD', 3: 'AUTO',
    4:  'GUIDED', 5: 'LOITER', 6: 'RTL', 7: 'CIRCLE',
    9:  'LAND', 11: 'DRIFT', 13: 'SPORT', 14: 'FLIP',
    15: 'AUTOTUNE', 16: 'POSHOLD', 17: 'BRAKE', 18: 'THROW',
    19: 'AVOID_ADSB', 20: 'GUIDED_NOGPS', 21: 'SMART_RTL',
};

const MODE_NAME_TO_NUM = {};
for (const [num, name] of Object.entries(COPTER_MODES)) {
    MODE_NAME_TO_NUM[name] = parseInt(num, 10);
}

// Allowed mode names for input validation (H-03)
const ALLOWED_MODES = new Set(Object.values(COPTER_MODES));

// ==========================================
// STATE
// ==========================================
let isMavlinkReady = false;
let isDroneConnected = false;
let lastDroneHeartbeat = 0; // C-04: Timestamp of last drone heartbeat for liveness tracking

let telemetryState = {
    timestamp: Date.now(),
    nav: { lat: 3.592105, lng: 98.674311, alt: 0.0, hdg: 0, spd: 0.0 },
    sys: { bat_pct: 100, bat_vol: 16.8, link: 100 },
    state: { mode: "STANDBY", is_armed: false, alert: null }
};

let missionState = { active: false, items: [], totalCount: 0, timeoutId: null }; // H-04: Store timeout ID

// C-01: Rate-limited error tracking for MAVLink parse errors
let lastParseErrTime = 0;
let parseErrCount = 0;

// Interval trackers for clean shutdown
let heartbeatIntervalId = null;
let livenessIntervalId = null;
let telemetryIntervalId = null;

// ==========================================
// MAVLINK PARSERS
// Receiver: sysid=0 (accepts all)
// Sender: sysid=254 (bypasses MAVProxy sysid 255 consuming messages)
// We initialize them sequentially to prevent xml2js race conditions.
// ==========================================
const mavReceiver = new MAVLink(0, 0, "v1.0", ["common", "ardupilotmega"]);
let mavSender = null;

mavReceiver.on('ready', () => {
    console.log('[MAVLINK] Receiver ready.');
    mavSender = new MAVLink(254, 190, "v1.0", ["common", "ardupilotmega"]);
    mavSender.on('ready', () => {
        console.log('[MAVLINK] Sender ready (sysid=254, compid=190).');
        isMavlinkReady = true;
    });
});

// ==========================================
// UDP CONNECTION
// ==========================================
const dgram = require('dgram');
const mavSocket = dgram.createSocket('udp4');

mavSocket.on('message', (data, rinfo) => {
    if (!isDroneConnected) {
        isDroneConnected = true;
        console.log(`[UDP] Receiving data from ${rinfo.address}:${rinfo.port}`);
    }
    // C-01: Rate-limited parse error logging instead of silent swallow
    try {
        mavReceiver.parse(data);
    } catch (e) {
        parseErrCount++;
        const now = Date.now();
        if (now - lastParseErrTime > 10000) {
            console.warn(`[MAVLINK] Parse errors: ${parseErrCount} in last ${Math.round((now - lastParseErrTime) / 1000)}s — latest: ${e.message}`);
            lastParseErrTime = now;
            parseErrCount = 0;
        }
    }
});

mavSocket.on('error', (err) => {
    console.error(`[UDP ERROR] ${err.message}`);
    isDroneConnected = false;
});

// Bind locally so we can receive packets if MAVProxy sends to us
mavSocket.bind(0, () => {
    console.log(`[UDP] Socket bound, ready to communicate with SITL at ${SITL_HOST}:${SITL_UDP_PORT}`);
    // Start pinging heartbeat to establish the UDP link
    heartbeatIntervalId = setInterval(() => {
        if (!isMavlinkReady) return;
        mavSender.createMessage("HEARTBEAT", {
            type: 6, autopilot: 8, base_mode: 0, custom_mode: 0, system_status: 0, mavlink_version: 3
        }, (msg) => {
            mavSocket.send(msg.buffer, SITL_UDP_PORT, SITL_HOST);
        });
    }, 1000);
});

// C-04: Liveness check — mark drone as disconnected if no heartbeat for 5 seconds
livenessIntervalId = setInterval(() => {
    if (isDroneConnected && lastDroneHeartbeat > 0 && (Date.now() - lastDroneHeartbeat) > 5000) {
        console.warn('[UDP] Drone heartbeat lost (5s timeout). Marking disconnected.');
        isDroneConnected = false;
        broadcastToWeb({ type: 'SYS_LOG', text: '⚠️ Drone heartbeat lost', time: Date.now() });
    }
}, 2000);

// Helper to write to UDP socket
function writeMavlink(buffer, callback) {
    mavSocket.send(buffer, SITL_UDP_PORT, SITL_HOST, callback);
}

// ==========================================
// INPUT VALIDATION (H-03, S-03)
// ==========================================
function validateAltitude(alt) {
    const n = Number(alt);
    if (isNaN(n)) return null;
    return Math.max(2, Math.min(120, n));
}

function validateWaypoints(waypoints) {
    if (!Array.isArray(waypoints) || waypoints.length === 0) return null;
    const validated = [];
    for (const wp of waypoints) {
        const lat = Number(wp.lat);
        const lng = Number(wp.lng);
        const alt = validateAltitude(wp.alt || 15);
        if (isNaN(lat) || isNaN(lng) || alt === null) return null;
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
        validated.push({ lat, lng, alt });
    }
    return validated;
}

function validateMode(modeName) {
    if (typeof modeName !== 'string') return null;
    const upper = modeName.toUpperCase();
    return ALLOWED_MODES.has(upper) ? upper : null;
}

// ==========================================
// TELEMETRY
// ==========================================
mavReceiver.on('GLOBAL_POSITION_INT', (message, fields) => {
    telemetryState.nav.lat = fields.lat / 10000000;
    telemetryState.nav.lng = fields.lon / 10000000;
    telemetryState.nav.alt = fields.relative_alt / 1000;
    telemetryState.nav.hdg = fields.hdg / 100;
});

mavReceiver.on('SYS_STATUS', (message, fields) => {
    let pct = fields.battery_remaining;
    // Fallback: If SITL or drone reports 0% or -1% but has voltage, derive from 3S LiPo voltage
    if ((pct <= 0 || pct > 100) && fields.voltage_battery > 0) {
        const v = fields.voltage_battery;
        if (v > 12600) pct = 100;
        else if (v < 10500) pct = 0;
        else pct = Math.round(((v - 10500) / (12600 - 10500)) * 100);
    }
    telemetryState.sys.bat_pct = pct;
    telemetryState.sys.bat_vol = fields.voltage_battery / 1000;
});

mavReceiver.on('HEARTBEAT', (message, fields) => {
    if (message.system !== 1) return; // Only process drone's heartbeat
    // C-04: Update liveness timestamp and re-mark as connected
    lastDroneHeartbeat = Date.now();
    if (!isDroneConnected) {
        isDroneConnected = true;
        console.log('[UDP] Drone heartbeat re-acquired.');
        broadcastToWeb({ type: 'SYS_LOG', text: '✅ Drone heartbeat re-acquired', time: Date.now() });
    }
    const isArmed = (fields.base_mode & 128) !== 0;
    telemetryState.state.is_armed = isArmed;
    const modeName = COPTER_MODES[fields.custom_mode] || `MODE_${fields.custom_mode}`;
    telemetryState.state.mode = modeName;
});

mavReceiver.on('VFR_HUD', (message, fields) => {
    telemetryState.nav.spd = fields.groundspeed || 0;
});

mavReceiver.on('STATUSTEXT', (message, fields) => {
    console.log(`[DRONE] 📢: ${fields.text}`);
    broadcastToWeb({ type: 'SYS_LOG', text: fields.text, time: Date.now() });
});

mavReceiver.on('COMMAND_ACK', (message, fields) => {
    const ok = fields.result === 0;
    const text = ok ? `✅ CMD ${fields.command} OK` : `❌ CMD ${fields.command} REJECTED (${fields.result})`;
    console.log(`[ACK] ${text}`);
    // H-11: Broadcast structured COMMAND_ACK so frontend can clear pending state
    broadcastToWeb({ type: 'COMMAND_ACK', command: fields.command, result: fields.result, text, time: Date.now() });
    broadcastToWeb({ type: 'SYS_LOG', text, time: Date.now() });
});

// ==========================================
// MISSION PROTOCOL (Named event listeners only)
// C-03 FIX: Removed duplicate raw 'message' handlers for IDs 40/47.
// Only use named events for MISSION_REQUEST and MISSION_ACK.
// ==========================================
mavReceiver.on('MISSION_REQUEST', (message, fields) => {
    console.log(`[MISSION] MISSION_REQUEST event: seq=${fields.seq}`);
    handleMissionRequest(fields.seq);
});

mavReceiver.on('MISSION_ACK', (message, fields) => {
    console.log(`[MISSION] MISSION_ACK event: type=${fields.type}`);
    handleMissionAck(fields.type);
});

// ==========================================
// RAW 'message' EVENT — ONLY for MISSION_REQUEST_INT (ID 51)
// C-03 FIX: This handler ONLY processes msg ID 51 which has no named event.
// IDs 40 and 47 are handled above via named events — NOT duplicated here.
// H-06 FIX: Removed all debug logging (battery debug, mission raw ID dump).
// ==========================================
mavReceiver.on('message', (message) => {
    // MISSION_REQUEST_INT = msg ID 51 (no named event in mavlink npm v1.x)
    if (message.id === 51 && missionState.active) {
        try {
            // M-03: Bounds-checked manual parse of MISSION_REQUEST_INT
            if (message.payload && message.payload.length >= 2) {
                const seq = message.payload.readUInt16LE(0);
                console.log(`[RAW MSG] MISSION_REQUEST_INT from sys=${message.system} seq=${seq}`);
                handleMissionRequest(seq);
            } else {
                console.warn('[RAW MSG] MISSION_REQUEST_INT payload too short');
            }
        } catch (e) {
            console.error('[RAW MSG] Error parsing MISSION_REQUEST_INT:', e.message);
        }
    }
});

// ==========================================
// MISSION HANDLERS
// ==========================================
function handleMissionRequest(seq) {
    if (!missionState.active) return;
    if (seq >= missionState.items.length) {
        console.warn(`[MISSION] Bad seq=${seq}, max=${missionState.items.length - 1}`);
        return;
    }
    sendMissionItem(seq);
}

function handleMissionAck(ackType) {
    if (!missionState.active) return;

    // H-04: Clear the timeout since we got an ACK
    if (missionState.timeoutId) {
        clearTimeout(missionState.timeoutId);
        missionState.timeoutId = null;
    }

    const ok = ackType === 0;
    const text = ok
        ? `✅ MISSION UPLOADED (${missionState.totalCount} items)`
        : `❌ MISSION FAILED (code ${ackType})`;
    console.log(`[MISSION] ${text}`);
    broadcastToWeb({ type: 'MISSION_ACK', success: ok, text, time: Date.now() });
    broadcastToWeb({ type: 'SYS_LOG', text, time: Date.now() });
    if (ok) {
        // Reset mission index to 1 so the drone executes the new mission from the beginning!
        mavSender.createMessage("MISSION_SET_CURRENT", {
            target_system: 1, target_component: 1, seq: 1
        }, (msg) => {
            writeMavlink(msg.buffer, (err) => {
                if (!err) console.log(`[MISSION] MISSION_SET_CURRENT to seq=1`);
            });
        });
    }

    missionState.active = false;
    missionState.items = [];
}

// ==========================================
// BROADCAST HELPER (P-03: Backpressure check)
// ==========================================
const WS_BUFFER_HIGH_WATER = 64 * 1024; // 64KB — skip if client is slow

function broadcastToWeb(payload) {
    if (!wss) return; // Server not yet ready (e.g., during port recovery)
    const json = JSON.stringify(payload);
    wss.clients.forEach((c) => {
        if (c.readyState === WebSocket.OPEN) {
            // P-03: Skip slow clients to prevent server-side memory growth
            if (c.bufferedAmount > WS_BUFFER_HIGH_WATER) return;
            c.send(json);
        }
    });
}

// ==========================================
// COMMAND_LONG
// ==========================================
function executeMavlinkCommand(commandId, params = []) {
    if (!isMavlinkReady || !isDroneConnected) return false;
    console.log(`[CMD] COMMAND_LONG id=${commandId}`);
    mavSender.createMessage("COMMAND_LONG", {
        target_system: 1, target_component: 1,
        command: commandId, confirmation: 0,
        param1: params[0] || 0, param2: params[1] || 0,
        param3: params[2] || 0, param4: params[3] || 0,
        param5: params[4] || 0, param6: params[5] || 0,
        param7: params[6] || 0
    }, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[UDP] CMD err:`, err.message);
            else console.log(`[UDP] CMD sent (${msg.buffer.length}B)`);
        });
    });
    return true;
}

// ==========================================
// SET_MODE
// ==========================================
function setFlightMode(modeName) {
    if (!isMavlinkReady || !isDroneConnected) return;
    const modeNum = MODE_NAME_TO_NUM[modeName];
    if (modeNum === undefined) { console.error(`[MODE] Unknown: ${modeName}`); return; }
    const baseMode = 1 | (telemetryState.state.is_armed ? 128 : 0);
    console.log(`[MODE] → ${modeName} (${modeNum})`);
    mavSender.createMessage("SET_MODE", {
        target_system: 1, base_mode: baseMode, custom_mode: modeNum
    }, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[UDP] SET_MODE err:`, err.message);
            else console.log(`[UDP] SET_MODE sent (${msg.buffer.length}B)`);
        });
    });
}

// ==========================================
// MISSION_ITEM SEND
// ==========================================
function sendMissionItem(seq) {
    const item = missionState.items[seq];
    console.log(`[MISSION] → seq=${seq} cmd=${item.command} (${item.x},${item.y}) alt=${item.z}`);
    mavSender.createMessage("MISSION_ITEM", item, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[MISSION] err seq=${seq}:`, err.message);
            else console.log(`[MISSION] seq=${seq} sent (${msg.buffer.length}B)`);
        });
    });
}

// ==========================================
// UPLOAD MISSION
// ==========================================
function uploadMission(waypoints) {
    if (!isMavlinkReady || !isDroneConnected) return;

    const items = [];

    // seq 0: HOME
    items.push({
        target_system: 1, target_component: 1,
        seq: 0, frame: 0, command: 16, current: 1, autocontinue: 1,
        param1: 0, param2: 0, param3: 0, param4: 0,
        x: telemetryState.nav.lat, y: telemetryState.nav.lng, z: 0
    });

    // seq 1: TAKEOFF
    items.push({
        target_system: 1, target_component: 1,
        seq: 1, frame: 3, command: 22, current: 0, autocontinue: 1,
        param1: 0, param2: 0, param3: 0, param4: 0,
        x: telemetryState.nav.lat, y: telemetryState.nav.lng, z: waypoints[0]?.alt || 15
    });

    // seq 2..N: WAYPOINTS
    waypoints.forEach((wp, i) => {
        items.push({
            target_system: 1, target_component: 1,
            seq: i + 2, frame: 3, command: 16, current: 0, autocontinue: 1,
            param1: 0, param2: 5, param3: 0, param4: 0,
            x: wp.lat, y: wp.lng, z: wp.alt || 15
        });
    });

    missionState.active = true;
    missionState.items = items;
    missionState.totalCount = items.length;

    console.log(`[MISSION] Uploading ${items.length} items`);
    broadcastToWeb({ type: 'SYS_LOG', text: `📡 Uploading ${items.length} mission items...`, time: Date.now() });

    mavSender.createMessage("MISSION_COUNT", {
        target_system: 1, target_component: 1, count: items.length
    }, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[MISSION] err sending count:`, err.message);
            else console.log(`[MISSION] MISSION_COUNT(${items.length}) sent`);
        });
    });

    // H-04: Store timeout ID so it can be cleared on success
    missionState.timeoutId = setTimeout(() => {
        if (missionState.active) {
            console.warn('[MISSION] Timeout (15s)');
            missionState.active = false;
            missionState.items = [];
            missionState.timeoutId = null;
            broadcastToWeb({ type: 'SYS_LOG', text: '⚠️ Mission upload timed out', time: Date.now() });
            broadcastToWeb({ type: 'MISSION_ACK', success: false, text: 'Timed out', time: Date.now() });
        }
    }, 15000);
}

// ==========================================
// TAKEOFF SEQUENCE: GUIDED → ARM → TAKEOFF
// H-02: Added guard checks and extended timeouts with status feedback
// ==========================================
function executeFullTakeoff(alt) {
    console.log(`[TAKEOFF] Sequence → ${alt}m`);
    broadcastToWeb({ type: 'SYS_LOG', text: `🚀 Takeoff sequence initiated → ${alt}m`, time: Date.now() });

    // Step 1: Switch to GUIDED mode
    setFlightMode("GUIDED");
    broadcastToWeb({ type: 'SYS_LOG', text: '📡 Step 1/3: Switching to GUIDED mode...', time: Date.now() });

    // Step 2: ARM — check if mode is GUIDED before arming
    setTimeout(() => {
        if (telemetryState.state.mode !== 'GUIDED') {
            console.warn(`[TAKEOFF] Mode is ${telemetryState.state.mode}, not GUIDED. Retrying mode switch...`);
            setFlightMode("GUIDED");
            broadcastToWeb({ type: 'SYS_LOG', text: '⚠️ Retrying GUIDED mode switch...', time: Date.now() });
        }
        setTimeout(() => {
            broadcastToWeb({ type: 'SYS_LOG', text: '📡 Step 2/3: Arming motors...', time: Date.now() });
            executeMavlinkCommand(400, [1, 0, 0, 0, 0, 0, 0]);
        }, 500);
    }, 2000);

    // Step 3: TAKEOFF — check if armed before sending takeoff
    setTimeout(() => {
        if (!telemetryState.state.is_armed) {
            console.warn('[TAKEOFF] Drone not armed yet. Aborting takeoff command.');
            broadcastToWeb({ type: 'SYS_LOG', text: '❌ Takeoff aborted: drone not armed. Check pre-arm conditions.', time: Date.now() });
            return;
        }
        broadcastToWeb({ type: 'SYS_LOG', text: `📡 Step 3/3: Sending TAKEOFF to ${alt}m...`, time: Date.now() });
        executeMavlinkCommand(22, [0, 0, 0, 0, 0, 0, alt]);
    }, 5000);
}

// ==========================================
// WEBSOCKET SERVER (H-05: Authentication)
// ==========================================
let wss;

function startWebSocketServer(port, retried = false) {
  const server = new WebSocket.Server({ port });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && !retried) {
      console.warn(`[WS] Port ${port} in use. Attempting to free it...`);
      const { execSync } = require('child_process');
      try {
        // Find and kill the process using the port
        const output = execSync(`lsof -ti :${port}`).toString().trim();
        const pids = output.split('\n').filter(Boolean);
        for (const pid of pids) {
          if (parseInt(pid) !== process.pid) {
            console.log(`[WS] Killing old process on port ${port}: PID ${pid}`);
            try { process.kill(parseInt(pid), 'SIGTERM'); } catch { /* already dead */ }
          }
        }
      } catch { /* lsof failed — port may have freed itself */ }
      // Retry after a short delay
      setTimeout(() => startWebSocketServer(port, true), 1500);
    } else {
      console.error(`[WS] Fatal error: ${err.message}`);
      process.exit(1);
    }
  });

  server.on('listening', () => {
    console.log(`[WS] WebSocket server listening on port ${port}`);
    wss = server;
    setupWebSocketHandlers(server);
  });
}

startWebSocketServer(WS_PORT);

function setupWebSocketHandlers(server) {
  server.on('connection', (ws, req) => {
    // H-05: Token authentication (if GCS_AUTH_TOKEN is set)
    if (GCS_AUTH_TOKEN) {
        const url = new URL(req.url, `http://${req.headers.host}`);
        const token = url.searchParams.get('token');
        if (token !== GCS_AUTH_TOKEN) {
            console.warn(`[WS] Unauthorized connection attempt from ${req.socket.remoteAddress}`);
            ws.close(4001, 'Unauthorized');
            return;
        }
    }

    console.log(`[WS] Frontend connected from ${req.socket.remoteAddress}`);

    ws.on('message', (raw) => {
        try {
            const d = JSON.parse(raw);
            console.log(`[WS] ←`, d);
            switch (d.action) {
                case 'ARM':
                    executeMavlinkCommand(400, [1, 0, 0, 0, 0, 0, 0]);
                    break;

                case 'DISARM':
                    executeMavlinkCommand(400, [0, 0, 0, 0, 0, 0, 0]);
                    break;

                case 'TAKEOFF': {
                    // H-03: Validate altitude
                    const alt = validateAltitude(d.altitude || 10);
                    if (alt === null) {
                        ws.send(JSON.stringify({ type: 'SYS_LOG', text: '❌ Invalid altitude', time: Date.now() }));
                    } else {
                        executeFullTakeoff(alt);
                    }
                    break;
                }

                case 'SET_MODE': {
                    // H-03: Validate mode name against whitelist
                    const mode = validateMode(d.mode);
                    if (mode === null) {
                        ws.send(JSON.stringify({ type: 'SYS_LOG', text: `❌ Unknown mode: ${d.mode}`, time: Date.now() }));
                    } else {
                        setFlightMode(mode);
                    }
                    break;
                }

                case 'UPLOAD_MISSION': {
                    // H-03: Validate waypoints
                    const waypoints = validateWaypoints(d.waypoints);
                    if (waypoints === null) {
                        ws.send(JSON.stringify({ type: 'SYS_LOG', text: '❌ Invalid waypoints (check lat/lng/alt)', time: Date.now() }));
                        ws.send(JSON.stringify({ type: 'MISSION_ACK', success: false, text: 'Invalid waypoints', time: Date.now() }));
                    } else {
                        uploadMission(waypoints);
                    }
                    break;
                }

                default:
                    console.warn(`[WS] Unknown action: ${d.action}`);
            }
        } catch (e) {
            console.error('[WS] Message parse error:', e.message);
        }
    });

    ws.on('close', () => {
        console.log(`[WS] Client disconnected`);
    });
  });
}

// ==========================================
// TELEMETRY BROADCAST (10Hz)
// ==========================================
telemetryIntervalId = setInterval(() => {
    telemetryState.timestamp = Date.now();
    broadcastToWeb(telemetryState);
}, TRANSMISSION_RATE);

// ==========================================
// GRACEFUL SHUTDOWN (M-02)
// ==========================================
function shutdown(signal) {
    console.log(`\n[GCS BRIDGE] ${signal} received. Shutting down gracefully...`);

    // Clear intervals
    if (heartbeatIntervalId) clearInterval(heartbeatIntervalId);
    if (livenessIntervalId) clearInterval(livenessIntervalId);
    if (telemetryIntervalId) clearInterval(telemetryIntervalId);

    // Clear mission timeout if active
    if (missionState.timeoutId) {
        clearTimeout(missionState.timeoutId);
    }

    // Notify all connected clients
    const shutdownMsg = JSON.stringify({ type: 'SYS_LOG', text: '⚠️ GCS Bridge shutting down', time: Date.now() });
    if (wss) {
        wss.clients.forEach((c) => {
            if (c.readyState === WebSocket.OPEN) {
                c.send(shutdownMsg);
                c.close(1001, 'Server shutting down');
            }
        });

        // Close WebSocket server
        wss.close(() => {
            console.log('[WS] Server closed.');
        });
    }

    // Close UDP socket
    try {
        mavSocket.close();
        console.log('[UDP] Socket closed.');
    } catch (e) { /* already closed */ }

    setTimeout(() => {
        console.log('[GCS BRIDGE] Shutdown complete.');
        process.exit(0);
    }, 500);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// ==========================================
// INIT
// ==========================================
console.log(`[GCS BRIDGE] Starting...`);
console.log(`→ SITL: ${SITL_HOST}:${SITL_UDP_PORT} | WS: ws://0.0.0.0:${WS_PORT}`);
if (GCS_AUTH_TOKEN) {
    console.log(`→ Auth: Token required (connect with ?token=<secret>)`);
} else {
    console.log(`→ Auth: DISABLED (set GCS_AUTH_TOKEN env to enable)`);
}