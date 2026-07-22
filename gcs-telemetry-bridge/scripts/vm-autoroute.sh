#!/usr/bin/env bash
# ============================================================================
# vm-autoroute.sh — Dynamic MAVProxy Auto-Routing for UTM Ubuntu Guest
# ============================================================================
# Automatically detects the Mac host IP (UTM virtual gateway) and starts
# MAVProxy with dynamic UDP output routing. No hardcoded IPs required.
#
# Usage:
#   chmod +x scripts/vm-autoroute.sh
#   ./scripts/vm-autoroute.sh [--sitl-port 5760] [--out-port 14550]
#
# This script:
#   1. Auto-detects the default gateway IP (= Mac host in UTM Shared Network)
#   2. Starts MAVProxy connecting to local SITL and outputting to the host
#   3. Monitors for network changes and restarts output if gateway changes
# ============================================================================

set -euo pipefail

# ── Configuration ───────────────────────────────────────────────────────────
SITL_PORT="${1:-5760}"        # Local SITL TCP port
OUT_PORT="${2:-14550}"        # Target UDP port on the Mac host
POLL_INTERVAL=10              # Seconds between gateway checks
MAX_RETRIES=30                # Max retries waiting for gateway
RETRY_DELAY=2                 # Seconds between retries

# ── Color output ────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

log()  { echo -e "${CYAN}[vm-autoroute]${NC} $*"; }
ok()   { echo -e "${GREEN}[vm-autoroute]${NC} ✅ $*"; }
warn() { echo -e "${YELLOW}[vm-autoroute]${NC} ⚠️  $*"; }
err()  { echo -e "${RED}[vm-autoroute]${NC} ❌ $*"; }

# ── Detect default gateway (Mac host in UTM Shared Network) ────────────────
detect_gateway() {
    # Method 1: ip route (most reliable on Linux)
    local gw
    gw=$(ip route show default 2>/dev/null | awk '/default via/ {print $3; exit}')
    if [[ -n "$gw" ]]; then
        echo "$gw"
        return 0
    fi

    # Method 2: Parse /proc/net/route for default route
    gw=$(awk '$2 == "00000000" {
        split($3, a, "");
        printf "%d.%d.%d.%d",
            strtonum("0x"a[7]a[8]),
            strtonum("0x"a[5]a[6]),
            strtonum("0x"a[3]a[4]),
            strtonum("0x"a[1]a[2]);
        exit
    }' /proc/net/route 2>/dev/null)
    if [[ -n "$gw" ]]; then
        echo "$gw"
        return 0
    fi

    return 1
}

# ── Wait for gateway to become available ───────────────────────────────────
wait_for_gateway() {
    local attempt=0
    while [[ $attempt -lt $MAX_RETRIES ]]; do
        local gw
        if gw=$(detect_gateway); then
            echo "$gw"
            return 0
        fi
        attempt=$((attempt + 1))
        warn "Waiting for network gateway... (attempt ${attempt}/${MAX_RETRIES})"
        sleep "$RETRY_DELAY"
    done
    err "Could not detect gateway after ${MAX_RETRIES} attempts"
    return 1
}

# ── Verify SITL is running ─────────────────────────────────────────────────
check_sitl() {
    if command -v ss &>/dev/null; then
        ss -tlnp 2>/dev/null | grep -q ":${SITL_PORT}" && return 0
    elif command -v netstat &>/dev/null; then
        netstat -tlnp 2>/dev/null | grep -q ":${SITL_PORT}" && return 0
    fi
    # Also try direct TCP connection test
    timeout 2 bash -c "echo > /dev/tcp/127.0.0.1/${SITL_PORT}" 2>/dev/null && return 0
    return 1
}

# ── Main ───────────────────────────────────────────────────────────────────
main() {
    log "═══════════════════════════════════════════════════════"
    log "  GCS Auto-Route — Dynamic MAVProxy Launcher"
    log "═══════════════════════════════════════════════════════"
    log "SITL port: ${SITL_PORT} | Output port: ${OUT_PORT}"
    log ""

    # Step 1: Detect host gateway
    log "🔍 Detecting Mac host gateway..."
    local HOST_IP
    HOST_IP=$(wait_for_gateway) || exit 1
    ok "Host gateway detected: ${HOST_IP}"

    # Step 2: Check if SITL is running
    log "🔍 Checking SITL on port ${SITL_PORT}..."
    local sitl_wait=0
    while ! check_sitl; do
        sitl_wait=$((sitl_wait + 1))
        if [[ $sitl_wait -gt 60 ]]; then
            err "SITL not detected on port ${SITL_PORT} after 60s. Is sim_vehicle.py running?"
            exit 1
        fi
        warn "SITL not yet available on port ${SITL_PORT}... (${sitl_wait}s)"
        sleep 2
    done
    ok "SITL detected on port ${SITL_PORT}"

    # Step 3: Build MAVProxy command
    local MAVPROXY_CMD="mavproxy.py \
        --master=tcp:127.0.0.1:${SITL_PORT} \
        --out=udp:${HOST_IP}:${OUT_PORT}"

    log ""
    log "🚀 Starting MAVProxy:"
    log "   ${MAVPROXY_CMD}"
    log ""

    # Step 4: Start MAVProxy in background and monitor gateway
    ${MAVPROXY_CMD} &
    local MAVPROXY_PID=$!
    ok "MAVProxy started (PID: ${MAVPROXY_PID})"

    # Step 5: Gateway watchdog — restart MAVProxy if host IP changes
    trap "log 'Shutting down...'; kill ${MAVPROXY_PID} 2>/dev/null; exit 0" SIGINT SIGTERM

    while kill -0 "${MAVPROXY_PID}" 2>/dev/null; do
        sleep "${POLL_INTERVAL}"

        local CURRENT_GW
        CURRENT_GW=$(detect_gateway 2>/dev/null || echo "")

        if [[ -n "$CURRENT_GW" && "$CURRENT_GW" != "$HOST_IP" ]]; then
            warn "Gateway changed: ${HOST_IP} → ${CURRENT_GW}"
            warn "Restarting MAVProxy with new target..."
            kill "${MAVPROXY_PID}" 2>/dev/null
            wait "${MAVPROXY_PID}" 2>/dev/null || true

            HOST_IP="$CURRENT_GW"
            MAVPROXY_CMD="mavproxy.py \
                --master=tcp:127.0.0.1:${SITL_PORT} \
                --out=udp:${HOST_IP}:${OUT_PORT}"

            ${MAVPROXY_CMD} &
            MAVPROXY_PID=$!
            ok "MAVProxy restarted → ${HOST_IP}:${OUT_PORT} (PID: ${MAVPROXY_PID})"
        fi
    done

    warn "MAVProxy process exited. Shutting down watchdog."
}

main "$@"
