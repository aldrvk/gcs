/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Bottom Bar
 *  (Coordinates, follow/planning toggles, vehicle console, telemetry status)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import {
  Satellite,
  Crosshair,
  Map as MapIcon,
  Power,
} from "lucide-react";
import GlassPanel from "./GlassPanel";
import VehicleConsole from "./VehicleConsole";
import { formatCoord } from "./utils";

export default function BottomBar({
  nav,
  followDrone,
  setFollowDrone,
  planningMode,
  setPlanningMode,
  connected,
  textPrimary,
  textSecondary,
  onLogout,
  // VehicleConsole props
  consoleExpanded,
  setConsoleExpanded,
  systemLogs,
  setSystemLogs,
  filteredLogs,
  activeLogTab,
  setActiveLogTab,
  logSearchQuery,
  setLogSearchQuery,
  getLogColorClass,
  logEndRef,
}) {
  return (
    <div className="bottom-bar absolute bottom-0 left-0 right-0 flex items-end justify-between p-3 gap-3">

      {/* Coordinates + planning toggle */}
      <div className="flex items-end gap-2 pointer-events-auto">
        <GlassPanel className="py-2.5 px-5">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Satellite size={12} className="text-slate-400 dark:text-slate-500" />
              <span
                className={`text-xs font-mono tracking-tight font-medium ${textPrimary}`}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatCoord(nav.lat, true)}
              </span>
            </div>
            <div className="w-px h-3 bg-slate-200 dark:bg-slate-800" />
            <span
              className={`text-xs font-mono tracking-tight font-medium ${textPrimary}`}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {formatCoord(nav.lng, false)}
            </span>
          </div>
        </GlassPanel>

        {/* Follow drone toggle */}
        <button
          onClick={() => setFollowDrone((v) => !v)}
          className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-[10px] font-semibold tracking-wider border shadow-md transition-all cursor-pointer ${
            followDrone
              ? "bg-blue-600 text-white border-blue-700 dark:bg-blue-600 dark:border-blue-500"
              : "bg-white text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700"
          }`}
          title={followDrone ? "Camera following drone" : "Camera unlocked"}
        >
          <Crosshair size={12} />
          {followDrone ? "TRACKING" : "FREE CAM"}
        </button>

        {/* Mission Planning Mode Toggle */}
        <button
          id="btn-plan-mission"
          onClick={() => {
            setPlanningMode((v) => !v);
            if (planningMode) setFollowDrone(true);
            else setFollowDrone(false);
          }}
          className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-[10px] font-semibold tracking-wider border shadow-md transition-all cursor-pointer ${
            planningMode
              ? "bg-amber-500 text-white border-amber-600 dark:bg-amber-600 dark:border-amber-500 animate-pulse-plan"
              : "bg-white text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700"
          }`}
        >
          <MapIcon size={12} />
          {planningMode ? "EXIT PLANNING" : "PLAN MISSION"}
        </button>
      </div>

      {/* Vehicle Message Console (Multi-Tab Realtime Audit Log) */}
      <VehicleConsole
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

      {/* Telemetry status strip */}
      <GlassPanel className="pointer-events-auto py-2.5 px-5">
        <div className="flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`} />
          <span
            className={`text-[10px] font-mono tracking-wider font-medium ${textSecondary}`}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {connected ? "STREAM ACTIVE" : "DISCONNECTED"} · 10Hz
          </span>
          {/* Sprint 4: Logout button */}
          <span className={`text-[10px] ${textSecondary}`}>·</span>
          <button className="logout-btn" onClick={onLogout} title="Sign out">
            <Power size={10} />
            LOGOUT
          </button>
        </div>
      </GlassPanel>
    </div>
  );
}
