/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Mission Planning Panel (Waypoint list + upload/clear)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Route, Upload, Trash2, X, Loader } from "lucide-react";
import GlassPanel from "./GlassPanel";

export default function MissionPlanningPanel({
  missionWaypoints,
  missionDistance,
  handleUpdateWaypointAlt,
  handleRemoveWaypoint,
  handleUploadMission,
  handleClearMission,
  connected,
  missionUploading,
  textSecondary,
}) {
  return (
    <div className="mission-panel absolute right-[200px] top-1/2 -translate-y-1/2 pointer-events-auto animate-fade-in">
      <GlassPanel className="w-[240px] max-h-[420px] flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Route size={13} className="text-amber-500" />
              <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>
                Waypoints ({missionWaypoints.length})
              </span>
            </div>
            <span className="text-[9px] font-mono text-slate-400 dark:text-slate-500">
              {missionDistance < 1000
                ? `${missionDistance.toFixed(0)}m`
                : `${(missionDistance / 1000).toFixed(1)}km`}
            </span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-0">
          {missionWaypoints.map((wp, i) => (
            <div key={i} className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 group">
              <div className="w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 flex items-center justify-center flex-shrink-0">
                <span className="text-[9px] font-bold text-amber-700 dark:text-amber-400">{i + 1}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[9px] font-mono text-slate-600 dark:text-slate-300 truncate" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {wp.lat.toFixed(5)}, {wp.lng.toFixed(5)}
                </p>
              </div>
              <input
                type="number"
                value={wp.alt}
                onChange={(e) => handleUpdateWaypointAlt(i, e.target.value)}
                className="w-10 text-center text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1 py-0.5 text-slate-700 dark:text-slate-200 outline-none focus:border-amber-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                title="Altitude (m)"
                min={2}
                max={120}
              />
              <span className="text-[8px] text-slate-400 -ml-1">m</span>
              <button
                onClick={() => handleRemoveWaypoint(i)}
                className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            onClick={handleUploadMission}
            disabled={!connected || missionUploading}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-[11px] font-semibold tracking-wider bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {missionUploading ? (
              <Loader size={12} className="animate-spin" />
            ) : (
              <Upload size={12} />
            )}
            <span>{missionUploading ? "UPLOADING..." : "UPLOAD MISSION"}</span>
          </button>
          <button
            onClick={handleClearMission}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-[11px] font-semibold tracking-wider border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 hover:border-red-200 dark:hover:border-red-800 transition-all cursor-pointer"
          >
            <Trash2 size={11} />
            <span>CLEAR ALL</span>
          </button>
        </div>
      </GlassPanel>
    </div>
  );
}
