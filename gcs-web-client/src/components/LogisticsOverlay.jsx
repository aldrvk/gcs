/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Logistics Module View Overlay (sistem-uav-modular.md)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { Package, Lock } from "lucide-react";
import GlassPanel from "./GlassPanel";

export default function LogisticsOverlay({
  cargoWeightKg,
  setCargoWeightKg,
  cargoHatchArmed,
  setCargoHatchArmed,
  sendCommand,
  textPrimary,
  textSecondary,
}) {
  return (
    <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex gap-3 w-[720px] animate-fade-in-up">
      {/* Cargo Bay Status */}
      <GlassPanel className="flex-1 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <Package size={15} className="text-amber-500" />
            <span className={`text-xs font-bold uppercase tracking-wider ${textPrimary}`}>Cargo Bay Pod Status</span>
          </div>
          <span className="text-[9px] font-mono font-bold text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
            PAYLOAD LOADED
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col gap-1">
            <span className="text-[9px] font-bold text-slate-500 uppercase">Hatch Mechanism</span>
            <span className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">CLOSED / SECURED</span>
            <span className="text-[9.5px] font-mono text-slate-400">Servo Pin 9 (PWM 1000us)</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold text-slate-500 uppercase">Payload Weight</span>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="10.0"
                value={cargoWeightKg}
                onChange={(e) => setCargoWeightKg(parseFloat(e.target.value) || 0)}
                className="w-16 px-1 py-0.5 text-xs font-mono text-right bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
              />
            </div>
            <span className="text-base font-bold font-mono text-slate-800 dark:text-slate-200">{cargoWeightKg.toFixed(2)} KG</span>
            <span className="text-[9.5px] font-mono text-slate-400">Operator Configured Payload</span>
          </div>
        </div>
      </GlassPanel>

      {/* 2-Step Confirmation Cargo Hatch Actuator */}
      <GlassPanel className="w-[320px] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800 pb-2">
          <span className={`text-xs font-bold uppercase tracking-wider ${textPrimary}`}>Hatch Actuation (2-Step)</span>
          <Lock size={13} className="text-amber-500" />
        </div>
        <div className="flex flex-col gap-2">
          {!cargoHatchArmed ? (
            <button
              onClick={() => setCargoHatchArmed(true)}
              className="w-full py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/20 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Lock size={13} />
              <span>STEP 1: ARM HATCH RELEASE</span>
            </button>
          ) : (
            <div className="flex flex-col gap-2 animate-fade-in">
              <button
                onClick={() => {
                  sendCommand({ action: 'LOGISTICS_DROP', servo: 9, pwm: 1900 });
                  setCargoHatchArmed(false);
                }}
                className="w-full py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/30 animate-pulse transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Package size={13} />
                <span>STEP 2: TRIGGER CARGO DROP NOW!</span>
              </button>
              <button
                onClick={() => setCargoHatchArmed(false)}
                className="w-full py-1.5 rounded-lg text-[10px] font-bold text-slate-500 hover:text-slate-300 border border-slate-700 cursor-pointer"
              >
                CANCEL RELEASE
              </button>
            </div>
          )}
          <p className="text-[9.5px] font-mono text-slate-500 dark:text-slate-400 text-center leading-relaxed">
            Requires 2-step confirmation to prevent accidental in-flight payload release.
          </p>
        </div>
      </GlassPanel>
    </div>
  );
}
