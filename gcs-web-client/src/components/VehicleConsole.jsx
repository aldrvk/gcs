/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Vehicle Message Console (Multi-Tab Realtime Audit Log)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Terminal, Trash2, Search, X } from "lucide-react";

export default function VehicleConsole({
  consoleExpanded,
  setConsoleExpanded,
  systemLogs,
  setSystemLogs,
  filteredLogs,
  activeLogTab,
  setActiveLogTab,
  logSearchQuery,
  setLogSearchQuery,
  getLogColorClass,
  logEndRef,
}) {
  if (!consoleExpanded) {
    return (
      <div className="vehicle-console pointer-events-auto bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-lg px-3.5 py-2 w-[420px] shadow-xl flex items-center justify-between z-30 transition-all">
        <div className="flex items-center gap-2">
          <Terminal size={12} className="text-emerald-400" />
          <span className="text-[11px] font-bold font-mono tracking-wider text-slate-300 uppercase">
            Vehicle Console
          </span>
          <span className="text-[9px] font-mono text-slate-400">
            · {systemLogs.length} MSGS
          </span>
        </div>
        <button
          onClick={() => setConsoleExpanded(true)}
          className="text-[9px] font-mono font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/60"
        >
          EXPAND ▲
        </button>
      </div>
    );
  }

  return (
    <div className="vehicle-console pointer-events-auto bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-lg p-3 w-[420px] h-48 max-h-56 shadow-2xl flex flex-col gap-2 z-30">
      {/* Header & Tabs */}
      <div className="flex flex-col gap-1.5 border-b border-slate-800 pb-2 select-none sticky top-0 bg-slate-900/95 backdrop-blur-sm -mt-1 -mx-1 px-1 py-0.5 z-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Terminal size={12} className="text-emerald-400" />
            <span className="text-[11px] font-bold font-mono tracking-wider text-slate-300 uppercase">
              Vehicle Console & Log
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-mono text-slate-400">
              {filteredLogs.length}/{systemLogs.length} MSGS
            </span>
            {systemLogs.length > 0 && (
              <button
                onClick={() => setSystemLogs([])}
                className="text-slate-500 hover:text-red-400 transition-colors p-0.5"
                title="Clear Log History"
              >
                <Trash2 size={11} />
              </button>
            )}
            <button
              onClick={() => setConsoleExpanded(false)}
              className="text-[9px] font-mono font-bold text-slate-400 hover:text-slate-200 bg-slate-800/80 px-1.5 py-0.5 rounded border border-slate-700/60 cursor-pointer ml-1"
            >
              COLLAPSE ▼
            </button>
          </div>
        </div>

        {/* Tab Strip & Search */}
        <div className="flex items-center justify-between gap-1 mt-0.5">
          <div className="flex items-center gap-1 bg-slate-950/80 p-0.5 rounded border border-slate-800">
            {['ALL', 'MODES', 'COMMANDS', 'SYS'].map((tab) => {
              const isActive = activeLogTab === tab;
              let count = systemLogs.length;
              if (tab === 'MODES') count = systemLogs.filter(l => l.category === 'MODES').length;
              if (tab === 'COMMANDS') count = systemLogs.filter(l => l.category === 'COMMANDS').length;
              if (tab === 'SYS') count = systemLogs.filter(l => l.category === 'SYS').length;

              return (
                <button
                  key={tab}
                  onClick={() => setActiveLogTab(tab)}
                  className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold transition-all ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>

          {/* Quick Search */}
          <div className="relative flex items-center">
            <Search size={10} className="absolute left-1.5 text-slate-500 pointer-events-none" />
            <input
              type="text"
              value={logSearchQuery}
              onChange={(e) => setLogSearchQuery(e.target.value)}
              placeholder="Filter..."
              className="w-20 pl-4 pr-1.5 py-0.5 text-[9px] font-mono bg-slate-950/80 border border-slate-800 rounded text-slate-300 placeholder-slate-600 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Log List */}
      <div className="flex-1 overflow-y-auto flex flex-col gap-1 pr-1">
        {filteredLogs.length === 0 ? (
          <div className="font-mono text-[10px] text-slate-500 italic py-2 text-center">
            {systemLogs.length === 0 ? "NO EVENT LOGS RECEIVED" : "NO MATCHING LOGS FOR FILTER"}
          </div>
        ) : (
          filteredLogs.map((log, index) => {
            const text = typeof log === "string" ? log : (log.text || "");
            const time = log.time 
              ? new Date(log.time).toLocaleTimeString("en-US", { hour12: false }) 
              : new Date().toLocaleTimeString("en-US", { hour12: false });
            const colorClass = getLogColorClass(text);
            const category = log.category || (text.includes('[MODE') ? 'MODES' : text.includes('[ACK]') ? 'COMMANDS' : 'SYS');

            let categoryBadgeClass = "bg-slate-800 text-slate-400 border-slate-700";
            if (category === 'MODES') categoryBadgeClass = "bg-cyan-950/80 text-cyan-300 border-cyan-800/80";
            if (category === 'COMMANDS') categoryBadgeClass = "bg-emerald-950/80 text-emerald-300 border-emerald-800/80";
            if (category === 'SYS') categoryBadgeClass = "bg-amber-950/80 text-amber-300 border-amber-800/80";

            return (
              <div key={index} className={`font-mono text-[11px] leading-relaxed whitespace-pre-wrap flex items-start gap-1.5 ${colorClass}`}>
                <span className="text-slate-500 select-none shrink-0 text-[10px]">[{time}]</span>
                <span className={`text-[8px] font-bold px-1 py-0.2 rounded border shrink-0 uppercase tracking-tighter ${categoryBadgeClass}`}>
                  {category}
                </span>
                <span className="break-all">{text}</span>
              </div>
            );
          })
        )}
        <div ref={logEndRef} />
      </div>
    </div>
  );
}
