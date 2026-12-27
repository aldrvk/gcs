/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Circular Battery Gauge (SVG)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Zap } from "lucide-react";
import { deriveBatVoltage } from "./utils";

export default function BatteryGauge({ percent }) {
  const r = 36;
  const stroke = 5;
  const circ = 2 * Math.PI * r;
  const offset = circ - (percent / 100) * circ;
  const derivedV = deriveBatVoltage(percent);

  const critical = percent <= 20;
  const warn = percent <= 40;
  const color = critical ? "#dc2626" : warn ? "#d97706" : "#059669";

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        className={`relative rounded-full p-1 border border-transparent transition-all ${critical ? "animate-bat-hazard" : ""}`}
      >
        <svg width="80" height="80" viewBox="0 0 88 88">
          <circle
            cx="44" cy="44" r={r}
            fill="none"
            className="stroke-slate-200/50 dark:stroke-slate-800"
            strokeWidth={stroke}
          />
          <circle
            cx="44" cy="44" r={r}
            fill="none" stroke={color} strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ} strokeDashoffset={offset}
            className="gauge-ring"
            transform="rotate(-90 44 44)"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-lg font-semibold font-mono tracking-tight"
            style={{ fontVariantNumeric: "tabular-nums", color }}
          >
            {Math.round(percent)}%
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <Zap size={11} className={critical ? "text-red-500" : warn ? "text-amber-500" : "text-emerald-500"} />
        <span className="font-mono tracking-tight font-medium" style={{ fontVariantNumeric: "tabular-nums" }}>
          {derivedV.toFixed(2)}V
        </span>
      </div>
    </div>
  );
}
