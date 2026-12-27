require('dotenv').config();
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');
const MAVLink = require('mavlink');
const EventEmitter = require('events');
const jwt = require('jsonwebtoken');
const UdpTransport = require('./transports/UdpTransport');
const SerialTransport = require('./transports/SerialTransport');

// ==========================================
// CONFIGURATION (S-04: Environment variables with fallbacks)
// ==========================================
// Sprint 5: Dynamic discovery — SITL_HOST is now optional.
// DISCOVERY_MODE: 'auto' (default) — learn drone IP from first HEARTBEAT
//                 'static' — legacy behavior, requires SITL_HOST
//                 'broadcast' — always use broadcast address
const DISCOVERY_MODE = (process.env.DISCOVERY_MODE || 'auto').toLowerCase();
const SITL_HOST = process.env.SITL_HOST || null; // Only used in 'static' mode
const SITL_UDP_PORT = parseInt(process.env.SITL_UDP_PORT, 10) || 14550;
const WS_PORT = parseInt(process.env.WS_PORT, 10) || 8080;
const TRANSMISSION_RATE = parseInt(process.env.TRANSMISSION_RATE, 10) || 100;
const STALE_TIMEOUT_MS = parseInt(process.env.STALE_TIMEOUT_MS, 10) || 5000;
const DISCOVERY_BROADCAST_ADDR = process.env.DISCOVERY_BROADCAST_ADDR || '255.255.255.255';

// Transport selection: 'udp' (default) or 'serial' (direct FC connection)
const MAVLINK_TRANSPORT = (process.env.MAVLINK_TRANSPORT || 'udp').toLowerCase();
const SERIAL_PORT = process.env.SERIAL_PORT || null;
const SERIAL_BAUD = parseInt(process.env.SERIAL_BAUD, 10) || 115200;

// Sprint 4: JWT Authentication — replaces static GCS_AUTH_TOKEN
const JWT_SECRET = process.env.JWT_SECRET;
const LOGIN_PIN = process.env.LOGIN_PIN;
if (!JWT_SECRET || !LOGIN_PIN) {
  console.error('JWT_SECRET and LOGIN_PIN must be set in .env');
  process.exit(1);
}
const JWT_EXPIRY = '24h';

// YOLO Integration: Shared-secret token for internal Pi-to-server WS connections
// The Python inference script on the Raspberry Pi connects via /internal?token=<value>
const INTERNAL_WS_TOKEN = process.env.INTERNAL_WS_TOKEN || '';
if (!INTERNAL_WS_TOKEN) {
    console.warn('[⚠ SECURITY] INTERNAL_WS_TOKEN is not set in .env — /internal WebSocket path will REJECT all connections until configured.');
}

// Validate discovery mode
if (DISCOVERY_MODE === 'static' && !SITL_HOST) {
    console.error('[FATAL] DISCOVERY_MODE=static requires SITL_HOST to be set in .env');
    process.exit(1);
}

// Validate serial transport config
if (MAVLINK_TRANSPORT === 'serial' && !SERIAL_PORT) {
    console.error('[FATAL] MAVLINK_TRANSPORT=serial requires SERIAL_PORT to be set in .env (e.g. /dev/tty.usbmodem3101)');
    process.exit(1);
}

// ==========================================
// MAVLINK VEHICLE & MODE DEFINITIONS (Task 1 Verified)
// Supports ArduCopter, ArduPlane, and VTOL (QuadPlane)
// ==========================================

// MAV_TYPE Enums (MAVLink Spec)
const MAV_TYPE = {
  FIXED_WING: 1,
  QUADROTOR: 2,
  COAXIAL: 3,
  HELICOPTER: 4,
  HEXAROTOR: 13,
  OCTOROTOR: 14,
  TRICOPTER: 15,
  VTOL_DUOROTOR: 19,
  VTOL_QUADROTOR: 20,
  VTOL_TILTROTOR: 21,
  VTOL_RESERVED: 22,
};

// ArduCopter Mode Map
const COPTER_MODES = {
  0: 'STABILIZE', 1: 'ACRO', 2: 'ALT_HOLD', 3: 'AUTO',
  4: 'GUIDED', 5: 'LOITER', 6: 'RTL', 7: 'CIRCLE',
  9: 'LAND', 11: 'DRIFT', 13: 'SPORT', 14: 'FLIP',
  15: 'AUTOTUNE', 16: 'POSHOLD', 17: 'BRAKE', 18: 'THROW',
  19: 'AVOID_ADSB', 20: 'GUIDED_NOGPS', 21: 'SMART_RTL',
};

// ArduPlane / VTOL (QuadPlane) Mode Map
// Task 1 Verification Source: ArduPilot ArduPlane/defines.h Mode enum
const PLANE_VTOL_MODES = {
  0: 'MANUAL', 1: 'CIRCLE', 2: 'STABILIZE', 3: 'TRAINING',
  4: 'ACRO', 5: 'FBWA', 6: 'FBWB', 7: 'CRUISE',
  8: 'AUTOTUNE', 10: 'AUTO', 11: 'RTL', 12: 'LOITER',
  13: 'TAKEOFF', 14: 'AVOID_ADSB', 15: 'GUIDED', 16: 'INITIALISING',
  17: 'QSTABILIZE', 18: 'QHOVER', 19: 'QLOITER', 20: 'QLAND',
  21: 'QRTL', 22: 'QAUTOTUNE', 23: 'QACRO',
};

const ALLOWED_MODES = new Set([
  ...Object.values(COPTER_MODES),
  ...Object.values(PLANE_VTOL_MODES),
]);


// Current detected vehicle info
let detectedVehicleInfo = {
  rawType: 2,             // Default MAV_TYPE_QUADROTOR
  rawAutopilot: 3,        // Default MAV_AUTOPILOT_ARDUPILOTMEGA
  typeLabel: 'QUADROTOR',
  autopilotLabel: 'ArduPilot',
  isVTOL: false,
  isPlane: false,
  activeModeMap: COPTER_MODES,
  compid: 0,              // Learned from HEARTBEAT; default 0 (MAV_COMP_ID_ALL)
};

