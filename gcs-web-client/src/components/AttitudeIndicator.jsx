/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  AttitudeIndicator — SVG Artificial Horizon
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { useState, useEffect, useRef } from "react";

export default function AttitudeIndicator({ pitch = 0, roll = 0, climb = 0, textSecondary = "" }) {
  // Target values from telemetry props
  const targetPitchRef = useRef(typeof pitch === "number" && !isNaN(pitch) ? pitch : 0);
  const targetRollRef = useRef(typeof roll === "number" && !isNaN(roll) ? roll : 0);

  // Current interpolated values rendered at 60 FPS
  const currentPitchRef = useRef(targetPitchRef.current);
  const currentRollRef = useRef(targetRollRef.current);

  const [displayAttitude, setDisplayAttitude] = useState({
    pitch: targetPitchRef.current,
    roll: targetRollRef.current,
  });

  // Keep target refs synchronized with latest props
  useEffect(() => {
    targetPitchRef.current = typeof pitch === "number" && !isNaN(pitch) ? pitch : 0;
    targetRollRef.current = typeof roll === "number" && !isNaN(roll) ? roll : 0;
  }, [pitch, roll]);

  // Dedicated 60 FPS Animation Loop
  useEffect(() => {
    let animId;
    const updateLoop = () => {
      const tPitch = targetPitchRef.current;
      const tRoll = targetRollRef.current;
      const cPitch = currentPitchRef.current;
      const cRoll = currentRollRef.current;

      const pitchDiff = tPitch - cPitch;
      // Shortest angular distance for roll (-180 to +180)
      const cRollNorm = ((cRoll % 360) + 360) % 360;
      let rollDiff = tRoll - cRollNorm;
      rollDiff = ((rollDiff + 540) % 360) - 180;

      let changed = false;
      let newPitch = cPitch;
      let newRoll = cRoll;

      // Snappy zero-delay LERP factor (0.28)
      if (Math.abs(pitchDiff) > 0.01) {
        newPitch += pitchDiff * 0.28;
        changed = true;
      } else {
        newPitch = tPitch;
      }

      if (Math.abs(rollDiff) > 0.01) {
        newRoll += rollDiff * 0.28;
        changed = true;
      } else {
        newRoll = tRoll;
      }

      if (changed) {
        currentPitchRef.current = newPitch;
        currentRollRef.current = newRoll;
        setDisplayAttitude({ pitch: newPitch, roll: newRoll });
      }

      animId = requestAnimationFrame(updateLoop);
    };

    animId = requestAnimationFrame(updateLoop);
    return () => cancelAnimationFrame(animId);
  }, []);

  const pitchY = Math.max(-35, Math.min(35, displayAttitude.pitch * 1.5));

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-[100px] h-[100px] rounded-full overflow-hidden border-2 border-slate-700/60 shadow-inner bg-slate-900 will-change-transform">
        <svg viewBox="0 0 100 100" className="w-full h-full">
          {/* Rotating Sky/Ground Group */}
          <g transform={`rotate(${-displayAttitude.roll}, 50, 50)`}>
            <g transform={`translate(0, ${pitchY})`}>
              {/* Sky background */}
              <rect x="-50" y="-100" width="200" height="150" fill="#0284c7" />
              {/* Ground background */}
              <rect x="-50" y="50" width="200" height="150" fill="#b45309" />
              {/* Horizon line */}
              <line x1="-50" y1="50" x2="150" y2="50" stroke="#ffffff" strokeWidth="1.5" />
              {/* Pitch Ladder Marks */}
              <line x1="35" y1="35" x2="65" y2="35" stroke="#ffffff" strokeWidth="1" strokeDasharray="3 2" />
              <line x1="40" y1="20" x2="60" y2="20" stroke="#ffffff" strokeWidth="1" />
              <line x1="35" y1="65" x2="65" y2="65" stroke="#ffffff" strokeWidth="1" strokeDasharray="3 2" />
              <line x1="40" y1="80" x2="60" y2="80" stroke="#ffffff" strokeWidth="1" />
            </g>
          </g>

          {/* Fixed Aircraft Crosshair Reticle */}
          <line x1="20" y1="50" x2="38" y2="50" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="62" y1="50" x2="80" y2="50" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="50" cy="50" r="2" fill="#facc15" />
          
          {/* Bezel Tick */}
          <circle cx="50" cy="50" r="47" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Numeric Readouts: Pitch, Roll, Climb Rate */}
      <div className="flex items-center justify-between w-full text-[10px] font-mono px-1">
        <span className={textSecondary}>P: <strong className="text-slate-200">{displayAttitude.pitch.toFixed(1)}°</strong></span>
        <span className={textSecondary}>R: <strong className="text-slate-200">{displayAttitude.roll.toFixed(1)}°</strong></span>
        <span className={textSecondary}>C: <strong className={climb > 0.2 ? "text-emerald-400" : climb < -0.2 ? "text-amber-400" : "text-slate-200"}>{climb > 0 ? `+${climb.toFixed(1)}` : climb.toFixed(1)}</strong></span>
      </div>
    </div>
  );
}
