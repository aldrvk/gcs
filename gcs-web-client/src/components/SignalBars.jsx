/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Signal Strength Visual
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export default function SignalBars({ strength }) {
  const n = 5;
  const active = Math.ceil((strength / 100) * n);
  const c = strength > 70 ? "#059669" : strength > 40 ? "#d97706" : "#dc2626";
  return (
    <div className="flex items-end gap-[3px] h-[16px]">
      {Array.from({ length: n }).map((_, i) => (
        <div
          key={i}
          className={`w-[4px] rounded-sm transition-all duration-300 ${
            i < active ? "" : "bg-slate-200 dark:bg-slate-800"
          }`}
          style={{
            height: `${((i + 1) / n) * 100}%`,
            backgroundColor: i < active ? c : undefined,
          }}
        />
      ))}
    </div>
  );
}
