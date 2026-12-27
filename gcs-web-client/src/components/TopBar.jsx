/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Top Bar (branding, payload tabs, mode badge, arm, theme, clock)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import {
  Plane,
  Compass,
  Eye,
  Package,
  Radio,
  Loader,
  Sun,
  Moon,
} from "lucide-react";
import GlassPanel from "./GlassPanel";

export default function TopBar({
  activePayloadTab,
  setActivePayloadTab,
  state,
  telemetrySource,
  connected,
  rtt,
  armPending,
  handleArm,
  handleDisarm,
  isDark,
  setIsDark,
  clock,
  textPrimary,
  textSecondary,
}) {
  return (
    <div className="top-bar absolute top-0 left-0 right-0 flex items-start justify-between p-3 gap-3">

      {/* ── Left: branding & Payload Module Tabs ─────── */}
      <div className="flex items-center gap-2 pointer-events-auto">
        <GlassPanel className="top-bar-branding flex items-center gap-3.5 py-2.5 px-4">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-blue-50 border border-blue-100 dark:bg-blue-950/20 dark:border-blue-900/40">
            <Plane size={15} className="text-blue-600 dark:text-blue-400" />
          </div>
          <div className="leading-none">
            <p className={`text-xs font-semibold tracking-wider ${textPrimary}`}>FLEET CONTROL</p>
            <p className={`text-[9px] font-medium tracking-widest mt-0.5 ${textSecondary}`}>TD · VTOL GCS</p>
          </div>
        </GlassPanel>

        {/* Payload Pod Module Selector Bar */}
        <GlassPanel className="flex items-center p-1 gap-1">
          <button
            onClick={() => setActivePayloadTab('CONTROL')}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all flex items-center gap-1 cursor-pointer ${
              activePayloadTab === 'CONTROL'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Compass size={11} /> Control
          </button>
          <button
            onClick={() => setActivePayloadTab('SAR')}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all flex items-center gap-1 cursor-pointer ${
              activePayloadTab === 'SAR'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Eye size={11} /> SAR Pod
          </button>
          <button
            onClick={() => setActivePayloadTab('LOGISTICS')}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all flex items-center gap-1 cursor-pointer ${
              activePayloadTab === 'LOGISTICS'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Package size={11} /> Logistics
          </button>
          <button
            onClick={() => setActivePayloadTab('COMM_RELAY')}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all flex items-center gap-1 cursor-pointer ${
              activePayloadTab === 'COMM_RELAY'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Radio size={11} /> Comm Relay
          </button>
        </GlassPanel>
      </div>

      {/* ── Center: flight mode + armed badge ── */}
      <div className="top-bar-center flex items-center gap-2.5 pt-1.5 pointer-events-auto">
        {/* Flight Mode Status Badge — Inert/Informational status-only pill */}
        <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-700/60 bg-slate-900/80 text-slate-300 shadow-sm font-mono text-[11px] tracking-wider uppercase font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>{state.mode}</span>
        </div>

        {/* Telemetry Source Badge — data-source transparency */}
        {telemetrySource && (
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border shadow-sm font-mono text-[10px] tracking-wider uppercase font-semibold ${
            telemetrySource.startsWith('SERIAL')
              ? 'border-emerald-600/60 bg-emerald-950/80 text-emerald-300'
              : 'border-blue-600/60 bg-blue-950/80 text-blue-300'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${
              telemetrySource.startsWith('SERIAL') ? 'bg-emerald-400' : 'bg-blue-400'
            } animate-pulse`} />
            <span>SRC: {telemetrySource}</span>
          </div>
        )}

        {/* Arm Status Badge */}
        {state.is_armed ? (
          <div className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400 shadow-sm font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] tracking-wider">ARMED</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 shadow-sm font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            <span className="text-[11px] tracking-wider">DISARMED</span>
          </div>
        )}

        {/* Critical-action ARM/DISARM button — Sprint 2: telemetry-derived state with pending/loading */}
        <button
          id="btn-arm-disarm"
          onClick={() => {
            if (armPending) return;
            const action = state.is_armed ? 'DISARM' : 'ARM';
            if (window.confirm(`⚠️ ${action} the drone motors?\n\nThis is a safety-critical action. Confirm to proceed.`)) {
              state.is_armed ? handleDisarm() : handleArm();
            }
          }}
          disabled={!connected || armPending !== null}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full border shadow-sm transition-all active:scale-95 cursor-pointer font-semibold text-[11px] tracking-wider uppercase disabled:opacity-50 disabled:cursor-not-allowed ${
            armPending !== null
              ? 'border-amber-600 bg-amber-500 text-white animate-pulse'
              : state.is_armed 
                ? 'border-orange-800 bg-orange-600 hover:bg-orange-700 text-white' 
                : 'border-red-850 bg-red-600 hover:bg-red-700 text-white'
          }`}
        >
          {armPending !== null ? (
            <Loader size={11} className="animate-spin" />
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
          )}
          <span>
            {armPending !== null
              ? (armPending === 'ARM' ? '⚡ ARMING...' : '⚡ DISARMING...')
              : (state.is_armed ? '⚡ DISARM DRONE' : '⚡ ARM DRONE')}
          </span>
        </button>
      </div>

      {/* ── Right: theme toggle + clock ──────── */}
      <div className="flex items-center gap-2 pointer-events-auto">
        {/* Day/Night toggle */}
        <button
          onClick={() => setIsDark((v) => !v)}
          className="flex items-center gap-2 px-4 py-3 rounded-xl cursor-pointer shadow-md border border-slate-200 bg-white text-slate-900 transition-transform duration-200 hover:scale-105 active:scale-95 pointer-events-auto dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50 dark:shadow-none"
          title={isDark ? "Switch to Day Mode" : "Switch to Dark Mode"}
        >
          {isDark ? (
            <>
              <Sun size={13} className="text-amber-400 animate-spin-slow" />
              <span className="text-[10px] font-semibold tracking-wider text-slate-400">LIGHT</span>
            </>
          ) : (
            <>
              <Moon size={13} className="text-blue-900" />
              <span className="text-[10px] font-semibold tracking-wider text-slate-500">DARK</span>
            </>
          )}
        </button>

        <GlassPanel className="py-3 px-5 flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`} />
          {connected && rtt !== null && (
            <span className="text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
              {rtt}ms
            </span>
          )}
          <span
            className={`text-xs font-mono font-medium tracking-wider ${textPrimary}`}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {clock}
          </span>
        </GlassPanel>
      </div>
    </div>
  );
}
