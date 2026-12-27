/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Alert Banner (state.alert)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { AlertTriangle } from "lucide-react";

export default function AlertBanner({ message }) {
  if (!message) return null;
  return (
    <div className="absolute top-[68px] left-1/2 -translate-x-1/2 z-40 animate-fade-in-up">
      <div className="flex items-center gap-3 px-5 py-2.5 rounded-full border shadow-lg border-red-200 bg-red-50/95 text-red-700 dark:border-red-500/20 dark:bg-red-950/80 dark:text-red-200">
        <AlertTriangle size={14} className="text-red-500 animate-pulse-red flex-shrink-0" />
        <span className="text-xs font-semibold tracking-wide whitespace-nowrap">
          {message}
        </span>
      </div>
    </div>
  );
}
