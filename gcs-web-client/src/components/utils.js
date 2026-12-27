/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Shared helpers & constants for GCS Dashboard components
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// Battery voltage linear derivation: 0% = 14.0V, 100% = 16.8V
export const BAT_V_MIN = 14.0;
export const BAT_V_MAX = 16.8;
export const deriveBatVoltage = (pct) =>
  BAT_V_MIN + (pct / 100) * (BAT_V_MAX - BAT_V_MIN);

export function headingToCardinal(hdg) {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(hdg / 45) % 8];
}

export function formatFixType(fixType) {
  switch (fixType) {
    case 0:
    case 1: return "No Fix";
    case 2: return "2D Fix";
    case 3: return "3D Fix";
    case 4: return "DGPS";
    case 5: return "RTK Float";
    case 6: return "RTK Fixed";
    case 7: return "Static";
    case 8: return "PPP";
    default: return "No Fix";
  }
}

export function formatCoord(v, isLat) {
  const d = isLat ? (v >= 0 ? "N" : "S") : v >= 0 ? "E" : "W";
  return `${Math.abs(v).toFixed(6)}° ${d}`;
}
