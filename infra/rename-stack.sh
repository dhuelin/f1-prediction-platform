#!/usr/bin/env bash
# Moves production on the server to its new name, once (issue #456): Docker project
# f1predict -> pitwall-guru, with its database volume and database user.
#
# First, as root and without any downtime, the folder:
#   mv /opt/f1predict /opt/pitwall-guru && ln -s /opt/pitwall-guru /opt/f1predict
# Then deploy.yml runs this script before it copies anything, holding the deploy lock.
#
# The version that is running keeps running, under the new name. The data is copied
# into a new volume and compared with the old one, database by database. If anything
# fails, also after a reboot or a kill (then on the next run), the old stack starts
# again as it was. The old volume stays. Once done, running it again does nothing.

set -euo pipefail

DIR="${DIR:-/opt/pitwall-guru}"
OLD="${OLD:-f1predict}" NEW="${NEW:-pitwall-guru}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8080/actuator/health}"
WAIT_SECONDS="${WAIT_SECONDS:-300}"
OLD_USER=f1predict NEW_USER=pitwall_guru
OLD_VOLUME="${OLD}_postgres_data" NEW_VOLUME="${NEW}_postgres_data"
IMAGE=postgres:16-alpine
TEMP="$NEW-move"
KEEP=.before-rename   # the compose files as they were; there while a move is under way
SWITCHED=.switched    # the new stack may have taken new data: never throw it away again
SELF=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")

if ! docker volume inspect "$OLD_VOLUME" >/dev/null 2>&1; then echo "  $NEW: nothing to move"; exit 0; fi
if [ -L "$DIR" ] || [ ! -f "$DIR/docker-compose.prod.yml" ]; then
  echo "::error::$DIR is not there yet. Run this once as root on the server, then deploy again:"
  echo "::error::mv /opt/f1predict /opt/pitwall-guru && ln -s /opt/pitwall-guru /opt/f1predict"
  exit 1
fi
cd "$DIR"
if [ -f .renamed ]; then echo "  $NEW: already moved"; exit 0; fi

# In a process of its own, as in start-api.sh: a dropped connection or a cancelled job
# must not stop it halfway. It keeps the caller's lock. This one only follows along.
if [ -z "${RENAME_DETACHED:-}" ]; then
  : > rename.log
  RENAME_DETACHED=1 setsid bash "$SELF" >> rename.log 2>&1 < /dev/null &
  worker=$!
  tail -n +1 -f --pid="$worker" rename.log
  status=0; wait "$worker" || status=$?
  exit "$status"
fi

# compose <project> <arguments>
compose() { local project=$1; shift; docker compose --project-name "$project" -f docker-compose.yml -f docker-compose.prod.yml "$@"; }

# A volume of the new name is only ever removed if an unfinished run of this made it.
drop_new() {
  docker rm -f "$TEMP" >/dev/null 2>&1
  docker ps -aq --filter "label=com.docker.compose.project=$NEW" | xargs -r docker rm -f >/dev/null
  if [ "$(docker volume inspect -f '{{index .Labels "rename-stack"}}' "$NEW_VOLUME" 2>/dev/null)" = yes ]; then
    docker volume rm "$NEW_VOLUME" >/dev/null
  fi
}
# Everything as it was before, whatever state a failure or a kill left behind.
go_back() {
  rm -f "$SWITCHED"   # first: a kill in here must lead back here, not forwards
  drop_new
  cp -a "$KEEP/." . && compose "$OLD" up -d --no-build postgres pitwall-api && rm -rf "$KEEP"
}
wait_ready() {
  for _ in $(seq 1 60); do
    docker exec "$1" pg_isready -h 127.0.0.1 -U "$2" >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "::error::postgres in $1 did not start"; return 1
}
databases() { docker exec "$1" psql -U "$2" -d postgres -tAc "SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY 1"; }
# One line per database: name and checksum of everything in it. pg_dump writes a random
# key into each dump (\restrict), so those two lines are left out.
fingerprint() {
  local db list; list=$(databases "$1" "$2") || return 1
  for db in $list; do
    printf '%s ' "$db"
    docker exec "$1" pg_dump -U "$2" --no-owner --no-privileges "$db" | sed -E '/^\\(un)?restrict /d' | sha256sum
  done
}
healthy() {
  local waited=0
  until curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; do
    [ "$waited" -lt "$WAIT_SECONDS" ] || return 1
    sleep 3; waited=$((waited + 3))
  done
}

# From here on the new name counts, and new data goes there.
done_moving() {
  touch .renamed
  rm -rf "$KEEP" "$SWITCHED"
  echo "  $OLD is now $NEW and healthy"
  echo "  the old data stays in the volume $OLD_VOLUME; remove it once all is well"
}

