/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: SAR Module View Overlay (sistem-uav-modular.md)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Eye, Sun } from "lucide-react";
import GlassPanel from "./GlassPanel";
import VideoPanel from "./VideoPanel";

export default function SarOverlay({
  victimDetections,
  spotlightOn,
  setSpotlightOn,
  sendCommand,
  textPrimary,
  textSecondary,
}) {
  return (
    <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex gap-3 w-[820px] animate-fade-in-up">
      {/* Live Camera Stream Feed */}
      <GlassPanel className="flex-1 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <Eye size={15} className="text-emerald-500" />
            <span className={`text-xs font-bold uppercase tracking-wider ${textPrimary}`}>SAR Video Feed · Onboard YOLO CV</span>
          </div>
          <span className="text-[9px] font-mono font-bold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
            {victimDetections.length > 0 ? `${victimDetections.length} DETECTED` : 'ACTIVE'}
          </span>
        </div>
        <div className="relative w-full h-[220px] bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
          {/* Live WHEP WebRTC video stream from MediaMTX */}
          <VideoPanel />
          <div className="absolute inset-0 border-2 border-emerald-500/20 rounded-xl pointer-events-none" />
          
          {/* Dynamic Victim Bounding Boxes (YOLO Integration) */}
          {victimDetections.map((v, i) => (
            <div key={i} style={{
              top: `${v.top ?? 30}%`,
              left: `${v.left ?? 30}%`,
              width: `${v.width ?? 15}%`,
              height: `${v.height ?? 20}%`,
            }} className="absolute border-2 border-emerald-400 bg-emerald-500/10 rounded pointer-events-none">
              <div className="absolute -top-5 left-0 flex items-center gap-1 bg-emerald-900/80 px-1.5 py-0.5 rounded-t">
                <span className="text-[8px] font-mono font-bold text-emerald-300">{v.label || `PERSON #${i + 1}`}</span>
                <span className="text-[8px] font-mono font-bold text-emerald-400">{v.confidence ?? 90}%</span>
              </div>
            </div>
          ))}


        </div>
      </GlassPanel>

      {/* Victim Mapping & Spotlight Control Panel */}
      <GlassPanel className="w-[300px] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <span className={`text-xs font-bold uppercase tracking-wider ${textPrimary}`}>Victim Coordinates</span>
          <span className="text-[9px] font-mono text-slate-400">{victimDetections.length} DETECTED</span>
        </div>
        <div className="flex flex-col gap-2 overflow-y-auto max-h-[140px]">
          {victimDetections.length === 0 ? (
            <div className="p-3 text-center rounded-lg bg-slate-900/40 border border-slate-800">
              <span className="text-[10px] font-mono text-slate-500">No victims currently detected</span>
            </div>
          ) : (
            victimDetections.map((v, i) => (
              <div key={i} className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">{v.label || `VICTIM #${i+1}`}</span>
                  <p className="text-[9px] font-mono text-slate-600 dark:text-slate-400">{v.lat?.toFixed(5)} S, {v.lng?.toFixed(5)} E</p>
                </div>
                <span className="text-[9px] font-mono font-bold text-emerald-600 dark:text-emerald-400">{v.confidence || 90}%</span>
              </div>
            ))
          )}
        </div>

        {/* Spotlight Toggle */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-1.5">
          <span className={`text-[10px] font-bold uppercase tracking-wider ${textSecondary}`}>High-Power Searchlight</span>
          <button
            onClick={() => {
              const next = !spotlightOn;
              setSpotlightOn(next);
              sendCommand({ action: 'SAR_SPOTLIGHT', enable: next, servo: 10 });
            }}
            className={`w-full py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center justify-center gap-2 ${
              spotlightOn
                ? 'bg-amber-500 text-white shadow-lg shadow-amber-500/20 animate-pulse'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Sun size={13} />
            <span>{spotlightOn ? 'SPOTLIGHT ACTIVATED (ON)' : 'TURN SPOTLIGHT ON'}</span>
          </button>
        </div>
      </GlassPanel>
    </div>
  );
}
