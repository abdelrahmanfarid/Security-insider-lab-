#!/usr/bin/env bash
# Entry point of the server container (Lab 4 Task 2).
set -euo pipefail
IFACE=${IFACE:-eth0}
ROTATE=${ROTATE:-15}
SHARED=${SHARED:-/shared}
mkdir -p "$SHARED/captures"

log() { echo "[$(date +%H:%M:%S)] $*"; }

# Filter stage (kernel): attach our XDP program in generic mode (veth)
ip link set dev "$IFACE" xdpgeneric off 2>/dev/null || true
ip link set dev "$IFACE" xdpgeneric obj xdp_filter.o sec xdp
log "XDP filter attached to $IFACE: $(ip -d link show dev "$IFACE" | grep -o 'prog/xdp id [0-9]*')"
cleanup() { ip link set dev "$IFACE" xdpgeneric off 2>/dev/null; kill 0 2>/dev/null; }
trap cleanup EXIT TERM INT

# The service
python3 -m http.server 80 --directory /opt/www > /dev/null 2>&1 &
log "web server listening on port 80"

# Capture stage: a new pcap every $ROTATE s. XDP runs before the capture tap,
# so packets dropped by the filter never reach these files.
tcpdump -i "$IFACE" -n -s 0 -U -Z root -G "$ROTATE" \
        -w "$SHARED/captures/cap_%Y%m%d_%H%M%S.pcap" 2> "$SHARED/tcpdump.log" &
log "capturing on $IFACE, new file every ${ROTATE}s -> $SHARED/captures/"

# Filter stage (user space): alerts -> blocklist
python3 filter_agent.py --shared "$SHARED" "$@" &
wait -n
