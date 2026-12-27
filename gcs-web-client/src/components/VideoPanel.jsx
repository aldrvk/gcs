/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  VideoPanel — WHEP WebRTC live video from MediaMTX
 *  Mounts inside SarOverlay's existing video container.
 *  All connection URLs read from VITE_VIDEO_* env vars.
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

import { useState, useEffect, useRef } from "react";
import { Video } from "lucide-react";

const RECONNECT_DELAY = 3000;
const ICE_GATHER_TIMEOUT = 3000;

export default function VideoPanel() {
  const videoRef = useRef(null);
  const pcRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const mountedRef = useRef(false);
  const sessionUrlRef = useRef(null);          // WHEP session URL for teardown
  const [status, setStatus] = useState("CONNECTING"); // CONNECTING | LIVE | ERROR

  /* ── Build WHEP URL from env ────────────────────── */
  const host = import.meta.env.VITE_VIDEO_BRIDGE_HOST || "localhost";
  const port = import.meta.env.VITE_VIDEO_BRIDGE_WEBRTC_PORT || "8889";
  const streamPath = import.meta.env.VITE_VIDEO_STREAM_PATH || "devvideo0";
  const whepUrl = `http://${host}:${port}/${streamPath}/whep`;

  useEffect(() => {
    mountedRef.current = true;

    /* ── Teardown helper ─────────────────────────── */
    const cleanup = () => {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      // Best-effort WHEP session teardown (fire-and-forget)
      if (sessionUrlRef.current) {
        fetch(sessionUrlRef.current, { method: "DELETE" }).catch(() => {});
        sessionUrlRef.current = null;
      }
    };

    /* ── Reconnect scheduler ─────────────────────── */
    const scheduleReconnect = () => {
      if (!mountedRef.current) return;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY);
    };

    /* ── WHEP Connection Flow ────────────────────── */
    async function connect() {
      cleanup();
      if (!mountedRef.current) return;
      setStatus("CONNECTING");

      try {
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });
        pcRef.current = pc;

        // Receive-only transceivers for video + audio
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });

        pc.ontrack = (evt) => {
          if (videoRef.current && evt.streams && evt.streams[0]) {
            videoRef.current.srcObject = evt.streams[0];
          }
        };

        // Track ICE connection state for auto-reconnect
        pc.oniceconnectionstatechange = () => {
          const s = pc.iceConnectionState;
          if (s === "connected" || s === "completed") {
            if (mountedRef.current) setStatus("LIVE");
          } else if (s === "disconnected" || s === "failed" || s === "closed") {
            if (mountedRef.current) {
              setStatus("ERROR");
              scheduleReconnect();
            }
          }
        };

        // Create and set local SDP offer
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // Wait for ICE gathering to complete (or timeout)
        await new Promise((resolve) => {
          if (pc.iceGatheringState === "complete") {
            resolve();
            return;
          }
          const onGatheringChange = () => {
            if (pc.iceGatheringState === "complete") {
              pc.removeEventListener("icegatheringstatechange", onGatheringChange);
              resolve();
            }
          };
          pc.addEventListener("icegatheringstatechange", onGatheringChange);
          setTimeout(() => {
            pc.removeEventListener("icegatheringstatechange", onGatheringChange);
            resolve();
          }, ICE_GATHER_TIMEOUT);
        });

        // POST SDP offer to MediaMTX WHEP endpoint
        const resp = await fetch(whepUrl, {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          body: pc.localDescription.sdp,
        });

        if (!resp.ok) {
          throw new Error(`WHEP POST failed: HTTP ${resp.status}`);
        }

        // Store session URL for teardown (Location header from 201)
        const location = resp.headers.get("Location");
        if (location) {
          // Location may be relative or absolute
          sessionUrlRef.current = location.startsWith("http")
            ? location
            : `http://${host}:${port}${location}`;
        }

        // Apply remote SDP answer
        const answerSdp = await resp.text();
        await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });

      } catch (err) {
        console.warn("[VideoPanel] WHEP connection error:", err.message || err);
        if (mountedRef.current) {
          setStatus("ERROR");
          scheduleReconnect();
        }
      }
    }

    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      cleanup();
    };
  }, []); // env vars are compile-time constants in Vite — stable across renders

  return (
    <>
      {/* Native <video> element filling the parent container */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover z-0"
      />

      {/* Connection status overlay (hidden when LIVE) */}
      {status !== "LIVE" && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 z-[1]">
          <div className="text-center flex flex-col items-center gap-2">
            <Video
              size={20}
              className={status === "CONNECTING" ? "text-amber-400 animate-pulse" : "text-red-400"}
            />
            <span
              className={`text-[10px] font-mono font-bold tracking-wider ${
                status === "CONNECTING" ? "text-amber-400 animate-pulse" : "text-red-400"
              }`}
            >
              {status === "CONNECTING"
                ? "CONNECTING TO VIDEO STREAM..."
                : "VIDEO STREAM LOST — RECONNECTING..."}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
