#!/usr/bin/env bash
# Lab 4, Task 2: run the complete real-time cycle and record the results.
#
#   capture (tcpdump in rt-server) -> flowmeter (CICFlowMeter in rt-detector)
#     -> classifier (Lab 2 Decision Tree in rt-detector) -> filter (XDP in rt-server)
#
# Phase 1 (DURATION s): only NORMAL traffic from rt-client and rt-tester.
#                       Expected: every flow BENIGN, nothing blocked.
# Phase 2 (AFTER s):    detection -> filter test without an attack tool:
#                       CICIDS2017 DDoS flow records are replayed with rt-tester's
#                       IP as source. Expected: the agent blocklists 10.89.60.30,
#                       the tester's normal traffic is dropped by XDP, the client
#                       keeps working.
#
# Needs Docker with Compose. Output: results/ (see README.md).
set -uo pipefail
cd "$(dirname "$0")"

D=${DOCKER:-docker}
DURATION=${DURATION:-120}
AFTER=${AFTER:-60}
TESTER=10.89.60.30
OUT=results/run_output.txt

# docker compose: only its stdout (the command results), without colour codes
compose() { $D compose "$@" 2>/dev/null | perl -pe 's/\e\[[0-9;]*m//g' | grep -v '^$'; }
step() { printf '\n===== %s =====\n' "$*" | tee -a "$OUT"; }
show() { printf '$ %s\n' "$*" | tee -a "$OUT"; eval "$*" 2>&1 | tee -a "$OUT"; }

# start from an empty results folder (only our own files are removed)
compose down --remove-orphans >/dev/null 2>&1
rm -rf results/captures results/flows results/replay results/commands results/*.csv results/*.json results/*.log results/*.txt
mkdir -p results
: > "$OUT"

step "Build images (the first build of the detector takes several minutes)"
$D compose build 2>&1 | tail -2 | tee -a "$OUT"

step "Start the real-time cycle"
show "compose up -d | tail -4"
sleep 5
show "$D ps --filter name=rt- --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'"
show "compose logs --no-color server | tail -4"
show "compose exec -T server ip -d link show dev eth0 | grep -oE 'xdpgeneric|prog/xdp id [0-9]+ name [a-z_]+'"

step "Phase 1: normal traffic only, $DURATION s"
sleep "$DURATION"
show "compose logs --no-color detector | tail -12"
show "tail -4 results/traffic_client.log results/traffic_tester.log"

step "Phase 2: detection -> filter test (replayed CICIDS2017 DDoS flow records, no attack tool)"
show "compose exec -T detector python3 replay_flows.py --src-ip $TESTER --rows 20"
sleep 10
show "compose logs --no-color server | grep -E 'BLOCKED|allow-listed' || echo 'no block yet'"
show "compose exec -T server bpftool map dump name blocklist"
sleep "$AFTER"
show "tail -5 results/traffic_tester.log"
show "tail -5 results/traffic_client.log"
show "compose logs --no-color server | grep 'XDP:' | tail -2"

step "Summary"
$D compose exec -T detector python3 - --shared /shared < summarize.py > results/summary.txt 2>/dev/null
cat results/summary.txt | tee -a "$OUT"
compose logs --no-color --timestamps > results/compose_logs.txt

if [ "${KEEP:-0}" = 1 ]; then
    echo "Containers left running (KEEP=1). Stop with: docker compose down" | tee -a "$OUT"
else
    compose down >/dev/null 2>&1
    echo "Containers stopped and removed." | tee -a "$OUT"
fi
echo "Output saved to $OUT"
