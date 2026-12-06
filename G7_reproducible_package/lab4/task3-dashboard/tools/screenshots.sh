#!/usr/bin/env bash
# Take full-page screenshots (light + dark) of the running dashboard into ../screenshots/.
# Needs the dashboard container (rt-dashboard) to be running.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p ../screenshots
PW=1.65.2
docker run --rm --network lab4dash_default -e URL=http://rt-dashboard:8080 \
  -v "$PWD:/tools:ro" -v "$PWD/../screenshots:/out" \
  mcr.microsoft.com/playwright:v$PW-noble \
  sh -c "cd /tmp && npm i --silent --no-audit --no-fund playwright@$PW && cp /tools/screenshot.mjs . && node screenshot.mjs"
