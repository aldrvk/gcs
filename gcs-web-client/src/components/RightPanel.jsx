/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Right Panel — System health + Flight Controls
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import {
  Zap,
  Battery,
  Radio,
  Compass,
  Lock,
  CheckCircle2,
  Target,
  Play,
  MapPin,
  ChevronUp,
  RotateCcw,
  Power,
} from "lucide-react";
import GlassPanel from "./GlassPanel";
import SignalBars from "./SignalBars";
import { deriveBatVoltage } from "./utils";

export default function RightPanel({
  sys,
  connected,
  dataStateMode,
  dataStateIsArmed,
  currentModeInfo,
  commandPending,
  handleSetMode,
  setShowTakeoffModal,
  textPrimary,
  textSecondary,
}) {
  return (
    <div className="side-panel-right absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-3 pointer-events-auto">

      {/* ── System & Telemetry Link Health (Compact Unified Card) ── */}
      <GlassPanel className="w-[240px] p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-1.5">
          <div className="flex items-center gap-1.5">
            <Zap size={13} className="text-emerald-500" />
            <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>System Health</span>
          </div>
          <span className="text-[9px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
            LINK OK
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          {/* Battery Status */}
          <div className="flex flex-col items-center justify-center p-2 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200/50 dark:border-slate-800">
            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              <Battery size={11} /> Battery
            </div>
            {sys.bat_pct < 0 ? (
              <>
                <span className="text-xs font-bold font-mono text-amber-600 dark:text-amber-400 mt-1">
                  NO BATTERY
                </span>
                <span className="text-[9.5px] font-mono text-slate-400 dark:text-slate-500">
                  N/A
                </span>
              </>
            ) : (
              <>
                <span className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {Math.round(sys.bat_pct)}%
                </span>
                <span className="text-[9.5px] font-mono text-slate-500 dark:text-slate-400">
                  {sys.bat_vol > 0 ? sys.bat_vol.toFixed(2) : deriveBatVoltage(sys.bat_pct).toFixed(2)}V
                </span>
              </>
            )}
          </div>

          {/* WebSocket Telemetry Data Link */}
          <div className="flex flex-col items-center justify-center p-2 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200/50 dark:border-slate-800">
            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              <Radio size={11} /> WS Link
            </div>
            <SignalBars strength={connected ? 100 : 0} />
            <span className="text-xs font-bold font-mono text-slate-800 dark:text-slate-200 mt-1">
              {connected ? '100%' : '0%'}
            </span>
          </div>
        </div>
      </GlassPanel>

      {/* ── Flight Control & Mode Status Panel ──────────────── */}
      <GlassPanel className="w-[240px] p-3 flex flex-col gap-2.5">
        {/* Panel Header */}
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-1.5">
            <Compass size={13} className="text-blue-500 dark:text-blue-400" />
            <span className={`text-[10px] font-semibold uppercase tracking-wider ${textSecondary}`}>Flight Mode</span>
          </div>
          <span
            className={`text-[8.5px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase shrink-0 ${currentModeInfo.color}`}
            title="MAVLink Mode Category: AUTO (Autonomous Navigation) / POSHOLD (GPS Hold) / MANUAL (RC Stick Control)"
          >
            {currentModeInfo.category}
          </span>
        </div>

        {/* Active Flight Mode Card — Bug #2 Fix */}
        <div className={`p-2.5 rounded-lg border flex flex-col gap-1.5 transition-all ${currentModeInfo.color}`}>
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5 min-w-0">
            <span className="text-xs font-bold font-mono tracking-wider uppercase truncate min-w-0">{dataStateMode || "---"}</span>
            {currentModeInfo.isReadOnly ? (
              <span className="text-[8.5px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono flex items-center gap-1 font-bold shrink-0 border border-amber-500/30" title="Read-Only Mode — Requires physical RC transmitter stick input">
                <Lock size={9} /> RC ONLY
              </span>
            ) : (
              <span className="text-[8.5px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono flex items-center gap-1 font-bold shrink-0 border border-emerald-500/30">
                <CheckCircle2 size={9} /> GCS ACTIVE
              </span>
            )}
          </div>
          <p className="text-[9.5px] leading-relaxed text-slate-600 dark:text-slate-300 font-medium m-0 pt-0.5">
            {currentModeInfo.desc}
          </p>
        </div>

        {/* Mode Action Buttons — Distinct visual styles for active mode vs primary TAKEOFF */}
        {(() => {
          const armBlockingModes = ['RTL', 'LAND', 'AUTO'];
          const takeoffAvailable = connected && !dataStateIsArmed && !armBlockingModes.includes(dataStateMode);
          return (
            <div className="grid grid-cols-2 gap-1.5">
              {/* TAKEOFF — Primary Action Button */}
              <button
                id="btn-takeoff"
                onClick={() => setShowTakeoffModal(true)}
                disabled={!takeoffAvailable}
                className={`cmd-btn ${takeoffAvailable ? 'cmd-btn-primary' : 'cmd-btn-default opacity-40 cursor-not-allowed'}`}
                title={takeoffAvailable ? "Initiate Takeoff — available when disarmed in GUIDED/LOITER mode" : "Takeoff unavailable — vehicle is armed or in an arm-blocking mode (RTL/LAND/AUTO)"}
              >
                <ChevronUp size={13} />
                <span>TAKEOFF</span>
              </button>

              {/* GUIDED — Mode Selector */}
              <button
                id="btn-guided"
                onClick={() => handleSetMode("GUIDED")}
                disabled={!connected || commandPending === 'SET_MODE'}
                className={`cmd-btn ${
                  dataStateMode === 'GUIDED'
                    ? 'bg-emerald-600 hover:bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-400/60 font-bold'
                    : 'cmd-btn-default'
                }`}
                title="Switch to GUIDED mode (Autonomous waypoint navigation)"
              >
                {dataStateMode === 'GUIDED' ? <CheckCircle2 size={13} className="text-white" /> : <Target size={13} />}
                <span>GUIDED</span>
              </button>

              {/* AUTO — Mode Selector */}
              <button
                id="btn-auto"
                onClick={() => handleSetMode("AUTO")}
                disabled={!connected || commandPending === 'SET_MODE'}
                className={`cmd-btn ${
                  dataStateMode === 'AUTO'
                    ? 'bg-indigo-600 hover:bg-indigo-600 text-white border-indigo-500 shadow-md ring-2 ring-indigo-400/60 font-bold'
                    : 'cmd-btn-default'
                }`}
                title="Switch to AUTO mode (Follow mission waypoints)"
              >
                {dataStateMode === 'AUTO' ? <CheckCircle2 size={13} className="text-white" /> : <Play size={13} />}
                <span>AUTO</span>
              </button>

              {/* LOITER — Mode Selector */}
              <button
                id="btn-loiter"
                onClick={() => {
                  if (dataStateIsArmed && dataStateMode === 'AUTO') {
                    if (window.confirm("⚠️ PAUSE MISSION & ENTER LOITER MODE?\n\nThis will pause the current autonomous mission and hold 3D position at current altitude.\n\n⚠️ IMPORTANT SAFETY NOTICE:\nEnsure your physical RC Throttle stick is set to CENTER (50%) to prevent unwanted altitude loss/descent.")) {
                      handleSetMode("LOITER");
                    }
                  } else {
                    handleSetMode("LOITER");
                  }
                }}
                disabled={!connected || commandPending === 'SET_MODE'}
                className={`cmd-btn ${
                  dataStateMode === 'LOITER'
                    ? 'bg-cyan-600 hover:bg-cyan-600 text-white border-cyan-500 shadow-md ring-2 ring-cyan-400/60 font-bold'
                    : 'cmd-btn-default'
                }`}
                title="Switch to LOITER mode (Automatic 3D GPS position hold at current altitude)"
              >
                {dataStateMode === 'LOITER' ? <CheckCircle2 size={13} className="text-white" /> : <MapPin size={13} />}
                <span>LOITER</span>
              </button>

              {/* RTL — full width safety action */}
              <button
                id="btn-rtl"
                onClick={() => {
                  if (window.confirm("⚠️ RETURN TO LAUNCH?\n\nThe drone will fly back to its launch point. Confirm?")) {
                    handleSetMode("RTL");
                  }
                }}
                disabled={!connected || commandPending === 'SET_MODE'}
                className="cmd-btn cmd-btn-danger col-span-2"
                title="Return To Launch point"
              >
                <RotateCcw size={13} />
                <span>RETURN TO LAUNCH</span>
              </button>

              {/* LAND — full width safety action */}
              <button
                id="btn-land"
                onClick={() => {
                  if (window.confirm("⚠️ LAND NOW?\n\nThe drone will descend and land at its current position. Confirm?")) {
                    handleSetMode("LAND");
                  }
                }}
                disabled={!connected || commandPending === 'SET_MODE'}
                className="cmd-btn cmd-btn-warning col-span-2"
                title="Land immediately at current position"
              >
                <Power size={13} />
                <span>LAND NOW</span>
              </button>
            </div>
          );
        })()}

        {/* Design #7 Fix: Manual Mode Reference Badges (READ ONLY) */}
        <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800 flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 text-slate-400" title="These manual-assist modes require physical RC transmitter stick input and are read-only in GCS.">
            <Lock size={10} className="shrink-0" />
            <span className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
              RC Manual Modes (Read-Only)
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="text-[8.5px] font-mono px-1.5 py-0.5 rounded bg-slate-800/50 text-slate-400 border border-slate-700/50" title="STABILIZE — Manual self-leveling. Requires physical RC transmitter.">
              STABILIZE
            </span>
            <span className="text-[8.5px] font-mono px-1.5 py-0.5 rounded bg-slate-800/50 text-slate-400 border border-slate-700/50" title="ALT_HOLD — Altitude hold with manual roll/pitch. Requires physical RC transmitter.">
              ALT_HOLD
            </span>
            <span className="text-[8.5px] font-mono px-1.5 py-0.5 rounded bg-slate-800/50 text-slate-400 border border-slate-700/50" title="ACRO / SPORT — Manual rate control. Requires physical RC transmitter.">
              ACRO / SPORT
            </span>
          </div>
        </div>
      </GlassPanel>
    </div>
  );
}
