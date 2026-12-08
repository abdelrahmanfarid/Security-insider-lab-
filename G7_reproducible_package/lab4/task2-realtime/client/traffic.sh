#!/bin/sh
# Lab 4 Task 2: NORMAL traffic generator (no attack tool).
# Every 1-3 s: fetch the page or one of the files from the server, and now and
# then ping it. Each request is logged to /shared/traffic_<name>.log, so we can
# see when a client is cut off by the filter.
NAME=${1:-client}
SERVER=${SERVER:-10.89.60.10}
LOG=/shared/traffic_$NAME.log
# The clients start together with the server: wait (at most 30 s) until its web
# server answers, so that its start-up is not logged as a failed request.
i=0
until wget -q -T 2 -O /dev/null "http://$SERVER/" || [ "$i" -ge 30 ]; do
    i=$((i + 1)); sleep 1
done
echo "$(date +%T) $NAME starting normal traffic to $SERVER" >> "$LOG"
while true; do
    case $((RANDOM % 6)) in
        0|1|2) path=/ ;;
        3|4)   path=/file_100k.bin ;;
        5)     path=/file_1m.bin ;;
    esac
    if wget -q -T 3 -O /dev/null "http://$SERVER$path"; then r=ok; else r=FAILED; fi
    echo "$(date +%T) GET $path $r" >> "$LOG"
    if [ $((RANDOM % 5)) -eq 0 ]; then
        if ping -c 2 -W 1 "$SERVER" > /dev/null; then r=ok; else r=FAILED; fi
        echo "$(date +%T) PING $r" >> "$LOG"
    fi
    sleep $((1 + RANDOM % 3))
done
