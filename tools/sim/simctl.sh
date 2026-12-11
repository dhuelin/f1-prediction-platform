#!/usr/bin/env bash
# Drive a season simulation (#190) on an API running with SPRING_PROFILES_ACTIVE=sim.
#
#   PITWALL_API=http://localhost:8080 PITWALL_EMAIL=you@example.com PITWALL_PASSWORD=... \
#     tools/sim/simctl.sh whoami | state | advance | clock 2026-05-01T12:00:00Z | auto 600 | auto 0
#
# Your user id (shown by "whoami") must be listed in PITWALL_SIM_ADMINS on the server.
# The password and token travel over stdin, never on a command line.
set -euo pipefail

API="${PITWALL_API:-http://localhost:8080}"
: "${PITWALL_EMAIL:?set PITWALL_EMAIL}" "${PITWALL_PASSWORD:?set PITWALL_PASSWORD}"

token=$(python3 -c 'import json,os; print(json.dumps({"email": os.environ["PITWALL_EMAIL"], "password": os.environ["PITWALL_PASSWORD"]}))' \
  | curl -sS --fail-with-body -X POST "$API/auth/login" -H 'Content-Type: application/json' --data @- \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["accessToken"])')

# The Authorization header goes in a curl config read from stdin.
call() {
  local method=$1 path=$2; shift 2
  printf 'header = "Authorization: Bearer %s"\n' "$token" \
    | curl -sS --fail-with-body -K - -X "$method" "$API$path" "$@"
  echo
}

case "${1:-state}" in
  whoami)  call GET  /auth/me ;;
  state)   call GET  /sim/state ;;
  advance) call POST /sim/advance ;;
  clock)   call POST /sim/clock -G --data-urlencode "at=${2:?ISO instant, e.g. 2026-05-01T12:00:00Z}" ;;
  auto)    call POST /sim/auto -G --data-urlencode "seconds=${2:?seconds, 0 stops}" ;;
  *) echo "usage: $0 whoami | state | advance | clock <ISO instant> | auto <seconds>" >&2; exit 2 ;;
esac
