/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  COMPONENT: Compass Rose (60 FPS Zero-Delay Smooth)
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { useState, useEffect, useRef } from "react";
import { Navigation2 } from "lucide-react";

export default function CompassRose({ heading }) {
  const targetHeadingRef = useRef(typeof heading === "number" && !isNaN(heading) ? heading : 0);
  const currentAngleRef = useRef(typeof heading === "number" && !isNaN(heading) ? heading : 0);
  const [displayAngle, setDisplayAngle] = useState(typeof heading === "number" && !isNaN(heading) ? heading : 0);

  useEffect(() => {
    targetHeadingRef.current = typeof heading === "number" && !isNaN(heading) ? heading : 0;
  }, [heading]);

  useEffect(() => {
    let animId;
    const updateLoop = () => {
      const target = targetHeadingRef.current;
      const current = currentAngleRef.current;
      
      const currentNorm = ((current % 360) + 360) % 360;
      let diff = target - currentNorm;
      diff = ((diff + 540) % 360) - 180;

      if (Math.abs(diff) > 0.01) {
        currentAngleRef.current += diff * 0.28;
        setDisplayAngle(currentAngleRef.current);
      } else if (currentAngleRef.current !== target) {
        currentAngleRef.current = target;
        setDisplayAngle(target);
      }

      animId = requestAnimationFrame(updateLoop);
    };

    animId = requestAnimationFrame(updateLoop);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <div className="relative w-[76px] h-[76px] flex items-center justify-center">
      <div
        className="absolute inset-0 rounded-full border border-slate-200 dark:border-slate-800"
      />
      {["N", "E", "S", "W"].map((d, i) => {
        const a = i * 90;
        const rad = ((a - 90) * Math.PI) / 180;
        const x = 38 + 27 * Math.cos(rad);
        const y = 38 + 27 * Math.sin(rad);
        return (
          <span
            key={d}
            className={`absolute text-[9px] font-semibold tracking-wider ${
              d === "N" ? "text-red-650 dark:text-red-500" : "text-slate-500 dark:text-slate-400"
            }`}
            style={{
              left: `${x}px`, top: `${y}px`,
              transform: "translate(-50%,-50%)",
            }}
          >
            {d}
          </span>
        );
      })}
      <div
        className="absolute inset-0 flex items-center justify-center will-change-transform"
        style={{ transform: `rotate(${displayAngle}deg)` }}
      >
        <Navigation2
          size={16}
          className="text-blue-600 dark:text-sky-400 drop-shadow-[0_0_4px_rgba(56,189,248,0.4)]"
          fill="rgba(37,99,235,0.1)"
        />
      </div>
    </div>
  );
}
