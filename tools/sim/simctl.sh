#!/usr/bin/env bash
# Drive a season simulation (#190) on an API running with SPRING_PROFILES_ACTIVE=sim.
#
#   PITWALL_API=http://localhost:8080 PITWALL_EMAIL=you@example.com PITWALL_PASSWORD=... \
#     tools/sim/simctl.sh state | advance | clock 2026-05-01T12:00:00Z | auto 600 | auto 0
#
# Your username must be listed in PITWALL_SIM_ADMINS on the server.
set -euo pipefail

API="${PITWALL_API:-http://localhost:8080}"
: "${PITWALL_EMAIL:?set PITWALL_EMAIL}" "${PITWALL_PASSWORD:?set PITWALL_PASSWORD}"

token=$(curl -fsS -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  --data "$(python3 -c 'import json,os; print(json.dumps({"email": os.environ["PITWALL_EMAIL"], "password": os.environ["PITWALL_PASSWORD"]}))')" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["accessToken"])')

call() { curl -fsS -X "$1" "$API$2" -H "Authorization: Bearer $token"; echo; }

case "${1:-state}" in
  state)   call GET  /sim/state ;;
  advance) call POST /sim/advance ;;
  clock)   call POST "/sim/clock?at=${2:?ISO instant, e.g. 2026-05-01T12:00:00Z}" ;;
  auto)    call POST "/sim/auto?seconds=${2:?seconds, 0 stops}" ;;
  *) echo "usage: $0 state | advance | clock <ISO instant> | auto <seconds>" >&2; exit 2 ;;
esac
