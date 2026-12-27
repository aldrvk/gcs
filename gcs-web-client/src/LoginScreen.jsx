import { useState, useRef, useEffect } from "react";

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Sprint 4: LoginScreen — JWT Authentication Gate
 *  Military-themed PIN login screen that issues JWTs
 *  via the backend /api/login endpoint.
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

const API_BASE = `http://${window.location.hostname}:8080`;

export default function LoginScreen({ onAuthenticated }) {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [shake, setShake] = useState(false);
  const inputRef = useRef(null);

  // Auto-focus the PIN input on mount
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(t);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!pin.trim() || loading) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Authentication failed");
      }

      const { token } = await res.json();
      localStorage.setItem("gcs_jwt", token);
      onAuthenticated(token);
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Bridge unreachable — check server"
          : err.message
      );
      setShake(true);
      setTimeout(() => setShake(false), 600);
      setPin("");
      inputRef.current?.focus();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen">
      {/* Animated background grid lines */}
      <div className="login-grid" />

      {/* Scanline overlay */}
      <div className="login-scanline" />

      <form
        className={`login-card ${shake ? "login-shake" : ""}`}
        onSubmit={handleSubmit}
        autoComplete="off"
      >
        {/* ── Shield icon ───────────────────────────── */}
        <div className="login-icon-ring">
          <svg
            viewBox="0 0 24 24"
            width="32"
            height="32"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </div>

        {/* ── Header ────────────────────────────────── */}
        <div className="login-header">
          <p className="login-label">SECURE ACCESS</p>
          <h1 className="login-title">GCS AUTHENTICATION</h1>
          <p className="login-subtitle">
            Enter operator PIN to access the Ground Control Station.
            Unauthorized access is prohibited.
          </p>
        </div>

        {/* ── PIN Input ─────────────────────────────── */}
        <div className="login-input-group">
          <label className="login-input-label" htmlFor="pin-input">
            OPERATOR PIN
          </label>
          <input
            ref={inputRef}
            id="pin-input"
            className="login-pin-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={16}
            placeholder="• • • • • •"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            disabled={loading}
            autoComplete="off"
          />
        </div>

        {/* ── Error ─────────────────────────────────── */}
        {error && (
          <div className="login-error">
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        {/* ── Submit Button ─────────────────────────── */}
        <button
          type="submit"
          className="login-btn"
          disabled={loading || !pin.trim()}
        >
          {loading ? (
            <span className="login-btn-loading">
              <svg
                className="login-spinner"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <circle cx="12" cy="12" r="10" opacity="0.25" />
                <path d="M12 2a10 10 0 0 1 10 10" />
              </svg>
              AUTHENTICATING...
            </span>
          ) : (
            "AUTHENTICATE"
          )}
        </button>

        {/* ── Footer ────────────────────────────────── */}
        <div className="login-footer">
          <span className="login-footer-dot" />
          <span>
            BRIDGE: {window.location.hostname}:8080
          </span>
        </div>
      </form>
    </div>
  );
}
