#!/usr/bin/env bash
# Starts the pitwall-api version named in docker-compose.prod.yml and waits until it
# is healthy; otherwise goes back to the last version that was (issue #399).
#
# Run on the server by .github/workflows/deploy.yml. The compose files of the last
# healthy start are kept in .last-good/. Going back works across database migrations
# as long as they only add things: Flyway ignores migrations newer than the app.
#
# Exit status: 0 the new version is up, 1 it is not (whatever is running instead).

set -euo pipefail

SELF=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")

STACK_DIR="${STACK_DIR:-/opt/pitwall-guru}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8080/actuator/health}"
WAIT_SECONDS="${WAIT_SECONDS:-360}"
GOOD=.last-good
PREVIOUS=.previous   # the healthy version before that one; clean-server.sh keeps its image

cd "$STACK_DIR"

# Do the work in a process of its own, so that a dropped SSH connection or a cancelled
# job cannot stop it halfway, with neither version running. This one only follows along.
if [ -z "${START_API_DETACHED:-}" ]; then
  : > last-start.log
  START_API_DETACHED=1 setsid "$SELF" >> last-start.log 2>&1 < /dev/null &
  worker=$!
  tail -n +1 -f --pid="$worker" last-start.log
  status=0; wait "$worker" || status=$?
  exit "$status"
fi

compose() { docker compose -f docker-compose.yml -f docker-compose.prod.yml "$@"; }

start_and_wait() {
  compose up -d --remove-orphans postgres pitwall-api || return 1
  local id waited=0 info restarts state
  id=$(compose ps -a -q pitwall-api)
  while [ "$waited" -lt "$WAIT_SECONDS" ]; do
    if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
      echo "  pitwall-api: healthy after ${waited}s"
      return 0
    fi
    # A version that keeps exiting will not get better: stop waiting early.
    info=$(docker inspect -f '{{.RestartCount}} {{.State.Status}}' "$id" 2>/dev/null) || info="0 gone"
    read -r restarts state <<<"$info"
    if [ "$restarts" -ge 2 ] || [ "$state" = "exited" ] || [ "$state" = "gone" ]; then
      echo "  pitwall-api: keeps stopping (state $state, $restarts restarts)"
      return 1
    fi
    sleep 3; waited=$((waited + 3))
  done
  echo "  pitwall-api: not healthy after ${WAIT_SECONDS}s"
  return 1
}

# Replacing a container deletes its log, so save it first. It can hold personal data:
# readable by the owner only, deleted after two weeks (clean-server.sh).
old=$(compose ps -a -q pitwall-api 2>/dev/null || true)
if [ -n "$old" ]; then
  saved="logs/pitwall-api-$(date -u +%Y%m%dT%H%M%SZ).log.gz"
  # Limited, and removed again if it fails: a full disk would stop the database next.
  (umask 077; mkdir -p logs; docker logs --since 336h --tail 200000 "$old" 2>&1 | gzip > "$saved") \
    || { rm -f "$saved"; echo "::warning::The log of the old version could not be saved."; }
fi

if start_and_wait; then
  # Copied first, so that a failure here never leaves nothing to go back to.
  rm -rf "$GOOD.new"
  mkdir "$GOOD.new"
  cp docker-compose.yml docker-compose.prod.yml "$GOOD.new/"
  if [ -d "$GOOD" ] && ! cmp -s docker-compose.prod.yml "$GOOD/docker-compose.prod.yml"; then
    rm -rf "$PREVIOUS"
    mv "$GOOD" "$PREVIOUS"
  fi
  rm -rf "$GOOD"
  mv "$GOOD.new" "$GOOD"
  exit 0
fi

# The log can hold personal data and Actions logs are public: keep it on the server.
LOG="failed-start-$(date -u +%Y%m%dT%H%M%SZ).log"
(umask 077; compose logs --no-color --tail=500 pitwall-api > "$LOG" 2>&1 || true)
echo "::error::The new version did not start. Its log is on the server: $STACK_DIR/$LOG"

if [ ! -f "$GOOD/docker-compose.prod.yml" ]; then
  echo "::error::No earlier version is recorded, so there is nothing to go back to."
  exit 1
fi
echo "  going back to the last healthy version"
cp "$GOOD/docker-compose.yml" "$GOOD/docker-compose.prod.yml" .
if start_and_wait; then
  echo "::warning::Rolled back: the previous version is running again."
else
  echo "::error::The previous version did not start either. Production is DOWN."
fi
exit 1
