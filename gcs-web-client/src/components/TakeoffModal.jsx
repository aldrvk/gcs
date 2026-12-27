/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Takeoff Altitude Modal
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { useState } from "react";
import { ChevronUp, X, WifiOff } from "lucide-react";

export default function TakeoffModal({ onConfirm, onCancel, connected }) {
  const [alt, setAlt] = useState(15);
  return (
    <div className="absolute inset-0 z-[998] flex items-center justify-center bg-slate-900/30 dark:bg-slate-950/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 shadow-2xl animate-fade-in-up w-[320px]">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-800/40 flex items-center justify-center">
              <ChevronUp size={16} className="text-blue-600 dark:text-blue-400" />
            </div>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Takeoff Altitude</span>
          </div>
          <button onClick={onCancel} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
            <X size={16} className="text-slate-400" />
          </button>
        </div>
        <div className="mb-5">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={2}
              max={120}
              value={alt}
              onChange={(e) => setAlt(Number(e.target.value))}
              className="flex-1 accent-blue-600 dark:accent-cyan-400 h-1.5 cursor-pointer"
            />
            <div className="flex items-baseline gap-1 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-1.5 border border-slate-200 dark:border-slate-700 min-w-[70px] justify-center">
              <input
                type="number"
                min={2}
                max={120}
                value={alt}
                onChange={(e) => setAlt(Math.max(2, Math.min(120, Number(e.target.value))))}
                className="w-10 bg-transparent text-center text-lg font-semibold font-mono text-slate-900 dark:text-slate-100 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                style={{ fontVariantNumeric: "tabular-nums" }}
              />
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">m</span>
            </div>
          </div>
          <div className="flex justify-between mt-2 text-[9px] font-mono text-slate-400 dark:text-slate-500">
            <span>2m</span>
            <span>120m</span>
          </div>
        </div>
        {/* H-10: Show connection warning inside modal */}
        {!connected && (
          <div className="mb-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/40 text-red-600 dark:text-red-400 text-[10px] font-semibold">
            <WifiOff size={12} />
            <span>CONNECTION LOST — LAUNCH DISABLED</span>
          </div>
        )}
        <div className="flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl text-xs font-semibold tracking-wider border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            CANCEL
          </button>
          <button
            onClick={() => onConfirm(alt)}
            disabled={!connected}
            className="flex-1 py-2.5 rounded-xl text-xs font-semibold tracking-wider bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            ⚡ LAUNCH
          </button>
        </div>
      </div>
    </div>
  );
}
