import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Polyline, CircleMarker, Popup, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import {
  Navigation2,
  Layers,
  Shield,
  ShieldAlert,
  MapPin,
  CheckCircle2,
  Target,
  Play,
  RotateCcw,
  ChevronUp,
  Lock,
} from "lucide-react";

/* ── Extracted Components ─────────────────────────── */
import LinkLostOverlay from "./components/LinkLostOverlay";
import TakeoffModal from "./components/TakeoffModal";
import AlertBanner from "./components/AlertBanner";
import ToastNotification from "./components/ToastNotification";
import TopBar from "./components/TopBar";
import LeftPanel from "./components/LeftPanel";
import RightPanel from "./components/RightPanel";
import MissionPlanningPanel from "./components/MissionPlanningPanel";
import SarOverlay from "./components/SarOverlay";
import LogisticsOverlay from "./components/LogisticsOverlay";
import CommRelayOverlay from "./components/CommRelayOverlay";
import BottomBar from "./components/BottomBar";

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  CONSTANTS
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

const RECONNECT_DELAY = 2000;
const PENDING_TIMEOUT = 2000;   // 2s before showing fail-safe during connect
const TRAIL_MAX = 500;          // ~50 seconds of breadcrumb trail at 10Hz

// Battery voltage linear derivation: 0% = 14.0V, 100% = 16.8V
const BAT_V_MIN = 14.0;
const BAT_V_MAX = 16.8;
const deriveBatVoltage = (pct) =>
  BAT_V_MIN + (pct / 100) * (BAT_V_MAX - BAT_V_MIN);