function updateVehicleType(rawType, rawAutopilot, compid) {
  // Always update compid if provided (it may change without type changing)
  if (compid !== undefined && detectedVehicleInfo.compid !== compid) {
    console.log(`[VEHICLE] Component ID learned: compid=${compid} (was ${detectedVehicleInfo.compid})`);
    detectedVehicleInfo.compid = compid;
  }

  if (detectedVehicleInfo.rawType === rawType && detectedVehicleInfo.rawAutopilot === rawAutopilot) return;

  const isVTOL = [19, 20, 21, 22].includes(rawType);
  const isPlane = rawType === MAV_TYPE.FIXED_WING || isVTOL;

  let typeLabel = 'QUADROTOR';
  if (rawType === MAV_TYPE.FIXED_WING) typeLabel = 'FIXED_WING';
  else if (isVTOL) typeLabel = 'VTOL_QUADPLANE';
  else if (rawType === MAV_TYPE.HEXAROTOR) typeLabel = 'HEXAROTOR';

  let autopilotLabel = 'ArduPilot';
  if (rawAutopilot === 12) autopilotLabel = 'PX4';
  else if (rawAutopilot === 0) autopilotLabel = 'Custom_STM32H7';

  const prevCompid = detectedVehicleInfo.compid;
  detectedVehicleInfo = {
    rawType,
    rawAutopilot,
    typeLabel,
    autopilotLabel,
    isVTOL,
    isPlane,
    activeModeMap: isPlane ? PLANE_VTOL_MODES : COPTER_MODES,
    compid: (compid !== undefined) ? compid : prevCompid,
  };

  console.log(`[VEHICLE] Type Learned: ${typeLabel} (type=${rawType}, ap=${rawAutopilot}, compid=${detectedVehicleInfo.compid}) | ModeMap: ${isPlane ? 'ArduPlane/VTOL' : 'ArduCopter'}`);
  broadcastToWeb({ type: 'VEHICLE_INFO', vehicleInfo: detectedVehicleInfo, time: Date.now() });
}

function getModeNameFromCustomMode(customMode) {
  return detectedVehicleInfo.activeModeMap[customMode] || `MODE_${customMode}`;
}

function getCustomModeNumber(modeName) {
  const upper = String(modeName).toUpperCase();
  for (const [num, name] of Object.entries(detectedVehicleInfo.activeModeMap)) {
    if (name === upper) return parseInt(num, 10);
  }
  // Fallback to Copter lookup
  for (const [num, name] of Object.entries(COPTER_MODES)) {
    if (name === upper) return parseInt(num, 10);
  }
  // Fallback to Plane lookup
  for (const [num, name] of Object.entries(PLANE_VTOL_MODES)) {
    if (name === upper) return parseInt(num, 10);
  }
  return undefined;
}

// ==========================================
// STATE
// ==========================================
let isMavlinkReady = false;
let lastDroneHeartbeat = 0; // C-04: Timestamp of last drone heartbeat for liveness tracking

// isDroneConnected: derived from transport endpoint resolution AND application-
// level heartbeat liveness. Both must be true for commands to be sent.
// NOT a separately-tracked flag — always reflects the current authoritative state.
function isDroneConnected() {
    return transport.isConnected && connectionState === ConnState.CONNECTED;
}

// Connection state machine (application-level liveness)
// DISCOVERING → CONNECTED → STALE → DISCOVERING (cycle)
// Note: 'CONNECTED' means heartbeat is being received (liveness).
// Transport-level endpoint resolution is separate (transport.isConnected).
const ConnState = { DISCOVERING: 'DISCOVERING', CONNECTED: 'CONNECTED', STALE: 'STALE' };
let connectionState = ConnState.DISCOVERING;

let telemetryState = {
    timestamp: Date.now(),
    nav: {
        lat: 0, lng: 0, alt: 0.0, hdg: 0, spd: 0.0,
        climb: 0.0, pitch: 0.0, roll: 0.0,
        sats: 255,      // MAVLink spec sentinel: 255 = unknown / no fix
        hdop: null,     // null = unknown / no fix (sentinel 65535 or missing)
        fix_type: 0     // 0 = No GPS, 1 = No Fix
    },
    sys: { bat_pct: 0, bat_vol: 0, link: 0 },
    state: { mode: "STANDBY", is_armed: false, alert: null }
};

let missionState = { active: false, items: [], totalCount: 0, timeoutId: null }; // H-04: Store timeout ID

// Sprint 2: EventEmitter for COMMAND_ACK resolution in closed-loop sequences
const ackEmitter = new EventEmitter();
let takeoffInProgress = false;

// C-01: Rate-limited error tracking for MAVLink parse errors
let lastParseErrTime = 0;
let parseErrCount = 0;

// Interval trackers for clean shutdown
let heartbeatIntervalId = null;
let livenessIntervalId = null;
let telemetryIntervalId = null;

// Sprint 5: Connection state transition helper
function transitionTo(newState, reason) {
    if (connectionState === newState) return;
    const prev = connectionState;
    connectionState = newState;
    console.log(`[CONN] ${prev} → ${newState} | ${reason}`);
    broadcastToWeb({ type: 'CONN_STATE', state: newState, reason, time: Date.now() });
}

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
        requestDataStreams(true);
    });
});

// ==========================================
// TRANSPORT LAYER
// ==========================================
const transport = MAVLINK_TRANSPORT === 'serial'
    ? new SerialTransport()
    : new UdpTransport();
const transportLabel = MAVLINK_TRANSPORT === 'serial' ? 'SERIAL' : 'UDP';

// Wire protocol version tracking — logs which MAVLink version (v1/v2)
// the FC actually sends, to distinguish active vs latent code paths.
let wireProtocolLogged = false;

let rxBuffer = Buffer.alloc(0);

// Transport emits raw bytes — we handle MAVLink stream framing & parsing here
transport.on('data', (data, meta) => {
    rxBuffer = Buffer.concat([rxBuffer, data]);

    while (rxBuffer.length > 0) {
        let syncIndex = -1;
        for (let i = 0; i < rxBuffer.length; i++) {
            if (rxBuffer[i] === 0xFE || rxBuffer[i] === 0xFD) {
                syncIndex = i;
                break;
            }
        }

        if (syncIndex === -1) {
            rxBuffer = Buffer.alloc(0);
            break;
        }

        if (syncIndex > 0) {
            rxBuffer = rxBuffer.slice(syncIndex);
        }

        const syncByte = rxBuffer[0];

        if (syncByte === 0xFE) { // MAVLink v1
            if (rxBuffer.length < 8) break;
            const payloadLen = rxBuffer[1];
            const pktLen = 8 + payloadLen;
            if (rxBuffer.length < pktLen) break;

            const pkt = rxBuffer.slice(0, pktLen);
            rxBuffer = rxBuffer.slice(pktLen);

            if (!wireProtocolLogged) {
                wireProtocolLogged = true;
                console.log(`[WIRE] First incoming frame sync byte: 0xFE (MAVLink v1)`);
            }
            try {
                mavReceiver.parse(pkt);
            } catch (e) {
                parseErrCount++;
            }
        } else if (syncByte === 0xFD) { // MAVLink v2
            if (rxBuffer.length < 12) break;
            const payloadLen = rxBuffer[1];
            const pktLen = 12 + payloadLen;
            if (rxBuffer.length < pktLen) break;

            const pkt = rxBuffer.slice(0, pktLen);
            rxBuffer = rxBuffer.slice(pktLen);

            if (!wireProtocolLogged) {
                wireProtocolLogged = true;
                console.log(`[WIRE] First incoming frame sync byte: 0xFD (MAVLink v2)`);
            }
            try {
                parseMAVLinkV2(pkt);
            } catch (e) {
                parseErrCount++;
            }
        }
    }

    if (rxBuffer.length > 4096) {
        rxBuffer = rxBuffer.slice(rxBuffer.length - 1024);
    }
});

transport.on('error', (err) => {
    console.error(`[TRANSPORT ERROR] ${err.message}`);
});

