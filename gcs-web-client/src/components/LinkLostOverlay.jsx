/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Fail-Safe z-[999] LINK LOST overlay
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { WifiOff, Loader } from "lucide-react";

export default function LinkLostOverlay() {
  return (
    <div className="absolute inset-0 z-[999] flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className="border rounded-2xl p-8 max-w-sm text-center shadow-2xl flex flex-col items-center gap-6 animate-fade-in-up bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800">
          {/* Warning icon container */}
          <div className="relative">
            <div className="w-20 h-20 rounded-full flex items-center justify-center bg-red-55/40 dark:bg-red-950/50 border border-red-100 dark:border-red-800/40 animate-pulse-glow">
              <WifiOff size={36} className="text-red-500" />
            </div>
          </div>

          {/* Warning text */}
          <div className="space-y-2">
            <p className="text-[10px] font-bold tracking-[0.2em] text-red-500 uppercase">
              System Alert
            </p>
            <h2 className="text-2xl font-semibold tracking-tight leading-snug text-slate-900 dark:text-slate-100">
              Telemetry Stream Lost
            </h2>
            <p className="text-xs max-w-xs mx-auto leading-relaxed text-slate-500 dark:text-slate-400">
              No telemetry stream detected from the drone. Flight controls have entered failsafe mode.
            </p>
          </div>

          {/* Reconnecting pill */}
          <div className="flex items-center gap-2 px-4 py-2 rounded-full border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            <Loader size={12} className="animate-spin-slow" />
            <span
              className="text-[10px] font-mono font-medium tracking-wider"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              RECONNECTING TO {window.location.hostname}:8080
            </span>
          </div>
      </div>
    </div>
  );
}