if [ -f "$SWITCHED" ]; then
  echo "  an earlier move was cut off after the switch; going on with $NEW"
  compose "$NEW" up -d --no-build postgres pitwall-api
  healthy || { echo "::error::$NEW is not healthy. Its data is kept; look at it by hand."; exit 1; }
  done_moving
  exit 0
fi
if [ -d "$KEEP" ]; then
  echo "  an earlier move was cut off; starting $OLD again first"
  go_back
  wait_ready "$OLD-postgres-1" "$OLD_USER"
  healthy || { echo "::error::$OLD is not healthy; nothing was moved"; exit 1; }
fi
! docker volume inspect "$NEW_VOLUME" >/dev/null 2>&1 \
  || { echo "::error::the volume $NEW_VOLUME exists and is not from this script"; exit 1; }
healthy || { echo "::error::$OLD is not healthy; nothing was moved"; exit 1; }

size=$(docker run --rm -v "$OLD_VOLUME:/from:ro" "$IMAGE" du -sk /from | cut -f1)
free=$(docker run --rm -v "$OLD_VOLUME:/from:ro" "$IMAGE" df -Pk /from | awk 'NR==2 {print $4}')
[ "$free" -gt $((size * 2 + 1048576)) ] \
  || { echo "::error::not enough disk space: $((free / 1024)) MB free, the database has $((size / 1024)) MB"; exit 1; }

started=$SECONDS
finish() {
  local status=$?
  set +e
  trap '' HUP INT TERM
  echo "::error::the move did not finish; starting $OLD again as it was"
  if go_back && healthy; then echo "  $OLD is running again"
  else echo "::error::$OLD did not start again. Production is DOWN."; fi
  exit "$((status > 0 ? status : 1))"
}
# .last-good and .previous are what start-api.sh goes back to.
rm -rf "$KEEP.new"; mkdir "$KEEP.new"
cp -a --parents docker-compose.yml docker-compose.prod.yml "$KEEP.new/"
for d in .last-good .previous; do [ ! -d "$d" ] || cp -a "$d" "$KEEP.new/"; done
mv "$KEEP.new" "$KEEP"
trap finish EXIT; trap 'exit 1' HUP INT TERM

echo "  stopping $OLD (database: $((size / 1024)) MB)"
compose "$OLD" stop pitwall-api >/dev/null 2>&1
before=$(fingerprint "$OLD-postgres-1" "$OLD_USER")
compose "$OLD" down >/dev/null 2>&1   # never with -v: that deletes the data

echo "  copying the database to $NEW_VOLUME"
# With compose's own labels, so that it takes the volume for its own.
docker volume create --label rename-stack=yes --label "com.docker.compose.project=$NEW" \
  --label com.docker.compose.volume=postgres_data "$NEW_VOLUME" >/dev/null
docker run --rm -v "$OLD_VOLUME:/from:ro" -v "$NEW_VOLUME:/to" "$IMAGE" cp -a /from/. /to/

# Postgres cannot rename the user of the current session, so a second one does it.
docker run -d --name "$TEMP" --network none -v "$NEW_VOLUME:/var/lib/postgresql/data" "$IMAGE" >/dev/null
wait_ready "$TEMP" "$OLD_USER"
sql() { docker exec "$TEMP" psql -U "$1" -d postgres -v ON_ERROR_STOP=1 -qc "$2"; }
sql "$OLD_USER" "CREATE ROLE rename_helper SUPERUSER LOGIN"
sql rename_helper "ALTER ROLE $OLD_USER RENAME TO $NEW_USER"
sql rename_helper "ALTER ROLE $NEW_USER PASSWORD '$NEW_USER'"
sql "$NEW_USER" "DROP ROLE rename_helper"

after=$(fingerprint "$TEMP" "$NEW_USER")
[ "$before" = "$after" ] || { echo "::error::the copy differs from the original"; diff <(echo "$before") <(echo "$after") || true; exit 1; }
echo "  the copy is identical: $(awk '{print $1}' <<<"$after" | paste -sd' ')"
docker stop -t 60 "$TEMP" >/dev/null
docker rm "$TEMP" >/dev/null

# The same version with the new database user. Its image keeps the old path (f1-predict).
find . -maxdepth 2 \( -path './docker-compose*.yml' -o -path './.last-good/*.yml' -o -path './.previous/*.yml' \) -print0 \
  | xargs -0 sed -i -E "s/((POSTGRES_(USER|PASSWORD)|SPRING_DATASOURCE_(USERNAME|PASSWORD)): |pg_isready -U )$OLD_USER\b/\1$NEW_USER/"
touch "$SWITCHED"
compose "$NEW" up -d --no-build postgres pitwall-api >/dev/null 2>&1
healthy || { echo "::error::$NEW is not healthy"; exit 1; }
trap '' HUP INT TERM
trap - EXIT
echo "  production was down for $((SECONDS - started))s"
done_moving