// Transport-level endpoint resolution (drone address known)
transport.on('endpoint-resolved', (endpoint) => {
    const sender = (endpoint.address && endpoint.port)
        ? `${endpoint.address}:${endpoint.port}`
        : (MAVLINK_TRANSPORT === 'serial' ? `serial:${SERIAL_PORT}` : 'unknown');
    broadcastToWeb({ type: 'SYS_LOG', text: `🎯 Drone endpoint: ${sender}`, time: Date.now() });

    // If we were STALE or DISCOVERING, transition to CONNECTED now that we
    // have a resolved endpoint AND will expect heartbeats
    if (connectionState !== ConnState.CONNECTED) {
        transitionTo(ConnState.CONNECTED, `Endpoint resolved at ${sender}`);
    }
});

// Initialize transport with mode-appropriate config
const transportConfig = MAVLINK_TRANSPORT === 'serial'
    ? { path: SERIAL_PORT, baudRate: SERIAL_BAUD }
    : { port: SITL_UDP_PORT, discoveryMode: DISCOVERY_MODE, staticHost: SITL_HOST, staticPort: SITL_UDP_PORT };

transport.open(transportConfig).then(() => {
    // Smart heartbeat sender — broadcast during discovery, unicast when connected
    heartbeatIntervalId = setInterval(() => {
        if (!isMavlinkReady) return;
        mavSender.createMessage("HEARTBEAT", {
            type: 6, autopilot: 8, base_mode: 0, custom_mode: 0, system_status: 0, mavlink_version: 3
        }, (msg) => {
            if (transport.isConnected) {
                // Unicast to known drone (or write to serial port)
                transport.write(msg.buffer);
            } else if (MAVLINK_TRANSPORT !== 'serial' && DISCOVERY_MODE !== 'static') {
                // Broadcast to discover drone on the network (UDP only)
                transport.broadcast(msg.buffer, SITL_UDP_PORT, DISCOVERY_BROADCAST_ADDR);
            }
        });
    }, 1000);
}).catch((err) => {
    console.error(`[FATAL] Transport failed to open: ${err.message}`);
    process.exit(1);
});

// Application-level heartbeat liveness check (transport-agnostic)
// This tracks whether the vehicle is sending HEARTBEAT messages,
// separate from whether the transport endpoint is resolved.
livenessIntervalId = setInterval(() => {
    if (connectionState === ConnState.CONNECTED && lastDroneHeartbeat > 0) {
        const elapsed = Date.now() - lastDroneHeartbeat;
        if (elapsed > STALE_TIMEOUT_MS) {
            transitionTo(ConnState.STALE, `No heartbeat for ${Math.round(elapsed / 1000)}s`);
            broadcastToWeb({ type: 'SYS_LOG', text: '⚠️ Drone heartbeat lost — entering STALE state', time: Date.now() });

            // In auto mode, clear transport endpoint to restart broadcast discovery
            if (MAVLINK_TRANSPORT === 'udp' && DISCOVERY_MODE === 'auto') {
                console.log('[DISCOVERY] Clearing cached endpoint — restarting broadcast probe');
                transport.clearEndpoint();
                transitionTo(ConnState.DISCOVERING, 'Broadcast re-discovery initiated');
            }
        }
    }
}, 2000);

