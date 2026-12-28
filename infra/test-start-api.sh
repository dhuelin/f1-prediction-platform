#!/usr/bin/env bash
# Dry run of start-api.sh with throwaway containers: a good version starts, a broken
# one is rolled back on its own. Needs only Docker; run by CI.

set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
DIR=$(mktemp -d)
export COMPOSE_PROJECT_NAME="start-api-test-$$" STACK_DIR="$DIR" WAIT_SECONDS=60
PORT="${PORT:-18099}"
export HEALTH_URL="http://127.0.0.1:$PORT/actuator/health"
cd "$DIR"
trap 'docker compose -f docker-compose.yml -f docker-compose.prod.yml down -v -t 1 >/dev/null 2>&1; rm -rf "$DIR"' EXIT

cat > docker-compose.yml <<YML
services:
  postgres:
    image: busybox:stable
    entrypoint: ["sleep", "infinity"]
  pitwall-api:
    image: busybox:stable
    restart: unless-stopped
    ports: ["127.0.0.1:$PORT:8080"]
YML

# version <name> <command>
version() {
  cat > docker-compose.prod.yml <<YML
services:
  pitwall-api:
    environment: { VERSION: "$1" }
    entrypoint: ["sh", "-c", "$2"]
YML
}
SERVE='mkdir -p /www/actuator && echo $$VERSION > /www/actuator/health && httpd -f -p 8080 -h /www'
running() { curl -fsS --retry 5 --retry-all-errors "$HEALTH_URL"; }
expect() { [ "$2" = "$3" ] || { echo "FAIL: $1: expected '$3', got '$2'"; exit 1; }; echo "ok: $1"; }

version broken-first 'exit 1'
"$HERE/start-api.sh" && { echo "FAIL: a broken first version was accepted"; exit 1; }
echo "ok: a broken first version fails, with nothing to go back to"

version one "$SERVE"
"$HERE/start-api.sh"
expect "a healthy version stays" "$(running)" one

version two 'exit 1'
"$HERE/start-api.sh" && { echo "FAIL: a broken version was accepted"; exit 1; }
expect "a broken version is rolled back" "$(running)" one
expect "its log is kept" "$(ls failed-start-*.log | wc -l | tr -d ' ')" 2

version four 'exit 1'
"$HERE/start-api.sh" >/dev/null 2>&1 &
follower=$!; sleep 1; kill -9 "$follower"
for _ in $(seq 1 40); do grep -q "Rolled back" last-start.log && break; sleep 1; done
expect "a lost connection does not stop the rollback" "$(running)" one

version three "$SERVE"
"$HERE/start-api.sh"
expect "the next good version goes live" "$(running)" three
expect "the version before it is remembered" "$(grep -o 'VERSION: "[a-z]*"' .previous/docker-compose.prod.yml)" 'VERSION: "one"'
expect "the log of a replaced version is saved for the owner only" "$(stat -c %a logs/*.log.gz | sort -u)" 600

# clean-server.sh: old images go, except those a compose file names.
image() { tar cf - -T /dev/null | docker import -c "LABEL v=$1" - "start-api-test-$$/pitwall-api:$1" >/dev/null; }
image old; image kept; image fresh
sed -i "s|entrypoint|image: start-api-test-$$/pitwall-api:kept\n    entrypoint|" .previous/docker-compose.prod.yml
clean() { IMAGES="start-api-test-$$/pitwall-api" STACK_DIRS="$DIR" "$HERE/clean-server.sh"; }
left() { docker image ls --filter "reference=start-api-test-$$/pitwall-api" --format '{{.Tag}}' | sort | paste -sd' '; }
clean
expect "images of the last two weeks stay" "$(left)" "fresh kept old"
sleep 1
DAYS=0 WARN_PERCENT=0 clean > clean.log
expect "older images go, unless a compose file names them" "$(left)" kept
expect "a full disk is reported" "$(grep -c '^::warning::The server' clean.log)" 1
docker image rm "start-api-test-$$/pitwall-api:kept" >/dev/null