// Flight Mode classification helper for ArduCopter modes
// SAFETY RULE: Manual-assist modes MUST have isReadOnly: true (no GCS active switch button)
const MODE_CATEGORIES = {
  // ArduPlane & ArduCopter MANUAL / ASSIST (READ-ONLY IN WEB GCS — requires physical RC stick control)
  MANUAL:     { category: 'MANUAL', label: 'Manual',       icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Direct manual control of control surfaces & throttle. No stabilization applied. Requires physical RC stick input.' },
  STABILIZE:  { category: 'MANUAL', label: 'Stabilize',    icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Manual flight with self-leveling. Requires physical RC transmitter stick input.' },
  TRAINING:   { category: 'MANUAL', label: 'Training',     icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Manual flight with bank/pitch angle roll limit protection.' },
  ALT_HOLD:   { category: 'MANUAL', label: 'Alt Hold',     icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Manual roll/pitch with automatic altitude hold. Requires physical RC stick input.' },
  ACRO:       { category: 'MANUAL', label: 'Acrobatic',    icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Manual rate control for acrobatic maneuvers. Requires physical RC stick input.' },
  FBWA:       { category: 'MANUAL', label: 'FBW A',        icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Fly-By-Wire A: Self-leveling assisted manual mode with pitch/roll limits.' },
  FBWB:       { category: 'MANUAL', label: 'FBW B',        icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Fly-By-Wire B: Assisted flight mode with automatic altitude & airspeed hold.' },
  SPORT:      { category: 'MANUAL', label: 'Sport',        icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Manual flight with rate control & self-leveling. Requires physical RC stick input.' },
  DRIFT:      { category: 'MANUAL', label: 'Drift',        icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Coordinated turn control via single stick. Requires physical RC stick input.' },
  FLIP:       { category: 'MANUAL', label: 'Flip',         icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Automated flip maneuver triggered manually. Requires physical RC stick input.' },
  AUTOTUNE:   { category: 'MANUAL', label: 'Auto Tune',    icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Automatic PID tuning while pilot flies maneuvers manually.' },
  QSTABILIZE: { category: 'MANUAL', label: 'QStabilize',   icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'VTOL Quad motor self-leveling manual control.' },
  QHOVER:     { category: 'MANUAL', label: 'QHover',       icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'VTOL Quad motor altitude-hold mode.' },
  QAUTOTUNE:  { category: 'MANUAL', label: 'QAutoTune',    icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'VTOL Quad motor automated PID tuning mode.' },
  QACRO:      { category: 'MANUAL', label: 'QAcro',        icon: Shield, isReadOnly: true, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'VTOL Quad motor rate control acrobatic mode.' },

  // POSITION HOLD / SEMI-AUTO (GCS Active Switchable)
  LOITER:     { category: 'POSHOLD', label: 'Loiter',      icon: MapPin, isReadOnly: false, color: 'text-cyan-700 bg-cyan-50 border-cyan-200 dark:text-cyan-400 dark:bg-cyan-950/40 dark:border-cyan-800/60', desc: 'Holds 3D position, altitude, and heading automatically via GPS.' },
  POSHOLD:    { category: 'POSHOLD', label: 'Pos Hold',    icon: MapPin, isReadOnly: false, color: 'text-cyan-700 bg-cyan-50 border-cyan-200 dark:text-cyan-400 dark:bg-cyan-950/40 dark:border-cyan-800/60', desc: 'Holds position with manual override capabilities.' },
  CRUISE:     { category: 'POSHOLD', label: 'Cruise',      icon: MapPin, isReadOnly: false, color: 'text-cyan-700 bg-cyan-50 border-cyan-200 dark:text-cyan-400 dark:bg-cyan-950/40 dark:border-cyan-800/60', desc: 'Holds current heading and altitude automatically via GPS.' },
  QLOITER:    { category: 'POSHOLD', label: 'QLoiter',     icon: MapPin, isReadOnly: false, color: 'text-cyan-700 bg-cyan-50 border-cyan-200 dark:text-cyan-400 dark:bg-cyan-950/40 dark:border-cyan-800/60', desc: 'VTOL Quad motor position and altitude hold via GPS.' },

  // AUTONOMOUS (GCS Active Switchable)
  GUIDED:     { category: 'AUTO',    label: 'Guided',       icon: Target,     isReadOnly: false, color: 'text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/40 dark:border-emerald-800/60', desc: 'Autonomous navigation to targets sent by Ground Control Station.' },
  AUTO:       { category: 'AUTO',    label: 'Auto Mission', icon: Play,       isReadOnly: false, color: 'text-indigo-800 bg-indigo-50 border-indigo-200 dark:text-indigo-400 dark:bg-indigo-950/40 dark:border-indigo-800/60', desc: 'Executes pre-programmed mission waypoint sequence.' },
  RTL:        { category: 'AUTO',    label: 'Return Launch',icon: RotateCcw,  isReadOnly: false, color: 'text-rose-800 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-950/40 dark:border-rose-800/60', desc: 'Returns autonomously to home launch location.' },
  LAND:       { category: 'AUTO',    label: 'Land Now',     icon: ChevronUp,  isReadOnly: false, color: 'text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'Descends and lands straight down at current location.' },
  TAKEOFF:    { category: 'AUTO',    label: 'Takeoff',      icon: ChevronUp,  isReadOnly: false, color: 'text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/40 dark:border-emerald-800/60', desc: 'Autonomous catapult/hand-launch or runway takeoff sequence.' },
  SMART_RTL:  { category: 'AUTO',    label: 'Smart RTL',    icon: RotateCcw,  isReadOnly: false, color: 'text-rose-800 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-950/40 dark:border-rose-800/60', desc: 'Retraces exact flight path back to launch location.' },
  BRAKE:      { category: 'AUTO',    label: 'Brake',        icon: ShieldAlert,isReadOnly: false, color: 'text-red-800 bg-red-50 border-red-200 dark:text-red-400 dark:bg-red-950/40 dark:border-red-800/60', desc: 'Stops vehicle movement immediately and holds position.' },
  QLAND:      { category: 'AUTO',    label: 'QLand',        icon: ChevronUp,  isReadOnly: false, color: 'text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/60', desc: 'VTOL Quad motor vertical descent and landing.' },
  QRTL:       { category: 'AUTO',    label: 'QRTL',         icon: RotateCcw,  isReadOnly: false, color: 'text-rose-800 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-950/40 dark:border-rose-800/60', desc: 'Return to launch location and land vertically as VTOL.' },
};

function getModeInfo(modeStr) {
  if (!modeStr || modeStr === "---") {
    return {
      category: 'UNKNOWN',
      label: '---',
      icon: Layers,
      isReadOnly: true,
      color: 'text-slate-400 bg-slate-800/40 border-slate-700/60',
      desc: 'No active flight mode reported from vehicle telemetry'
    };
  }
  const upper = String(modeStr).toUpperCase();
  if (MODE_CATEGORIES[upper]) {
    return MODE_CATEGORIES[upper];
  }
  return {
    category: 'OTHER',
    label: upper,
    icon: Layers,
    isReadOnly: true,
    color: 'text-purple-400 bg-purple-950/40 border-purple-800/60',
    desc: `Custom or hardware-specific mode: ${upper}`
  };
}

const INITIAL_DATA = {
  timestamp: 0,
  nav: {
    lat: 0, lng: 0, alt: 0, hdg: 0, spd: 0,
    climb: 0, pitch: 0, roll: 0,
    sats: 255,      // MAVLink spec sentinel: 255 = unknown / no fix
    hdop: null,     // null = unknown / no fix
    fix_type: 0     // 0 = No GPS, 1 = No Fix
  },
  sys: { bat_pct: 0, bat_vol: 0, link: 0 },
  state: { mode: "---", is_armed: false, alert: null },
};

const DEFAULT_WP_ALT = 15;

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  HELPERS
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function distanceBetween(a, b) {
  // Haversine approx in meters
  const R = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const la = (a[0] * Math.PI) / 180;
  const lb = (b[0] * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la) * Math.cos(lb) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Drone SVG Marker Icon (heading-aware)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function createDroneIcon(heading, isDark) {
  const color = isDark ? "#22d3ee" : "#2563eb";
  const circleStroke1 = isDark ? "rgba(34,211,238,0.12)" : "rgba(37,99,235,0.1)";
  const circleStroke2 = isDark ? "rgba(34,211,238,0.2)" : "rgba(37,99,235,0.18)";
  const polyFill = isDark ? "rgba(34,211,238,0.9)" : "rgba(37,99,235,0.95)";
  const filter = isDark ? 'filter="url(#dg)"' : '';
  const defs = isDark ? `
    <defs>
      <filter id="dg"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>` : '';

  const svg = `
    <svg width="52" height="52" viewBox="0 0 52 52" xmlns="http://www.w3.org/2000/svg" class="drone-marker-svg" style="transform:rotate(${heading}deg); transform-origin: center;">
      ${defs}
      <circle cx="26" cy="26" r="20" fill="none" stroke="${circleStroke1}" stroke-width="1" stroke-dasharray="3 3"/>
      <circle cx="26" cy="26" r="11" fill="none" stroke="${circleStroke2}" stroke-width="1"/>
      <polygon points="26,5 33,33 26,28 19,33" fill="${polyFill}" stroke="${color}" stroke-width="0.5" ${filter}/>
      <circle cx="26" cy="26" r="3" fill="${color}"/>
    </svg>`;
  return L.divIcon({
    html: svg,
    className: "drone-marker-icon",
    iconSize: [52, 52],
    iconAnchor: [26, 26],
  });
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Waypoint Number Marker Icon
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function createWaypointIcon(num) {
  const svg = `
    <svg width="32" height="32" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
      <circle cx="16" cy="16" r="12" fill="none" stroke="#d97706" stroke-width="2" opacity="0.8"/>
      <circle cx="16" cy="16" r="6" fill="none" stroke="#d97706" stroke-width="1.5" opacity="0.5"/>
      <circle cx="16" cy="16" r="2.5" fill="#d97706"/>
      <line x1="16" y1="2" x2="16" y2="8" stroke="#d97706" stroke-width="1" opacity="0.5"/>
      <line x1="16" y1="24" x2="16" y2="30" stroke="#d97706" stroke-width="1" opacity="0.5"/>
      <line x1="2" y1="16" x2="8" y2="16" stroke="#d97706" stroke-width="1" opacity="0.5"/>
      <line x1="24" y1="16" x2="30" y2="16" stroke="#d97706" stroke-width="1" opacity="0.5"/>
    </svg>`;
  return L.divIcon({
    html: svg,
    className: "waypoint-marker-icon",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Map sub-component: smooth pan to drone
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function MapFollower({ lat, lng, followDrone }) {
  const map = useMap();
  useEffect(() => {
    if (followDrone && lat && lng) {
      map.setView([lat, lng], map.getZoom(), { animate: true, duration: 0.3 });
    }
  }, [lat, lng, map, followDrone]);
  return null;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Map sub-component: click handler for mission planning
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function MapClickHandler({ planningMode, onMapClick }) {
  useMapEvents({
    click: (e) => {
      if (planningMode) {
        onMapClick(e.latlng);
      }
    },
  });
  return null;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  MAIN DASHBOARD COMPONENT
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export default function Dashboard({ token, onLogout }) {
  const [data, setData] = useState(INITIAL_DATA);
  const [connected, setConnected] = useState(false);
  const [showLinkLost, setShowLinkLost] = useState(false);
  const [trail, setTrail] = useState([]);
  const [isDark, setIsDark] = useState(false);
  const [systemLogs, setSystemLogs] = useState([]);
  const [showTakeoffModal, setShowTakeoffModal] = useState(false);
  const [commandPending, setCommandPending] = useState(null); // track which command is pending
  const [followDrone, setFollowDrone] = useState(true);

  // Mission planning state
  const [planningMode, setPlanningMode] = useState(false);
  const [missionWaypoints, setMissionWaypoints] = useState([]); // [{lat, lng, alt}]
  const [missionUploading, setMissionUploading] = useState(false);

  // Sprint 2: ARM/DISARM pending state (derives from telemetry)
  const [armPending, setArmPending] = useState(null); // null | 'ARM' | 'DISARM'
  const [toasts, setToasts] = useState([]); // [{id, type, message, time}]
  const [rtt, setRtt] = useState(null); // Unicast PING/PONG RTT latency in ms
  const [droppedFrames, setDroppedFrames] = useState(0); // Telemetry frame drop counter
  const [victimDetections, setVictimDetections] = useState([]); // Realtime CV victim detections
  const [telemetrySource, setTelemetrySource] = useState(null); // 'SERIAL/FC' | 'UDP/SITL' — from server.js
  const lastSeqRef = useRef(null); // Sequence tracking for frame continuity

  // Multi-tab Log Console & Mode Tracking State
  const [activeLogTab, setActiveLogTab] = useState('ALL'); // 'ALL' | 'MODES' | 'COMMANDS' | 'SYS'
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [consoleExpanded, setConsoleExpanded] = useState(false); // Collapsed by default
  const prevModeRef = useRef(null);

  // Swappable Payload Pod GCS State (sistem-uav-modular.md)
  const [activePayloadTab, setActivePayloadTab] = useState('CONTROL'); // 'CONTROL' | 'SAR' | 'LOGISTICS' | 'COMM_RELAY'
  const [cargoWeightKg, setCargoWeightKg] = useState(1.25); // Operator-configurable payload weight (kg)
  const [spotlightOn, setSpotlightOn] = useState(false);
  const [cargoHatchArmed, setCargoHatchArmed] = useState(false);
  const [coverageFactorK, setCoverageFactorK] = useState(12.0);

  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);
  const pendingTimer = useRef(null);
  const connectRef = useRef(null);
  const logEndRef = useRef(null);
  const pendingFallbackTimer = useRef(null); // H-11: Fallback timer for commandPending
  const armPendingTimer = useRef(null); // Sprint 2: ARM/DISARM pending timeout
  const mountedRef = useRef(false); // Guard against StrictMode double-mount reconnect loop

  /* ── Send Command helper ─────────────────────────── */

  const sendCommand = useCallback((payload) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      console.log(`-> [WEB] Command sent:`, payload);
      // Sprint 2: ARM/DISARM use dedicated armPending — skip generic commandPending for them
      if (payload.action !== 'ARM' && payload.action !== 'DISARM') {
        setCommandPending(payload.action);
        // H-11: Fallback timeout — normally cleared by COMMAND_ACK handler
        if (pendingFallbackTimer.current) clearTimeout(pendingFallbackTimer.current);
        pendingFallbackTimer.current = setTimeout(() => setCommandPending(null), 8000);
      }
    }
  }, []);

  /* ── WebSocket lifecycle ─────────────────────────── */

  const connect = useCallback(() => {
    if (!mountedRef.current) return; // Don't connect if unmounted (StrictMode cleanup)
    if (wsRef.current?.readyState === WebSocket.OPEN || wsRef.current?.readyState === WebSocket.CONNECTING) return;

    // Start a 2-second pending timer — if ws doesn't open in time, show overlay
    pendingTimer.current = setTimeout(() => {
      setShowLinkLost(true);
    }, PENDING_TIMEOUT);

    try {
      // Sprint 4: Dynamic WS URL using hostname (works on any LAN device) + JWT token
      const wsUrl = `ws://${window.location.hostname}:8080?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      let wasOpened = false; // H-05: Track if WS ever reached OPEN state

      ws.onopen = () => {
        wasOpened = true;
        setConnected(true);
        setShowLinkLost(false);
        // P-02: Reset orphaned mission upload state on reconnect
        setMissionUploading(false);
        if (pendingTimer.current) {
          clearTimeout(pendingTimer.current);
          pendingTimer.current = null;
        }
        if (reconnectTimer.current) {
          clearTimeout(reconnectTimer.current);
          reconnectTimer.current = null;
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          if (parsed && parsed.type === "SYS_LOG") {
            setSystemLogs((prev) => {
              const item = {
                type: 'SYS_LOG',
                category: parsed.category || 'SYS',
                text: parsed.text || "",
                time: parsed.time || Date.now()
              };
              const next = [...prev, item];
              return next.length > 100 ? next.slice(-100) : next;
            });
          } else if (parsed && parsed.type === "COMMAND_ACK") {
            // H-11: Clear commandPending on actual ACK from server
            setCommandPending(null);
            if (pendingFallbackTimer.current) {
              clearTimeout(pendingFallbackTimer.current);
              pendingFallbackTimer.current = null;
            }
            // Add to multi-operator audit log
            setSystemLogs((prev) => {
              const item = {
                type: 'COMMAND_ACK',
                category: 'COMMANDS',
                text: `[ACK] ${parsed.text || 'Command acknowledged'}`,
                time: parsed.time || Date.now()
              };
              const next = [...prev, item];
              return next.length > 100 ? next.slice(-100) : next;
            });
          } else if (parsed && parsed.type === "MISSION_ACK") {
            setMissionUploading(false);
            if (parsed.success) {
              setMissionWaypoints([]);
              setPlanningMode(false);
            }
            // Add to multi-operator audit log
            setSystemLogs((prev) => {
              const item = {
                type: 'MISSION_ACK',
                category: 'COMMANDS',
                text: `[MISSION] ${parsed.text || (parsed.success ? 'Mission uploaded successfully' : 'Mission upload failed')}`,
                time: parsed.time || Date.now()
              };
              const next = [...prev, item];
              return next.length > 100 ? next.slice(-100) : next;
            });
          } else if (parsed && parsed.type === "PONG") {
            if (typeof parsed.client_ts === "number") {
              const latency = Math.max(0, Date.now() - parsed.client_ts);
              setRtt(latency);
            }
          } else if (parsed && parsed.type === "victim_detections") {
            // YOLO Integration: Transform Python inference data to SarOverlay format
            if (Array.isArray(parsed.detections)) {
              const gps = parsed.gps || {};
              const transformed = parsed.detections.map((det) => ({
                top: (det.y1 || 0) * 100,
                left: (det.x1 || 0) * 100,
                width: ((det.x2 || 0) - (det.x1 || 0)) * 100,
                height: ((det.y2 || 0) - (det.y1 || 0)) * 100,
                label: (det.class || 'person').toUpperCase(),
                confidence: Math.round((det.confidence || 0) * 100),
                lat: gps.lat ?? null,
                lng: gps.lon ?? null,
              }));
              setVictimDetections(transformed);
            }
          } else if (parsed && parsed.type === "TAKEOFF_RESULT") {
            // Sprint 2: Display takeoff result as toast notification
            const toastType = parsed.success ? 'success' : 'error';
            const toastId = Date.now() + Math.random();
            setToasts(prev => [...prev, { id: toastId, type: toastType, message: parsed.message, time: parsed.time }]);
            setTimeout(() => setToasts(prev => prev.filter(t => t.id !== toastId)), 5000);
            // Add to multi-operator audit log
            setSystemLogs((prev) => {
              const item = {
                type: 'TAKEOFF_RESULT',
                category: 'COMMANDS',
                text: `${parsed.success ? '✅' : '❌'} ${parsed.message}`,
                time: parsed.time || Date.now()
              };
              const next = [...prev, item];
              return next.length > 100 ? next.slice(-100) : next;
            });
          } else {
            // H-09: Validate telemetry data shape before setting state
            if (parsed && parsed.nav && parsed.sys && parsed.state
                && typeof parsed.nav.lat === 'number'
                && typeof parsed.nav.lng === 'number') {
              // Frame sequence continuity tracking (defensive: ignore if seq missing)
              if (typeof parsed.seq === 'number') {
                if (lastSeqRef.current !== null && parsed.seq > lastSeqRef.current + 1) {
                  const missed = parsed.seq - lastSeqRef.current - 1;
                  setDroppedFrames((prev) => prev + missed);
                  console.warn(`[WS] Telemetry frame drop detected: ${missed} frame(s) missed (${lastSeqRef.current} -> ${parsed.seq})`);
                }
                lastSeqRef.current = parsed.seq;
              }

              // Realtime Flight Mode transition tracking
              if (parsed.state && parsed.state.mode) {
                const currentMode = parsed.state.mode;
                if (prevModeRef.current === null && currentMode !== "---") {
                  // Log initial mode on session start
                  const sessionLog = {
                    type: 'SESSION_START',
                    category: 'MODES',
                    text: `[SESSION START] Flight mode: ${currentMode}`,
                    time: Date.now()
                  };
                  setSystemLogs((prev) => [...prev, sessionLog]);
                  prevModeRef.current = currentMode;
                } else if (prevModeRef.current !== null && prevModeRef.current !== currentMode && prevModeRef.current !== "---") {
                  const transitionLog = {
                    type: 'MODE_CHANGE',
                    category: 'MODES',
                    text: `[MODE CHANGE] Flight mode: ${prevModeRef.current} ➔ ${currentMode}`,
                    time: Date.now()
                  };
                  setSystemLogs((prev) => {
                    const next = [...prev, transitionLog];
                    return next.length > 100 ? next.slice(-100) : next;
                  });
                  prevModeRef.current = currentMode;
                }
              }

              setData(parsed);
              // Track telemetry source for SOURCE badge
              if (parsed.telemetrySource && parsed.telemetrySource !== telemetrySource) {
                setTelemetrySource(parsed.telemetrySource);
              }
              if (parsed.nav.lat !== 0 && parsed.nav.lng !== 0) {
                setTrail((prev) => {
                  if (prev.length === 0) return [[parsed.nav.lat, parsed.nav.lng]];
                  const last = prev[prev.length - 1];
                  const d = distanceBetween(last, [parsed.nav.lat, parsed.nav.lng]);
                  if (d < 1) return prev; // Only record if moved > 1 meter
                  const next = [...prev, [parsed.nav.lat, parsed.nav.lng]];
                  // H-08: Use TRAIL_MAX constant instead of hardcoded 10000
                  return next.length > TRAIL_MAX ? next.slice(-TRAIL_MAX) : next;
                });
              }
            }
          }
        } catch {
          /* malformed frame — skip */
        }
      };

      ws.onclose = (evt) => {
        setConnected(false);
        wsRef.current = null;
        if (pendingTimer.current) {
          clearTimeout(pendingTimer.current);
          pendingTimer.current = null;
        }

        // Sprint 4: If socket never reached OPEN, the JWT was rejected (401)
        // Redirect to login screen instead of showing static error overlay
        if (!wasOpened) {
          console.warn('[WS] JWT rejected by server — returning to login screen');
          if (onLogout) onLogout();
          return;
        }

        // Only show overlay and reconnect if component is still mounted
        if (mountedRef.current) {
          setShowLinkLost(true);
          reconnectTimer.current = setTimeout(() => {
            if (connectRef.current) connectRef.current();
          }, RECONNECT_DELAY);
        }
      };

      ws.onerror = () => ws.close();

      wsRef.current = ws;
    } catch {
      setShowLinkLost(true);
      reconnectTimer.current = setTimeout(() => {
        if (connectRef.current) connectRef.current();
      }, RECONNECT_DELAY);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    connectRef.current = connect;
    const t = setTimeout(() => {
      if (connectRef.current) connectRef.current();
    }, 0);
    return () => {
      mountedRef.current = false; // Prevent reconnect during StrictMode unmount
      clearTimeout(t);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      if (pendingFallbackTimer.current) clearTimeout(pendingFallbackTimer.current); // H-11 cleanup
      if (armPendingTimer.current) clearTimeout(armPendingTimer.current); // Sprint 2 cleanup
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect]);

  // Periodic PING for per-client RTT latency measurement (unicast PONG response)
  useEffect(() => {
    if (!connected) {
      setRtt(null);
      return;
    }
    const pingInterval = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: "PING", client_ts: Date.now() }));
      }
    }, 2500);
    return () => clearInterval(pingInterval);
  }, [connected]);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [isDark]);

  useEffect(() => {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [systemLogs]);

  // Sprint 2: Clear armPending when telemetry confirms the expected state
  useEffect(() => {
    if (armPending === 'ARM' && data.state.is_armed) {
      setArmPending(null);
      if (armPendingTimer.current) { clearTimeout(armPendingTimer.current); armPendingTimer.current = null; }
    } else if (armPending === 'DISARM' && !data.state.is_armed) {
      setArmPending(null);
      if (armPendingTimer.current) { clearTimeout(armPendingTimer.current); armPendingTimer.current = null; }
    }
  }, [data.state.is_armed, armPending]);

  const getLogColorClass = (text) => {
    if (text.includes("✅") || text.includes("Armed") || text.includes("SUCCESS")) {
      return "text-emerald-400";
    }
    if (text.includes("❌") || text.includes("Error") || text.includes("Failed") || text.includes("DISARMED")) {
      return "text-red-400";
    }
    if (text.includes("MODE CHANGE")) {
      return "text-cyan-300 font-semibold";
    }
    return "text-slate-300";
  };

  // Current Flight Mode Info
  const currentModeInfo = useMemo(() => {
    return getModeInfo(data.state.mode);
  }, [data.state.mode]);

  // Multi-tab Audit Log Filter
  const filteredLogs = useMemo(() => {
    return systemLogs.filter((log) => {
      // 1. Tab filtering
      if (activeLogTab === 'MODES' && log.category !== 'MODES') return false;
      if (activeLogTab === 'COMMANDS' && log.category !== 'COMMANDS') return false;
      if (activeLogTab === 'SYS' && log.category !== 'SYS') return false;
      // 2. Search query filtering
      if (logSearchQuery.trim()) {
        const q = logSearchQuery.toLowerCase();
        const txt = (log.text || "").toLowerCase();
        return txt.includes(q);
      }
      return true;
    });
  }, [systemLogs, activeLogTab, logSearchQuery]);

  /* ── Command handlers ────────────────────────────── */

  // Sprint 2: ARM/DISARM with dedicated pending state and 3s timeout
  const handleArm = useCallback(() => {
    if (armPending) return; // Prevent spam-clicking
    setArmPending('ARM');
    sendCommand({ action: "ARM" });
    if (armPendingTimer.current) clearTimeout(armPendingTimer.current);
    armPendingTimer.current = setTimeout(() => setArmPending(null), 3000);
  }, [armPending, sendCommand]);

  const handleDisarm = useCallback(() => {
    if (armPending) return; // Prevent spam-clicking
    setArmPending('DISARM');
    sendCommand({ action: "DISARM" });
    if (armPendingTimer.current) clearTimeout(armPendingTimer.current);
    armPendingTimer.current = setTimeout(() => setArmPending(null), 3000);
  }, [armPending, sendCommand]);
  const handleTakeoff = useCallback((alt) => {
    setShowTakeoffModal(false);
    // Backend handles full sequence: GUIDED → ARM → TAKEOFF
    sendCommand({ action: "TAKEOFF", altitude: alt });
  }, [sendCommand]);
  const handleSetMode = useCallback((mode) => sendCommand({ action: "SET_MODE", mode }), [sendCommand]);

  /* ── Mission planning handlers ───────────────────── */

  const handleMapClick = useCallback((latlng) => {
    setMissionWaypoints((prev) => [
      ...prev,
      { lat: latlng.lat, lng: latlng.lng, alt: DEFAULT_WP_ALT }
    ]);
  }, []);

  const handleRemoveWaypoint = useCallback((index) => {
    setMissionWaypoints((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleUpdateWaypointAlt = useCallback((index, alt) => {
    setMissionWaypoints((prev) => prev.map((wp, i) => i === index ? { ...wp, alt: Math.max(2, Math.min(120, Number(alt))) } : wp));
  }, []);

  const handleClearMission = useCallback(() => {
    setMissionWaypoints([]);
  }, []);

  const handleUploadMission = useCallback(() => {
    if (missionWaypoints.length === 0) return;
    setMissionUploading(true);
    sendCommand({ action: "UPLOAD_MISSION", waypoints: missionWaypoints });
  }, [missionWaypoints, sendCommand]);

  // Sprint 2: Toast dismiss handler
  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  /* ── Derived ─────────────────────────────────────── */

  const { nav, sys, state } = data;
  // H-07: Bucket heading into 5° increments to reduce icon re-creation
  const hdgBucket = Math.round(nav.hdg / 5) * 5;
  const droneIcon = useMemo(() => createDroneIcon(hdgBucket, isDark), [hdgBucket, isDark]);
  // M-07: Show live local time when disconnected (stale clock fallback)
  const clock = connected && data.timestamp
    ? new Date(data.timestamp).toLocaleTimeString("en-US", { hour12: false })
    : new Date().toLocaleTimeString("en-US", { hour12: false });

  // Compute total planned distance
  const missionDistance = useMemo(() => {
    if (missionWaypoints.length < 2) return 0;
    let d = 0;
    for (let i = 1; i < missionWaypoints.length; i++) {
      d += distanceBetween(
        [missionWaypoints[i - 1].lat, missionWaypoints[i - 1].lng],
        [missionWaypoints[i].lat, missionWaypoints[i].lng]
      );
    }
    return d;
  }, [missionWaypoints]);

  // Mission route polyline positions
  const missionPolyline = useMemo(() => {
    return missionWaypoints.map((wp) => [wp.lat, wp.lng]);
  }, [missionWaypoints]);

  // Theme-aware text classes
  const textPrimary = "text-slate-900 dark:text-slate-50";
  const textSecondary = "text-slate-500 dark:text-slate-400";

  // Mode color helper
  const getModeStyle = (mode) => {
    switch (mode) {
      case 'AUTO':
      case 'GUIDED':
        return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800";
      case 'RTL':
      case 'SMART_RTL':
        return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800";
      case 'LAND':
        return "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400 dark:border-orange-800";
      case 'LOITER':
      case 'POSHOLD':
      case 'ALT_HOLD':
        return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800";
      default:
        return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800";
    }
  };

  /* ━━━━━━━━━━━━━ RENDER ━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-100 dark:bg-slate-950 transition-colors duration-300">

      {/* ── FAIL-SAFE OVERLAY — z-[999] ──────────── */}
      {showLinkLost && <LinkLostOverlay />}

      {/* ── TAKEOFF MODAL — z-[998] ──────────────── */}
      {/* H-10: Pass connected prop to TakeoffModal */}
      {showTakeoffModal && (
        <TakeoffModal
          onConfirm={handleTakeoff}
          onCancel={() => setShowTakeoffModal(false)}
          connected={connected}
        />
      )}

      {/* ── FULL-SCREEN MAP ──────────────────────── */}
      <MapContainer
        center={[nav.lat, nav.lng]}
        zoom={17}
        zoomControl={false}
        attributionControl={true}
        className="absolute inset-0 z-0 h-full w-full"
        style={{ background: isDark ? "#0a0c10" : "#f1f5f9" }}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          className={isDark ? "osm-dark" : ""}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
          key={isDark ? "dark-tiles" : "light-tiles"}
        />
        <MapFollower lat={nav.lat} lng={nav.lng} followDrone={followDrone} />
        <MapClickHandler planningMode={planningMode} onMapClick={handleMapClick} />

        {/* Flight path trail */}
        {trail.length > 1 && (
          <Polyline
            positions={trail}
            pathOptions={{
              color: isDark ? "#22d3ee" : "#2563eb",
              weight: 2.5,
              opacity: 0.5,
              dashArray: "6 4",
            }}
          />
        )}

        {/* Mission planned route polyline */}
        {missionPolyline.length > 1 && (
          <Polyline
            positions={missionPolyline}
            pathOptions={{
              color: isDark ? "#22d3ee" : "#2563eb",
              weight: 2,
              dashArray: "6, 6",
              opacity: 0.8,
            }}
          />
        )}


        {/* Dashed line from drone → first waypoint (if mission exists) */}
        {missionWaypoints.length > 0 && (
          <Polyline
            positions={[[nav.lat, nav.lng], [missionWaypoints[0].lat, missionWaypoints[0].lng]]}
            pathOptions={{
              color: "#d97706",
              weight: 1.5,
              opacity: 0.5,
              dashArray: "8 6",
            }}
          />
        )}

        {/* Mission waypoint markers */}
        {missionWaypoints.map((wp, i) => (
          <CircleMarker
            key={`wp-${i}`}
            center={[wp.lat, wp.lng]}
            radius={10}
            pathOptions={{
              color: "#d97706",
              fillColor: "#fbbf24",
              fillOpacity: 0.8,
              weight: 2,
            }}
          >
            <Popup className="waypoint-popup">
              <div style={{ textAlign: "center", fontFamily: "var(--font-sans)" }}>
                <strong>WP {i + 1}</strong><br />
                <span style={{ fontSize: "11px" }}>
                  {wp.lat.toFixed(6)}, {wp.lng.toFixed(6)}<br />
                  Alt: {wp.alt}m
                </span>
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {/* Waypoint number labels */}
        {missionWaypoints.map((wp, i) => (
          <Marker
            key={`wp-label-${i}`}
            position={[wp.lat, wp.lng]}
            icon={L.divIcon({
              html: `<div class="wp-number-label">${i + 1}</div>`,
              className: "wp-number-container",
              iconSize: [24, 24],
              iconAnchor: [12, 12],
            })}
          />
        ))}

        {/* Drone marker */}
        <Marker position={[nav.lat, nav.lng]} icon={droneIcon} />
      </MapContainer>

      {/* Subtle inner shadow and border overlay to separate map cleanly from floating UI */}
      <div className="absolute inset-0 z-10 pointer-events-none border border-slate-200/40 shadow-[inset_0_0_24px_rgba(15,23,42,0.08)] dark:border-slate-800/50 dark:shadow-[inset_0_0_40px_rgba(0,0,0,0.55)]" />

      {/* Planning mode indicator overlay */}
      {planningMode && (
        <div className="absolute inset-0 z-[5] pointer-events-none border-4 border-amber-400/30 dark:border-amber-500/20 rounded-none" />
      )}

      {/* ── HUD OVERLAYS (z-10, on top of map) ──── */}
      <div className="absolute inset-0 z-10 pointer-events-none">

        {/* ═══ TOP BAR ═══════════════════════════════ */}
        <TopBar
          activePayloadTab={activePayloadTab}
          setActivePayloadTab={setActivePayloadTab}
          state={state}
          telemetrySource={telemetrySource}
          connected={connected}
          rtt={rtt}
          armPending={armPending}
          handleArm={handleArm}
          handleDisarm={handleDisarm}
          isDark={isDark}
          setIsDark={setIsDark}
          clock={clock}
          textPrimary={textPrimary}
          textSecondary={textSecondary}
        />

        {/* ═══ ALERT BANNER ══════════════════════════ */}
        <AlertBanner message={state.alert} />

        {/* ═══ LEFT PANEL — Navigation telemetry ═════ */}
        <LeftPanel
          nav={nav}
          textPrimary={textPrimary}
          textSecondary={textSecondary}
        />

        {/* ═══ RIGHT PANEL — System health + Controls ═ */}
        <RightPanel
          sys={sys}
          connected={connected}
          dataStateMode={data.state.mode}
          dataStateIsArmed={data.state.is_armed}
          currentModeInfo={currentModeInfo}
          commandPending={commandPending}
          handleSetMode={handleSetMode}
          setShowTakeoffModal={setShowTakeoffModal}
          textPrimary={textPrimary}
          textSecondary={textSecondary}
        />

        {/* ═══ MISSION PLANNING PANEL (appears when in planning mode) ═══ */}
        {planningMode && missionWaypoints.length > 0 && (
          <MissionPlanningPanel
            missionWaypoints={missionWaypoints}
            missionDistance={missionDistance}
            handleUpdateWaypointAlt={handleUpdateWaypointAlt}
            handleRemoveWaypoint={handleRemoveWaypoint}
            handleUploadMission={handleUploadMission}
            handleClearMission={handleClearMission}
            connected={connected}
            missionUploading={missionUploading}
            textSecondary={textSecondary}
          />
        )}

        {/* ── SAR MODULE VIEW OVERLAY (sistem-uav-modular.md) ────── */}
        {activePayloadTab === 'SAR' && (
          <SarOverlay
            victimDetections={victimDetections}
            spotlightOn={spotlightOn}
            setSpotlightOn={setSpotlightOn}
            sendCommand={sendCommand}
            textPrimary={textPrimary}
            textSecondary={textSecondary}
          />
        )}

        {/* ── LOGISTICS MODULE VIEW OVERLAY (sistem-uav-modular.md) ──── */}
        {activePayloadTab === 'LOGISTICS' && (
          <LogisticsOverlay
            cargoWeightKg={cargoWeightKg}
            setCargoWeightKg={setCargoWeightKg}
            cargoHatchArmed={cargoHatchArmed}
            setCargoHatchArmed={setCargoHatchArmed}
            sendCommand={sendCommand}
            textPrimary={textPrimary}
            textSecondary={textSecondary}
          />
        )}

        {/* ── COMM RELAY MODULE VIEW OVERLAY (sistem-uav-modular.md) ── */}
        {activePayloadTab === 'COMM_RELAY' && (
          <CommRelayOverlay
            navAlt={nav.alt}
            coverageFactorK={coverageFactorK}
            setCoverageFactorK={setCoverageFactorK}
            sendCommand={sendCommand}
            textPrimary={textPrimary}
            textSecondary={textSecondary}
          />
        )}

        {/* ═══ BOTTOM BAR ════════════════════════════ */}
        <BottomBar
          nav={nav}
          followDrone={followDrone}
          setFollowDrone={setFollowDrone}
          planningMode={planningMode}
          setPlanningMode={setPlanningMode}
          connected={connected}
          textPrimary={textPrimary}
          textSecondary={textSecondary}
          onLogout={onLogout}
          consoleExpanded={consoleExpanded}
          setConsoleExpanded={setConsoleExpanded}
          systemLogs={systemLogs}
          setSystemLogs={setSystemLogs}
          filteredLogs={filteredLogs}
          activeLogTab={activeLogTab}
          setActiveLogTab={setActiveLogTab}
          logSearchQuery={logSearchQuery}
          setLogSearchQuery={setLogSearchQuery}
          getLogColorClass={getLogColorClass}
          logEndRef={logEndRef}
        />

        {/* ═══ TOAST NOTIFICATIONS (Sprint 2) ═══════════ */}
        {toasts.length > 0 && (
          <div className="absolute bottom-48 right-3 z-50 flex flex-col gap-2 w-80 pointer-events-auto">
            {toasts.map((toast) => (
              <ToastNotification key={toast.id} toast={toast} onDismiss={removeToast} />
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