// writeMavlink — delegates to transport.write()
function writeMavlink(buffer, callback) {
    transport.write(buffer, callback);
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

let mavSeqV2 = 0;

function buildMavlinkV2Packet(msgid, payload, crcExtra) {
    const payloadLen = payload.length;
    const buf = Buffer.alloc(10 + payloadLen + 2);
    buf[0] = 0xFD; // v2 sync
    buf[1] = payloadLen;
    buf[2] = 0x00; // incompat
    buf[3] = 0x00; // compat
    buf[4] = (mavSeqV2++) & 0xFF;
    buf[5] = 254;  // sysid
    buf[6] = 190;  // compid
    buf[7] = msgid & 0xFF;
    buf[8] = (msgid >> 8) & 0xFF;
    buf[9] = (msgid >> 16) & 0xFF;
    payload.copy(buf, 10);

    let crc = 0xFFFF;
    for (let i = 1; i < 10 + payloadLen; i++) {
        let tmp = buf[i] ^ (crc & 0xFF);
        tmp = (tmp ^ (tmp << 4)) & 0xFF;
        crc = (crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4);
    }
    let tmp = crcExtra ^ (crc & 0xFF);
    tmp = (tmp ^ (tmp << 4)) & 0xFF;
    crc = (crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4);

    buf.writeUInt16LE(crc & 0xFFFF, 10 + payloadLen);
    return buf;
}

function sendMavlinkV2RequestDataStream(streamId = 0, rate = 4) {
    const payload = Buffer.alloc(6);
    payload.writeUInt16LE(rate, 0); // req_message_rate
    payload[2] = 1; // target_system
    payload[3] = detectedVehicleInfo.compid || 1; // target_component
    payload[4] = streamId; // req_stream_id
    payload[5] = 1; // start_stop
    const pkt = buildMavlinkV2Packet(66, payload, 21); // CRC_EXTRA = 21
    writeMavlink(pkt, (err) => {
        if (!err) {
            console.log(`[MAVLINK v2] Sent REQUEST_DATA_STREAM streamId=${streamId} @ ${rate}Hz (compid=${detectedVehicleInfo.compid || 1})`);
        }
    });
}

let mavSeqV1 = 0;

function sendMavlinkV1RequestDataStream(streamId = 0, rate = 4) {
    const payload = Buffer.alloc(6);
    payload.writeUInt16LE(rate, 0);               // req_message_rate (uint16_t LE)
    payload[2] = 1;                              // target_system (uint8_t)
    payload[3] = detectedVehicleInfo.compid || 1; // target_component (uint8_t)
    payload[4] = streamId;                       // req_stream_id (uint8_t)
    payload[5] = 1;                              // start_stop (uint8_t)

    const header = Buffer.alloc(6);
    header[0] = 0xFE;                             // v1 sync
    header[1] = 6;                                // payload len
    header[2] = (mavSeqV1++) & 0xFF;              // packet seq
    header[3] = 255;                              // sysid (Standard GCS 255)
    header[4] = 0;                                // compid (Standard GCS 0)
    header[5] = 66;                               // msgid (REQUEST_DATA_STREAM)

    const pktWithoutCrc = Buffer.concat([header, payload]);

    let crc = 0xFFFF;
    for (let i = 1; i < pktWithoutCrc.length; i++) {
        let tmp = pktWithoutCrc[i] ^ (crc & 0xFF);
        tmp = (tmp ^ (tmp << 4)) & 0xFF;
        crc = (crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4);
    }
    let tmp = 21 ^ (crc & 0xFF); // CRC_EXTRA = 21 for REQUEST_DATA_STREAM
    tmp = (tmp ^ (tmp << 4)) & 0xFF;
    crc = (crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4);

    const crcBuf = Buffer.alloc(2);
    crcBuf.writeUInt16LE(crc & 0xFFFF, 0);

    const fullPacket = Buffer.concat([pktWithoutCrc, crcBuf]);

    writeMavlink(fullPacket, (err) => {
        if (!err) {
            console.log(`[MAVLINK v1 FIX] Sent REQUEST_DATA_STREAM sysid=255 streamId=${streamId} @ ${rate}Hz hex=${fullPacket.toString('hex')}`);
        }
    });
}

function requestDataStreams(force = false) {
    if (!isMavlinkReady || !mavSender || !transport.isConnected) return;
    const now = Date.now();
    if (!force && now - lastDataStreamRequestTime < 5000) return;
    lastDataStreamRequestTime = now;

    // Send valid MAVLink v1 REQUEST_DATA_STREAM packets (MAV_DATA_STREAM_ALL & MAV_DATA_STREAM_EXTRA1)
    sendMavlinkV1RequestDataStream(0, 4);  // MAV_DATA_STREAM_ALL (0)
    sendMavlinkV1RequestDataStream(10, 4); // MAV_DATA_STREAM_EXTRA1 (10) for ATTITUDE

    // Also send MAV_CMD_SET_MESSAGE_INTERVAL for ATTITUDE (msg ID 30 @ 250ms / 4Hz)
    executeMavlinkCommand(511, [30, 250000, 0, 0, 0, 0, 0]);
}

// ==========================================
// MAVLINK V2 MANUAL PARSER
// The mavlink npm library (v1.0.1) only supports MAVLink v1.
// This function extracts fields from MAVLink v2 raw packets for
// all message types the bridge needs. Payload starts at byte 10.
//
// v2 header: [0xFD, len, incompat, compat, seq, sysid, compid,
//             msgid_lo, msgid_mid, msgid_hi, ...payload..., crc_lo, crc_hi]
// ==========================================
function parseMAVLinkV2(data) {
    if (data.length < 12) return; // minimum: 10 header + 2 CRC

    const payloadLen = data[1];
    const sysid      = data[5];
    const compid_v2  = data[6];
    const msgid      = data[7] | (data[8] << 8) | (data[9] << 16);
    const payload    = data.slice(10, 10 + payloadLen);

    switch (msgid) {
        case 0: // HEARTBEAT
            // Payload: custom_mode(u32), type(u8), autopilot(u8), base_mode(u8), system_status(u8), mavlink_version(u8)
            if (sysid !== 1) return;
            lastDroneHeartbeat = Date.now();
            requestDataStreams();
            if (payload.length >= 9) {
                const custom_mode = payload.readUInt32LE(0);
                const rawType     = payload[4];
                const rawAp       = payload[5];
                const base_mode   = payload[6];
                
                console.log(`[WIRE RAW SERVER V2] len=${payloadLen} sysid=${sysid} compid=${compid_v2} msgid=${msgid} header_hex=${data.slice(0, 10).toString('hex')}`);
                updateVehicleType(rawType, rawAp, compid_v2);

                const isArmed = (base_mode & 128) !== 0;
                telemetryState.state.is_armed = isArmed;
                const modeName = getModeNameFromCustomMode(custom_mode);
                telemetryState.state.mode = modeName;
                telemetryState.state.rawType = rawType;
                telemetryState.state.rawAutopilot = rawAp;
            }
            break;

        case 33: // GLOBAL_POSITION_INT
            // Payload: time_boot_ms(u32), lat(i32), lon(i32), alt(i32), relative_alt(i32), vx(i16), vy(i16), vz(i16), hdg(u16)
            if (payload.length >= 28) {
                telemetryState.nav.lat = payload.readInt32LE(4) / 10000000;
                telemetryState.nav.lng = payload.readInt32LE(8) / 10000000;
                telemetryState.nav.alt = payload.readInt32LE(16) / 1000; // relative_alt
                telemetryState.nav.hdg = payload.readUInt16LE(26) / 100;
            }
            break;

        case 1: // SYS_STATUS
            // Payload: onboard_control_sensors_present(u32), ...enabled(u32), ...health(u32),
            //          load(u16), voltage_battery(u16), current_battery(i16), battery_remaining(i8)
            if (payload.length >= 31) {
                const voltage_battery = payload.readUInt16LE(14);
                let pct = payload.readInt8(30); // battery_remaining at byte 30
                if ((pct <= 0 || pct > 100) && voltage_battery > 0) {
                    const v = voltage_battery;
                    if (v > 12600) pct = 100;
                    else if (v < 10500) pct = 0;
                    else pct = Math.round(((v - 10500) / (12600 - 10500)) * 100);
                }
                telemetryState.sys.bat_pct = pct;
                telemetryState.sys.bat_vol = voltage_battery / 1000;
            }
            break;

        case 24: // GPS_RAW_INT
            // Payload layout: time_usec(u64@0), lat(i32@8), lon(i32@12), alt(i32@16),
            //                 eph(u16@20), epv(u16@22), vel(u16@24), cog(u16@26),
            //                 fix_type(u8@28), satellites_visible(u8@29)
            // Note: MAVLink v2 zero-truncation can shorten payload if trailing fields are 0.
            // Explicit bounds checking is performed per field. Truncated/missing fields
            // preserve sentinels (sats: 255, hdop: null) rather than coercing to 0.
            if (payload.length >= 22) {
                const rawEph = payload.readUInt16LE(20);
                telemetryState.nav.hdop = (rawEph === 65535 || rawEph === 0) ? null : Number((rawEph / 100).toFixed(1));
            }
            if (payload.length >= 29) {
                telemetryState.nav.fix_type = payload[28];
            }
            if (payload.length >= 30) {
                telemetryState.nav.sats = payload[29];
            }
            break;

        case 30: // ATTITUDE
            // Payload layout: time_boot_ms(u32@0), roll(f32@4), pitch(f32@8), yaw(f32@12), ...
            if (payload.length >= 12) {
                telemetryState.nav.roll = Number((payload.readFloatLE(4) * 57.2957795).toFixed(1));
                telemetryState.nav.pitch = Number((payload.readFloatLE(8) * 57.2957795).toFixed(1));
                console.log(`[CHECKPOINT 1 RAW ATTITUDE v2] roll=${telemetryState.nav.roll} pitch=${telemetryState.nav.pitch}`);
            }
            break;

        case 74: // VFR_HUD
            // Payload layout: airspeed(f32@0), groundspeed(f32@4), alt(f32@8), climb(f32@12), heading(i16@16), throttle(u16@18)
            if (payload.length >= 8) {
                telemetryState.nav.spd = payload.readFloatLE(4); // groundspeed
            }
            if (payload.length >= 16) {
                telemetryState.nav.climb = Number(payload.readFloatLE(12).toFixed(1)); // climb rate (m/s)
            }
            break;

        case 253: // STATUSTEXT
            // Payload: severity(u8), text(char[50])
            if (payload.length >= 2) {
                const textBuf = payload.slice(1, Math.min(payload.length, 51));
                const text = textBuf.toString('ascii').replace(/\0/g, '').trim();
                if (text.length > 0) {
                    console.log(`[DRONE] 📢: ${text}`);
                    broadcastToWeb({ type: 'SYS_LOG', text, time: Date.now() });
                    if (text.includes('Flight plan received')) {
                        handleMissionAck(0);
                    }
                }
            }
            break;

        case 77: // COMMAND_ACK
            // Payload: command(u16), result(u8), progress(u8), result_param2(i32), target_system(u8), target_component(u8)
            if (payload.length >= 3) {
                const command = payload.readUInt16LE(0);
                const result  = payload[2];
                const ok = result === 0;
                const text = ok ? `✅ CMD ${command} OK` : `❌ CMD ${command} REJECTED (${result})`;
                console.log(`[ACK] ${text}`);
                ackEmitter.emit(`ack_${command}`, result);
                broadcastToWeb({ type: 'COMMAND_ACK', command, result, text, time: Date.now() });
            }
            break;

        case 40: // MISSION_REQUEST
            // Payload: seq(u16), target_system(u8), target_component(u8)
            if (payload.length >= 4 && missionState.active) {
                const seq = payload.readUInt16LE(0);
                console.log(`[MISSION] v2 MISSION_REQUEST: seq=${seq}`);
                handleMissionRequest(seq);
            }
            break;

        case 47: // MISSION_ACK
            // Payload: target_system(u8), target_component(u8), type(u8)
            if (payload.length >= 3 && missionState.active) {
                const ackType = payload[2];
                console.log(`[MISSION] v2 MISSION_ACK: type=${ackType}`);
                handleMissionAck(ackType);
            }
            break;

        case 51: // MISSION_REQUEST_INT
            // Payload: seq(u16), target_system(u8), target_component(u8)
            if (payload.length >= 2 && missionState.active) {
                const seq = payload.readUInt16LE(0);
                console.log(`[MISSION] v2 MISSION_REQUEST_INT: seq=${seq}`);
                handleMissionRequest(seq);
            }
            break;

        // Other message types are silently ignored
    }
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
    // Sprint 5: Update liveness timestamp (state transitions handled by transport layer)
    lastDroneHeartbeat = Date.now();
    // Defensive fix: v1 path was missing updateVehicleType(), so activeModeMap
    // stayed on COPTER_MODES forever if only v1 frames arrived. Currently latent
    // (FC sends v2 / 0xFD frames), but fixed for correctness.
    updateVehicleType(fields.type, fields.autopilot, message.component);
    const isArmed = (fields.base_mode & 128) !== 0;
    telemetryState.state.is_armed = isArmed;
    const modeName = getModeNameFromCustomMode(fields.custom_mode);
    telemetryState.state.mode = modeName;
    telemetryState.state.rawType = fields.type;
    telemetryState.state.rawAutopilot = fields.autopilot;
});

