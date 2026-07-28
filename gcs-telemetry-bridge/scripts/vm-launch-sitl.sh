#!/usr/bin/env bash
# ============================================================================
# vm-launch-sitl.sh — One-Command SITL + MAVProxy Launch with Auto-Routing
# ============================================================================
# Wraps sim_vehicle.py to automatically inject --out=udp:<gateway>:14550
# so MAVLink packets reach the Mac host across the UTM virtual network.
#
# Usage (on the Ubuntu VM):
#   chmod +x vm-launch-sitl.sh
#   ./vm-launch-sitl.sh                          # defaults
#   ./vm-launch-sitl.sh --port 14550             # custom port
#   ./vm-launch-sitl.sh --vehicle ArduPlane      # different vehicle
#   ./vm-launch-sitl.sh --broadcast              # use broadcast instead of unicast
#
# This script replaces both the manual sim_vehicle.py command and vm-autoroute.sh.
# ============================================================================

set -euo pipefail

# ── Defaults ────────────────────────────────────────────────────────────────
VEHICLE="ArduCopter"
FRAME="gazebo-iris"                          # Empty = SITL built-in physics (no Gazebo needed)
OUT_PORT="14550"
USE_BROADCAST=false
EXTRA_ARGS=""

# ── Parse arguments ─────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
    case "$1" in
        --vehicle|-v)   VEHICLE="$2"; shift 2 ;;
        --frame|-f)     FRAME="$2"; shift 2 ;;
        --port|-p)      OUT_PORT="$2"; shift 2 ;;
        --broadcast)    USE_BROADCAST=true; shift ;;
        --gazebo)       FRAME="gazebo-iris"; shift ;;
        --help|-h)
            echo "Usage: $0 [--vehicle ArduCopter] [--frame gazebo-iris] [--port 14550] [--broadcast] [--gazebo]"
            echo ""
            echo "Options:"
            echo "  --vehicle, -v   ArduPilot vehicle type (default: ArduCopter)"
            echo "  --frame, -f     Vehicle frame (default: none = SITL built-in physics)"
            echo "  --port, -p      UDP output port on Mac host (default: 14550)"
            echo "  --broadcast     Use 255.255.255.255 instead of gateway IP"
            echo "  --gazebo        Shortcut for --frame gazebo-iris (requires Gazebo running)"
            echo ""
            echo "By default, SITL uses its built-in physics engine (no Gazebo required)."
            echo "Use --gazebo only if Gazebo is already running and connected."
            echo ""
            echo "Any additional sim_vehicle.py flags can be appended after --."
            exit 0
            ;;
        --)             shift; EXTRA_ARGS="$*"; break ;;
        *)              echo "Unknown option: $1"; exit 1 ;;
    esac
done

# ── Color output ────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

log()  { echo -e "${CYAN}[vm-launch]${NC} $*"; }
ok()   { echo -e "${GREEN}[vm-launch]${NC} ✅ $*"; }
warn() { echo -e "${YELLOW}[vm-launch]${NC} ⚠️  $*"; }
err()  { echo -e "${RED}[vm-launch]${NC} ❌ $*"; }

# ── Detect Mac host IP (UTM gateway) ───────────────────────────────────────
detect_gateway() {
    local gw
    gw=$(ip route show default 2>/dev/null | awk '/default via/ {print $3; exit}')
    if [[ -n "$gw" ]]; then
        echo "$gw"
        return 0
    fi
    # Fallback: parse /proc/net/route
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

# ── Verify gateway is reachable ────────────────────────────────────────────
verify_host_reachable() {
    local host_ip="$1"
    if ping -c 1 -W 2 "$host_ip" &>/dev/null; then
        return 0
    fi
    return 1
}

# ── Main ───────────────────────────────────────────────────────────────────
main() {
    echo ""
    log "═══════════════════════════════════════════════════════"
    log "  ${BOLD}GCS SITL Launcher — Auto-Routing to Mac Host${NC}"
    log "═══════════════════════════════════════════════════════"
    echo ""

    # Step 1: Determine target IP
    local TARGET_IP
    if [[ "$USE_BROADCAST" == true ]]; then
        TARGET_IP="255.255.255.255"
        ok "Using broadcast mode: ${TARGET_IP}:${OUT_PORT}"
    else
        log "🔍 Detecting Mac host gateway..."
        local attempt=0
        local max_attempts=15
        while [[ $attempt -lt $max_attempts ]]; do
            if TARGET_IP=$(detect_gateway); then
                break
            fi
            attempt=$((attempt + 1))
            warn "Waiting for network... (${attempt}/${max_attempts})"
            sleep 2
        done

        if [[ -z "${TARGET_IP:-}" ]]; then
            err "Could not detect gateway. Is the network connected?"
            err "Fallback: use --broadcast flag"
            exit 1
        fi

        ok "Host gateway detected: ${TARGET_IP}"

        # Verify connectivity
        log "🔍 Verifying host reachability..."
        if verify_host_reachable "$TARGET_IP"; then
            ok "Host ${TARGET_IP} is reachable (ping OK)"
        else
            warn "Host ${TARGET_IP} did not respond to ping (may still work — some hosts block ICMP)"
        fi
    fi

    # Step 2: Build the command
    local OUT_FLAG="--out=udp:${TARGET_IP}:${OUT_PORT}"

    echo ""
    log "📋 Launch configuration:"
    log "   Vehicle:    ${VEHICLE}"
    log "   Frame:      ${FRAME:-built-in SITL physics (no Gazebo)}"
    log "   MAVProxy:   --out=udp:${TARGET_IP}:${OUT_PORT}"
    log "   Console:    enabled (--console)"
    if [[ -n "$EXTRA_ARGS" ]]; then
        log "   Extra args: ${EXTRA_ARGS}"
    fi
    echo ""

    # Step 3: Launch sim_vehicle.py
    # The --out flag is passed through to MAVProxy, creating an additional
    # UDP output stream alongside the default console. This does NOT replace
    # the internal 127.0.0.1:14550 — it ADDS a new output target.
    local FRAME_FLAG=""
    if [[ -n "$FRAME" ]]; then
        FRAME_FLAG="-f ${FRAME}"
    fi
    local CMD="sim_vehicle.py -v ${VEHICLE} ${FRAME_FLAG} --console ${OUT_FLAG}"
    if [[ -n "$EXTRA_ARGS" ]]; then
        CMD="${CMD} ${EXTRA_ARGS}"
    fi

    ok "🚀 Launching SITL..."
    log "   ${CMD}"
    echo ""
    log "─────────────────────────────────────────────────────"
    log "  MAVLink UDP stream → ${TARGET_IP}:${OUT_PORT}"
    log "  Your Node.js bridge should auto-discover this."
    log "─────────────────────────────────────────────────────"
    echo ""

    # Execute — replaces this shell with sim_vehicle.py
    exec ${CMD}
}

main "$@"
