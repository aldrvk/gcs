/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Toast Notification (Sprint 2)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { AlertTriangle, Zap, X } from "lucide-react";

export default function ToastNotification({ toast, onDismiss }) {
  const isError = toast.type === 'error';
  const isSuccess = toast.type === 'success';

  return (
    <div
      className={`flex items-start gap-3 px-4 py-3.5 rounded-xl border shadow-lg backdrop-blur-md animate-fade-in-up transition-all ${
        isError
          ? 'bg-red-50/95 border-red-200 dark:bg-red-950/80 dark:border-red-800/60'
          : isSuccess
          ? 'bg-emerald-50/95 border-emerald-200 dark:bg-emerald-950/80 dark:border-emerald-800/60'
          : 'bg-blue-50/95 border-blue-200 dark:bg-blue-950/80 dark:border-blue-800/60'
      }`}
    >
      <div
        className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
          isError
            ? 'bg-red-100 dark:bg-red-900/40'
            : isSuccess
            ? 'bg-emerald-100 dark:bg-emerald-900/40'
            : 'bg-blue-100 dark:bg-blue-900/40'
        }`}
      >
        {isError ? (
          <AlertTriangle size={12} className="text-red-500" />
        ) : isSuccess ? (
          <Zap size={12} className="text-emerald-500" />
        ) : (
          <Zap size={12} className="text-blue-500" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className={`text-[10px] font-bold tracking-wider uppercase mb-0.5 ${
            isError
              ? 'text-red-500'
              : isSuccess
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-blue-600 dark:text-blue-400'
          }`}
        >
          {isError ? 'ERROR' : isSuccess ? 'SUCCESS' : 'INFO'}
        </p>
        <p
          className={`text-xs font-medium leading-relaxed ${
            isError
              ? 'text-red-700 dark:text-red-200'
              : isSuccess
              ? 'text-emerald-700 dark:text-emerald-200'
              : 'text-blue-700 dark:text-blue-200'
          }`}
        >
          {toast.message}
        </p>
      </div>
      <button
        onClick={() => onDismiss(toast.id)}
        className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer flex-shrink-0"
      >
        <X size={12} className="text-slate-400" />
      </button>
    </div>
  );
}