mavReceiver.on('GPS_RAW_INT', (message, fields) => {
    if (fields.satellites_visible !== undefined) {
        telemetryState.nav.sats = fields.satellites_visible;
    }
    if (fields.eph !== undefined) {
        const rawEph = fields.eph;
        telemetryState.nav.hdop = (rawEph === 65535 || rawEph === 0) ? null : Number((rawEph / 100).toFixed(1));
    }
    if (fields.fix_type !== undefined) {
        telemetryState.nav.fix_type = fields.fix_type;
    }
});

mavReceiver.on('ATTITUDE', (message, fields) => {
    if (fields.roll !== undefined) {
        telemetryState.nav.roll = Number((fields.roll * 57.2957795).toFixed(1));
    }
    if (fields.pitch !== undefined) {
        telemetryState.nav.pitch = Number((fields.pitch * 57.2957795).toFixed(1));
    }
    console.log(`[CHECKPOINT 1 RAW ATTITUDE v1] roll=${telemetryState.nav.roll} pitch=${telemetryState.nav.pitch}`);
});

mavReceiver.on('VFR_HUD', (message, fields) => {
    if (fields.groundspeed !== undefined) {
        telemetryState.nav.spd = fields.groundspeed || 0;
    }
    if (fields.climb !== undefined) {
        telemetryState.nav.climb = Number(fields.climb.toFixed(1));
    }
});

mavReceiver.on('STATUSTEXT', (message, fields) => {
    console.log(`[DRONE] 📢: ${fields.text}`);
    broadcastToWeb({ type: 'SYS_LOG', text: fields.text, time: Date.now() });
    if (fields.text && fields.text.includes('Flight plan received')) {
        handleMissionAck(0);
    }
});

mavReceiver.on('COMMAND_ACK', (message, fields) => {
    const ok = fields.result === 0;
    const text = ok ? `✅ CMD ${fields.command} OK` : `❌ CMD ${fields.command} REJECTED (${fields.result})`;
    console.log(`[ACK] ${text}`);
    // Sprint 2: Emit ACK event for closed-loop sequence listeners
    ackEmitter.emit(`ack_${fields.command}`, fields.result);
    // H-11: Broadcast structured COMMAND_ACK so frontend can clear pending state
    broadcastToWeb({ type: 'COMMAND_ACK', command: fields.command, result: fields.result, text, time: Date.now() });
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
            target_system: 1, target_component: detectedVehicleInfo.compid, seq: 1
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
        if (c.readyState === WebSocket.OPEN && !c._isInternalClient) {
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
    if (!isMavlinkReady || !isDroneConnected()) return false;
    console.log(`[CMD] COMMAND_LONG id=${commandId}`);
    mavSender.createMessage("COMMAND_LONG", {
        target_system: 1, target_component: detectedVehicleInfo.compid,
        command: commandId, confirmation: 0,
        param1: params[0] || 0, param2: params[1] || 0,
        param3: params[2] || 0, param4: params[3] || 0,
        param5: params[4] || 0, param6: params[5] || 0,
        param7: params[6] || 0
    }, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[${transportLabel}] CMD err:`, err.message);
            else console.log(`[${transportLabel}] CMD sent (${msg.buffer.length}B, target_comp=${detectedVehicleInfo.compid})`);
        });
    });
    return true;
}

// ==========================================
// SET_MODE (Task 2a: Dynamic mode dispatch)
// ==========================================
function setFlightMode(modeName) {
    if (!isMavlinkReady || !isDroneConnected()) return;

    let targetMode = modeName;
    // Smart VTOL Handling: If vehicle is VTOL and speed is low (< 5m/s), use QLOITER (mode 19) for hover hold
    if (detectedVehicleInfo.isVTOL && modeName === 'LOITER') {
        const speed = telemetryState.nav.spd || 0;
        if (speed < 5.0) {
            targetMode = 'QLOITER';
            console.log(`[MODE] VTOL low speed (${speed}m/s) detected — auto-mapping LOITER → QLOITER (19)`);
        }
    }

    const modeNum = getCustomModeNumber(targetMode);
    if (modeNum === undefined) { console.error(`[MODE] Unknown: ${targetMode} for vehicle type ${detectedVehicleInfo.typeLabel}`); return; }
    const baseMode = 1 | (telemetryState.state.is_armed ? 128 : 0);
    console.log(`[MODE] → ${targetMode} (${modeNum}) [Vehicle: ${detectedVehicleInfo.typeLabel}]`);
    mavSender.createMessage("SET_MODE", {
        target_system: 1, base_mode: baseMode, custom_mode: modeNum
    }, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[${transportLabel}] SET_MODE err:`, err.message);
            else {
                console.log(`[${transportLabel}] SET_MODE → ${targetMode} (${modeNum}) sent (${msg.buffer.length}B)`);
                broadcastToWeb({
                    type: 'SYS_LOG',
                    text: `📍 SET_MODE → ${targetMode} (mode ${modeNum}) sent to vehicle`,
                    time: Date.now()
                });
            }
        });
    });
}

