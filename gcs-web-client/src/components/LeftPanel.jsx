/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Left Panel — Navigation telemetry
 *  (Altitude, Speed, Orientation, GPS Status)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Mountain, Wind, Compass, Satellite } from "lucide-react";
import GlassPanel from "./GlassPanel";
import AttitudeIndicator from "./AttitudeIndicator";
import CompassRose from "./CompassRose";
import { headingToCardinal, formatFixType } from "./utils";

export default function LeftPanel({ nav, textPrimary, textSecondary }) {
  return (
    <div className="side-panel-left absolute left-3 top-1/2 -translate-y-1/2 flex flex-col gap-3 pointer-events-auto">

      {/* Altitude */}
      <GlassPanel className="w-[180px] p-5">
        <div className="flex items-center gap-2 mb-2">
          <Mountain size={13} className="text-slate-400 dark:text-slate-500" />
          <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>Altitude</span>
        </div>
        <div className="flex items-baseline gap-1">
          <span
            className={`text-2xl font-semibold font-mono tracking-tight ${textPrimary}`}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {Math.round(nav.alt)}
          </span>
          <span className={`text-[10px] font-medium ${textSecondary}`}>m AGL</span>
        </div>
      </GlassPanel>

      {/* Speed */}
      <GlassPanel className="w-[180px] p-5">
        <div className="flex items-center gap-2 mb-2">
          <Wind size={13} className="text-slate-400 dark:text-slate-500" />
          <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>Speed</span>
        </div>
        <div className="flex items-baseline gap-1">
          <span
            className={`text-2xl font-semibold font-mono tracking-tight ${textPrimary}`}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {nav.spd.toFixed(1)}
          </span>
          <span className={`text-[10px] font-medium ${textSecondary}`}>m/s</span>
        </div>
      </GlassPanel>

      {/* Orientation (Attitude + Heading) */}
      <GlassPanel className="w-[180px] p-3.5 flex flex-col items-center">
        <div className="flex items-center gap-2 mb-2 self-start w-full">
          <Compass size={13} className="text-slate-400 dark:text-slate-500" />
          <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>Orientation</span>
        </div>
        <AttitudeIndicator pitch={nav.pitch ?? 0} roll={nav.roll ?? 0} climb={nav.climb ?? 0} textSecondary={textSecondary} />
        <div className="w-full h-px bg-slate-200/60 dark:bg-slate-800 my-2" />
        <div className="flex items-center justify-between w-full px-1">
          <CompassRose heading={nav.hdg || 0} />
          <div className="flex flex-col items-end">
            <span className={`text-[9px] font-semibold uppercase tracking-wider ${textSecondary}`}>Heading</span>
            <span className={`text-xs font-semibold font-mono tracking-tight ${textPrimary}`} style={{ fontVariantNumeric: "tabular-nums" }}>
              {Math.round(nav.hdg || 0)}° {headingToCardinal(nav.hdg || 0)}
            </span>
          </div>
        </div>
      </GlassPanel>

      {/* GPS Status Card */}
      <GlassPanel className="w-[180px] p-4 flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <Satellite size={13} className="text-slate-400 dark:text-slate-500" />
            <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>GPS Status</span>
          </div>
          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
            nav.fix_type >= 3 ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" :
            nav.fix_type === 2 ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" :
            "bg-red-500/20 text-red-400 border border-red-500/30"
          }`}>
            {formatFixType(nav.fix_type)}
          </span>
        </div>
        <div className="flex items-baseline justify-between mt-1">
          <div className="flex items-baseline gap-1">
            <span className={`text-xl font-semibold font-mono tracking-tight ${textPrimary}`}>
              {nav.sats !== undefined && nav.sats !== 255 ? nav.sats : "--"}
            </span>
            <span className={`text-[10px] font-medium ${textSecondary}`}>Sats</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={`text-xs font-semibold font-mono ${nav.hdop !== null ? "text-slate-300" : "text-slate-500"}`}>
              {nav.hdop !== null ? nav.hdop.toFixed(1) : "--"}
            </span>
            <span className={`text-[9px] font-medium ${textSecondary}`}>HDOP</span>
          </div>
        </div>
      </GlassPanel>
    </div>
  );
}
