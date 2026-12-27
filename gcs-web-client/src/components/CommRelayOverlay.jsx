/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Comm Relay Module View Overlay (sistem-uav-modular.md)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Radio } from "lucide-react";
import GlassPanel from "./GlassPanel";

export default function CommRelayOverlay({
  navAlt,
  coverageFactorK,
  setCoverageFactorK,
  sendCommand,
  textPrimary,
  textSecondary,
}) {
  return (
    <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex gap-3 w-[720px] animate-fade-in-up">
      {/* Throughput & Node Telemetry */}
      <GlassPanel className="flex-1 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <Radio size={15} className="text-indigo-500" />
            <span className={`text-xs font-bold uppercase tracking-wider ${textPrimary}`}>Airborne Relay Node Telemetry</span>
          </div>
          <span className="text-[9px] font-mono font-bold text-indigo-600 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/30">
            NODE ACTIVE
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          {/* NOT YET WIRED — placeholder pending Comm Relay hardware integration */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col gap-1 opacity-85">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold text-slate-500 uppercase">Throughput Rate</span>
              <span className="text-[8px] font-mono font-bold text-amber-500 bg-amber-500/10 px-1 py-0.5 rounded border border-amber-500/20">NOT YET WIRED</span>
            </div>
            <span className="text-lg font-bold font-mono text-indigo-600 dark:text-indigo-400">1.42 Mbps</span>
            <span className="text-[9.5px] font-mono text-slate-400">99.8% Packet Delivery (Placeholder)</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col gap-1">
            <span className="text-[9px] font-bold text-slate-500 uppercase">Signal Coverage Radius</span>
            <span className="text-lg font-bold font-mono text-slate-800 dark:text-slate-200">
              {Math.round((navAlt || 15) * coverageFactorK)} M
            </span>
            <span className="text-[9.5px] font-mono text-slate-400">R = Altitude × {coverageFactorK} m/m</span>
          </div>
        </div>
      </GlassPanel>

      {/* Coverage Radius Calibration Slider */}
      <GlassPanel className="w-[300px] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <span className={`text-xs font-bold uppercase tracking-wider ${textPrimary}`}>Coverage Factor (k)</span>
          <span className="text-xs font-mono font-bold text-indigo-500">{coverageFactorK} m/m</span>
        </div>
        <div className="flex flex-col gap-2">
          <input
            type="range"
            min={2}
            max={30}
            step={0.5}
            value={coverageFactorK}
            onChange={(e) => {
              const newK = Number(e.target.value);
              setCoverageFactorK(newK);
              sendCommand({ action: 'UPDATE_COVERAGE_K', k: newK });
            }}
            className="w-full accent-indigo-600 h-1.5 cursor-pointer"
          />
          <p className="text-[9.5px] font-mono text-slate-500 dark:text-slate-400 leading-relaxed">
            Calibrates the dynamic signal coverage radius circle drawn on Leaflet map relative to flight altitude.
          </p>
        </div>
      </GlassPanel>
    </div>
  );
}