// ==========================================
// MISSION_ITEM & MISSION_ITEM_INT SEND (Task 2b: Mission Upload Protocol)
// ==========================================
function sendMissionItem(seq) {
    const item = missionState.items[seq];
    console.log(`[MISSION] → seq=${seq} cmd=${item.command} (${item.x},${item.y}) alt=${item.z}`);
    
    // Send MISSION_ITEM (msg ID 39) via mavSender
    mavSender.createMessage("MISSION_ITEM", item, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[MISSION] err seq=${seq}:`, err.message);
            else console.log(`[MISSION] MISSION_ITEM seq=${seq} sent (${msg.buffer.length}B)`);
        });
    });
}

// ==========================================
// UPLOAD MISSION
// ==========================================
function uploadMission(waypoints) {
    if (!isMavlinkReady || !isDroneConnected()) return;

    const homeLat = (telemetryState.nav.lat && telemetryState.nav.lat !== 0) ? telemetryState.nav.lat : waypoints[0]?.lat || -35.363261;
    const homeLng = (telemetryState.nav.lng && telemetryState.nav.lng !== 0) ? telemetryState.nav.lng : waypoints[0]?.lng || 149.165230;

    const items = [];

    // seq 0: HOME / START
    items.push({
        target_system: 1, target_component: detectedVehicleInfo.compid,
        seq: 0, frame: 0, command: 16, current: 1, autocontinue: 1,
        param1: 0, param2: 0, param3: 0, param4: 0,
        x: homeLat, y: homeLng, z: 0
    });

    // seq 1..N: WAYPOINTS
    waypoints.forEach((wp, i) => {
        items.push({
            target_system: 1, target_component: detectedVehicleInfo.compid,
            seq: i + 1, frame: 3, command: 16, current: 0, autocontinue: 1,
            param1: 0, param2: 5, param3: 0, param4: 0,
            x: wp.lat, y: wp.lng, z: wp.alt || 15
        });
    });

    missionState.active = true;
    missionState.items = items;
    missionState.totalCount = items.length;

    console.log(`[MISSION] Uploading ${items.length} items to drone`);
    broadcastToWeb({ type: 'SYS_LOG', text: `📡 Uploading ${items.length} mission items...`, time: Date.now() });

    mavSender.createMessage("MISSION_COUNT", {
        target_system: 1, target_component: detectedVehicleInfo.compid, count: items.length
    }, (msg) => {
        writeMavlink(msg.buffer, (err) => {
            if (err) console.error(`[MISSION] err sending count:`, err.message);
            else console.log(`[MISSION] MISSION_COUNT(${items.length}) sent`);
        });
    });

    if (missionState.timeoutId) clearTimeout(missionState.timeoutId);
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
// CLOSED-LOOP TAKEOFF STATE MACHINE (Sprint 2)
// Uses EventEmitter-based COMMAND_ACK listeners + telemetry polling.
// Each step is verified before proceeding. Failures abort the sequence.
// ==========================================

/**
 * waitForCondition — Returns a Promise that resolves when:
 *   1. The predicate() returns true (polled every 100ms), OR
 *   2. A specific COMMAND_ACK event fires with result === 0
 * Rejects on timeout or if ACK reports failure (result !== 0).
 */
function waitForCondition({ predicate, ackCommand, timeoutMs, stepLabel }) {
    return new Promise((resolve, reject) => {
        let resolved = false;
        let pollInterval = null;
        let timeoutId = null;
        let ackListener = null;

        const cleanup = () => {
            resolved = true;
            if (pollInterval) clearInterval(pollInterval);
            if (timeoutId) clearTimeout(timeoutId);
            if (ackListener && ackCommand !== undefined) {
                ackEmitter.removeListener(`ack_${ackCommand}`, ackListener);
            }
        };

        // Path 1: Poll telemetry state
        if (predicate) {
            if (predicate()) { cleanup(); resolve(); return; }
            pollInterval = setInterval(() => {
                if (resolved) return;
                if (predicate()) { cleanup(); resolve(); }
            }, 100);
        }

        // Path 2: Listen for COMMAND_ACK
        if (ackCommand !== undefined) {
            ackListener = (result) => {
                if (resolved) return;
                if (result === 0) {
                    cleanup();
                    resolve();
                } else {
                    cleanup();
                    reject(new Error(`${stepLabel}: command rejected (result=${result})`));
                }
            };
            ackEmitter.once(`ack_${ackCommand}`, ackListener);
        }

        // Path 3: Timeout
        timeoutId = setTimeout(() => {
            if (resolved) return;
            cleanup();
            reject(new Error(`${stepLabel}: timeout (${timeoutMs}ms)`));
        }, timeoutMs);
    });
}

async function executeFullTakeoff(alt) {
    if (takeoffInProgress) {
        console.warn('[TAKEOFF] Sequence already in progress — ignoring');
        broadcastToWeb({ type: 'TAKEOFF_RESULT', success: false, message: 'Takeoff rejected: sequence already in progress', time: Date.now() });
        broadcastToWeb({ type: 'SYS_LOG', text: '⚠️ Takeoff rejected: sequence already in progress', time: Date.now() });
        return;
    }

    if (!isMavlinkReady || !isDroneConnected()) {
        broadcastToWeb({ type: 'TAKEOFF_RESULT', success: false, message: 'Takeoff rejected: no drone connection', time: Date.now() });
        broadcastToWeb({ type: 'SYS_LOG', text: '❌ Takeoff rejected: no drone connection', time: Date.now() });
        return;
    }

    takeoffInProgress = true;
    console.log(`[TAKEOFF] Closed-loop sequence → ${alt}m`);
    broadcastToWeb({ type: 'SYS_LOG', text: `🚀 Takeoff sequence initiated → ${alt}m`, time: Date.now() });

    try {
        // ── Step 1: Switch to GUIDED mode ──────────────
        broadcastToWeb({ type: 'SYS_LOG', text: '📡 Step 1/3: Switching to GUIDED mode...', time: Date.now() });
        setFlightMode("GUIDED");

        await waitForCondition({
            predicate: () => telemetryState.state.mode === 'GUIDED',
            ackCommand: undefined, // SET_MODE msg doesn't generate COMMAND_ACK — rely on HEARTBEAT
            timeoutMs: 4000,
            stepLabel: 'GUIDED mode switch',
        });
        console.log('[TAKEOFF] ✓ Step 1 complete: GUIDED mode confirmed');
        broadcastToWeb({ type: 'SYS_LOG', text: '✅ Step 1/3: GUIDED mode confirmed', time: Date.now() });

        // ── Step 2: ARM motors ─────────────────────────
        broadcastToWeb({ type: 'SYS_LOG', text: '📡 Step 2/3: Arming motors...', time: Date.now() });
        executeMavlinkCommand(400, [1, 0, 0, 0, 0, 0, 0]); // MAV_CMD_COMPONENT_ARM_DISARM

        await waitForCondition({
            predicate: () => telemetryState.state.is_armed === true,
            ackCommand: 400,
            timeoutMs: 4000,
            stepLabel: 'ARM motors',
        });
        console.log('[TAKEOFF] ✓ Step 2 complete: Motors armed');
        broadcastToWeb({ type: 'SYS_LOG', text: '✅ Step 2/3: Motors armed', time: Date.now() });

        // ── Step 3: Send NAV_TAKEOFF ───────────────────
        broadcastToWeb({ type: 'SYS_LOG', text: `📡 Step 3/3: Sending TAKEOFF to ${alt}m...`, time: Date.now() });
        executeMavlinkCommand(22, [0, 0, 0, 0, 0, 0, alt]); // MAV_CMD_NAV_TAKEOFF

        await waitForCondition({
            predicate: null, // No telemetry poll — rely on ACK only
            ackCommand: 22,
            timeoutMs: 4000,
            stepLabel: 'NAV_TAKEOFF',
        });
        console.log('[TAKEOFF] ✓ Step 3 complete: Takeoff command accepted');
        broadcastToWeb({ type: 'SYS_LOG', text: `✅ Step 3/3: Takeoff to ${alt}m accepted`, time: Date.now() });

        // ── Sequence complete ──────────────────────────
        broadcastToWeb({ type: 'TAKEOFF_RESULT', success: true, message: `Takeoff sequence complete — climbing to ${alt}m`, time: Date.now() });
        broadcastToWeb({ type: 'SYS_LOG', text: `🎉 Takeoff sequence complete — climbing to ${alt}m`, time: Date.now() });

    } catch (err) {
        console.error(`[TAKEOFF] ✗ Aborted: ${err.message}`);
        broadcastToWeb({ type: 'TAKEOFF_RESULT', success: false, message: `Takeoff aborted: ${err.message}`, time: Date.now() });
        broadcastToWeb({ type: 'SYS_LOG', text: `❌ Takeoff aborted: ${err.message}`, time: Date.now() });
    } finally {
        takeoffInProgress = false;
    }
}

// ==========================================
// HTTP SERVER + JWT LOGIN (Sprint 4)
// Serves /api/login for PIN-based JWT issuance.
// Same port handles both HTTP REST and WebSocket upgrades.
// ==========================================
let wss;
let httpServer;

function handleHttpRequest(req, res) {
  // CORS headers — allow React dev server (any origin) to call /api/login
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // POST /api/login
  if (req.method === 'POST' && req.url === '/api/login') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const { pin } = JSON.parse(body);
        if (pin !== LOGIN_PIN) {
          console.warn(`[AUTH] Login attempt REJECTED from ${req.socket.remoteAddress}`);
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid credentials' }));
          return;
        }
        // Issue JWT
        const token = jwt.sign(
          { role: 'operator', iat: Math.floor(Date.now() / 1000) },
          JWT_SECRET,
          { expiresIn: JWT_EXPIRY }
        );
        console.log(`[AUTH] Login SUCCESS from ${req.socket.remoteAddress}`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ token }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Bad request' }));
      }
    });
    return;
  }

  // Everything else
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
}

function startWebSocketServer(port, retried = false) {
  httpServer = http.createServer(handleHttpRequest);

  const server = new WebSocket.Server({
    server: httpServer,
    verifyClient: (info, cb) => {
      const url = new URL(info.req.url, `http://${info.req.headers.host}`);
      const token = url.searchParams.get('token');
      const isInternalPath = url.pathname === '/internal';

      // ── /internal path: shared-secret token auth (for Python YOLO client on Pi) ──
      if (isInternalPath) {
        if (!INTERNAL_WS_TOKEN) {
          console.warn(`[WS] /internal REJECTED from ${info.req.socket.remoteAddress} — INTERNAL_WS_TOKEN not configured on server`);
          cb(false, 403, 'Internal token not configured');
          return;
        }
        if (token === INTERNAL_WS_TOKEN) {
          // Tag the request so setupWebSocketHandlers can identify internal clients
          info.req._isInternalClient = true;
          cb(true);
        } else {
          console.warn(`[WS] /internal REJECTED from ${info.req.socket.remoteAddress} — invalid internal token`);
          cb(false, 401, 'Invalid internal token');
        }
        return;
      }

      // ── Default path: JWT auth (for frontend browser clients) ──
      if (!token) {
        console.warn(`[WS] AUTH REJECTED from ${info.req.socket.remoteAddress} — no token provided`);
        cb(false, 401, 'Unauthorized');
        return;
      }
      try {
        jwt.verify(token, JWT_SECRET);
        cb(true);
      } catch (err) {
        console.warn(`[WS] AUTH REJECTED from ${info.req.socket.remoteAddress} — ${err.message}`);
        cb(false, 401, 'Unauthorized');
      }
    }
  });

  httpServer.on('error', (err) => {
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

  httpServer.listen(port, () => {
    console.log(`[HTTP] Server listening on port ${port} (REST + WebSocket)`);
    wss = server;
    setupWebSocketHandlers(server);
  });
}

startWebSocketServer(WS_PORT);

function setupWebSocketHandlers(server) {
  server.on('connection', (ws, req) => {
    // Tag internal clients (Python YOLO inference script on the Pi)
    if (req._isInternalClient) {
      ws._isInternalClient = true;
      console.log(`[WS] Internal client connected from ${req.socket.remoteAddress} (shared-secret authenticated)`);
    } else {
      // Sprint 4: JWT is now verified by verifyClient during HTTP upgrade.
      console.log(`[WS] Frontend connected from ${req.socket.remoteAddress} (JWT authenticated)`);
    }

    ws.on('message', (raw) => {
        try {
            const d = JSON.parse(raw);
            // ── YOLO Integration: Relay victim_detections from internal client to all frontend clients ──
            if (d.type === 'victim_detections' && ws._isInternalClient) {
                const relayJson = JSON.stringify(d);
                wss.clients.forEach((c) => {
                    if (c !== ws && c.readyState === WebSocket.OPEN && !c._isInternalClient) {
                        if (c.bufferedAmount > WS_BUFFER_HIGH_WATER) return;
                        c.send(relayJson);
                    }
                });
                return; // Don't fall through to the command switch below
            }
            if (ws._isInternalClient) return; // Internal clients may only send detections, never flight commands

            console.log(`[WS] ←`, d);
            switch (d.action) {
                case 'PING':
                    ws.send(JSON.stringify({ type: 'PONG', client_ts: d.client_ts, time: Date.now() }));
                    break;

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
                        // Sprint 2: Closed-loop async state machine (errors handled internally)
                        executeFullTakeoff(alt).catch((err) => {
                            console.error('[TAKEOFF] Unhandled error:', err.message);
                        });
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

                // TASK 3: LOGISTICS PAYLOAD — Servo Hatch Actuation
                case 'LOGISTICS_DROP': {
                    const servoNum = d.servo || 9;
                    const pwmValue = d.pwm || 1900;
                    console.log(`[LOGISTICS ACTUATION] Opening cargo hatch via MAV_CMD_DO_SET_SERVO (servo=${servoNum}, pwm=${pwmValue})`);
                    executeMavlinkCommand(183, [servoNum, pwmValue, 0, 0, 0, 0, 0]); // MAV_CMD_DO_SET_SERVO
                    broadcastToWeb({ type: 'SYS_LOG', text: `📦 LOGISTICS: Cargo hatch drop triggered (Servo ${servoNum} → ${pwmValue}us)`, time: Date.now() });
                    broadcastToWeb({ type: 'LOGISTICS_STATUS', hatchOpen: true, lastDropTime: Date.now(), time: Date.now() });
                    break;
                }

                // TASK 3: SAR PAYLOAD — Spotlight Actuation
                case 'SAR_SPOTLIGHT': {
                    const enable = Boolean(d.enable);
                    const servoNum = d.servo || 10;
                    const pwmValue = enable ? 2000 : 1000;
                    console.log(`[SAR ACTUATION] Spotlight ${enable ? 'ON' : 'OFF'} (servo=${servoNum}, pwm=${pwmValue})`);
                    executeMavlinkCommand(183, [servoNum, pwmValue, 0, 0, 0, 0, 0]);
                    broadcastToWeb({ type: 'SYS_LOG', text: `🔦 SAR: High-power spotlight ${enable ? 'ACTIVATED' : 'DEACTIVATED'}`, time: Date.now() });
                    broadcastToWeb({ type: 'SAR_SPOTLIGHT_STATUS', enabled: enable, time: Date.now() });
                    break;
                }

                // TASK 3: COMM RELAY — Dynamic Coverage Calibration Factor
                case 'UPDATE_COVERAGE_K': {
                    const newK = Number(d.k);
                    if (!isNaN(newK) && newK > 0 && newK <= 50) {
                        console.log(`[COMM RELAY] Coverage radius factor updated: k=${newK} m/m`);
                        broadcastToWeb({ type: 'SYS_LOG', text: `📡 COMM RELAY: Signal coverage factor calibrated to ${newK} m/m`, time: Date.now() });
                        broadcastToWeb({ type: 'COVERAGE_K_UPDATED', k: newK, time: Date.now() });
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
// Telemetry source label for frontend SOURCE badge
const telemetrySourceLabel = MAVLINK_TRANSPORT === 'serial' ? 'SERIAL/FC' : 'UDP/SITL';

telemetryIntervalId = setInterval(() => {
    telemetryState.timestamp = Date.now();
    telemetryState.telemetrySource = telemetrySourceLabel;
    console.log(`[CHECKPOINT 2 OUTGOING WS TELEMETRY FRAME] roll=${telemetryState.nav.roll} pitch=${telemetryState.nav.pitch} hdg=${telemetryState.nav.hdg} climb=${telemetryState.nav.climb}`);
    broadcastToWeb(telemetryState);
}, TRANSMISSION_RATE);

// ==========================================
// GRACEFUL TEARDOWN (Sprint 3)
// Ensures clean resource release on SIGINT/SIGTERM.
// Order: stop accepting → drain clients → close UDP → exit
// ==========================================
let isShuttingDown = false;

function shutdown(signal) {
    if (isShuttingDown) return; // Prevent double-fire
    isShuttingDown = true;

    console.log(`\n[SYSTEM] ${signal} received — initiating graceful teardown...`);

    // ── Phase 1: Clear all intervals & timers ──────────
    if (heartbeatIntervalId) clearInterval(heartbeatIntervalId);
    if (livenessIntervalId) clearInterval(livenessIntervalId);
    if (telemetryIntervalId) clearInterval(telemetryIntervalId);

    if (missionState.timeoutId) {
        clearTimeout(missionState.timeoutId);
        missionState.timeoutId = null;
    }

    // Remove all ACK listeners to prevent dangling handlers
    ackEmitter.removeAllListeners();

    console.log('[SYSTEM] Phase 1: Intervals & timers cleared.');

    // ── Phase 2: Stop accepting new WebSocket connections ──
    if (wss) {
        // Stop the underlying HTTP server from accepting new upgrades
        wss.options.noServer = true;

        // Notify all connected clients, then gracefully close each socket
        const teardownMsg = JSON.stringify({
            type: 'SYS_LOG',
            text: '⚠️ GCS Bridge shutting down — connection will close',
            time: Date.now(),
        });

        let clientCount = 0;
        wss.clients.forEach((c) => {
            if (c.readyState === WebSocket.OPEN) {
                clientCount++;
                try {
                    c.send(teardownMsg);
                    c.close(1001, 'Server shutting down');
                } catch { /* client may already be gone */ }
            }
        });

        console.log(`[SYSTEM] Phase 2: Sent close frame to ${clientCount} client(s). No longer accepting connections.`);

        // Close the WebSocket server and underlying HTTP server
        wss.close(() => {
            console.log('[SYSTEM] WebSocket server closed.');
        });
        if (httpServer) {
            httpServer.close(() => {
                console.log('[SYSTEM] HTTP server closed.');
            });
        }
    } else {
        console.log('[SYSTEM] Phase 2: No active WebSocket server.');
    }

    // ── Phase 3: Close transport ──────────────────────
    transport.close().then(() => {
        console.log('[SYSTEM] Phase 3: Transport closed.');
    }).catch(() => { /* already closed */ });

    // ── Phase 4: Final exit ────────────────────────────
    // Allow a short delay for close frames to flush
    setTimeout(() => {
        console.log('[SYSTEM] Teardown complete. Exiting.');
        process.exit(0);
    }, 500);

    // Safety net: force exit if something blocks teardown
    setTimeout(() => {
        console.error('[SYSTEM] Teardown timeout exceeded — forcing exit.');
        process.exit(1);
    }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// ==========================================
// INIT
// ==========================================
console.log(`[GCS BRIDGE] Starting...`);
console.log(`→ Transport: ${MAVLINK_TRANSPORT.toUpperCase()}`);
if (MAVLINK_TRANSPORT === 'serial') {
    console.log(`→ Serial: ${SERIAL_PORT} @ ${SERIAL_BAUD} baud`);
} else if (DISCOVERY_MODE === 'static') {
    console.log(`→ Mode: STATIC | Target: ${SITL_HOST}:${SITL_UDP_PORT}`);
} else {
    console.log(`→ Mode: ${DISCOVERY_MODE.toUpperCase()} | UDP: 0.0.0.0:${SITL_UDP_PORT} | Broadcast: ${DISCOVERY_BROADCAST_ADDR}`);
}
console.log(`→ WS: ws://0.0.0.0:${WS_PORT} | Auth: JWT (PIN login, ${JWT_EXPIRY} expiry)`);
console.log(`→ Stale timeout: ${STALE_TIMEOUT_MS}ms | State: ${connectionState}`);