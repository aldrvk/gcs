/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Glass Panel wrapper
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export default function GlassPanel({ children, className = "" }) {
  return (
    <div className={`bg-white border border-slate-200 shadow-md dark:bg-slate-900 dark:border-slate-800 dark:shadow-none rounded-xl pointer-events-auto ${className}`}>
      {children}
    </div>
  );
}
