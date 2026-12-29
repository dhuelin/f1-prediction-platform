#!/usr/bin/env bash
# Moves a stack on the server to its new name, once (issue #456): folder, Docker
# project, database volume and database user.
#
#   rename-stack.sh test   ~/f1predict-test -> ~/pitwall-guru-test
#   rename-stack.sh prod   /opt/f1predict   -> /opt/pitwall-guru   (as root: it changes /opt)
#
# It leaves the stack stopped under the new name; the caller starts it with compose
# files that use the new names. The caller also holds /tmp/pitwall-deploy.lock.
#
# The data is copied into a new volume and compared with the old one, database by
# database. Until that matches nothing is given up: on any failure the old stack
# starts again as it was. The old volume stays; the old folder name becomes a link.
# Running it again after it is done does nothing.

set -euo pipefail

case "${1:-}" in
  test) OLD_DIR="$HOME/f1predict-test" NEW_DIR="$HOME/pitwall-guru-test"
        OLD=f1predict-test NEW=pitwall-guru-test OVERRIDE=docker-compose.test.yml ;;
  prod) OLD_DIR=/opt/f1predict NEW_DIR=/opt/pitwall-guru
        OLD=f1predict NEW=pitwall-guru OVERRIDE=docker-compose.prod.yml ;;
  *) echo "usage: $0 test|prod"; exit 2 ;;
esac
OLD_USER=f1predict NEW_USER=pitwall_guru
OLD_VOLUME="${OLD}_postgres_data" NEW_VOLUME="${NEW}_postgres_data"
IMAGE=postgres:16-alpine
TEMP="$NEW-move"
MARK="$OLD_DIR/.moving"   # which services ran, for a run that was killed or cut off by a reboot

if [ -L "$OLD_DIR" ]; then echo "  $NEW: already moved"; exit 0; fi
if [ ! -e "$OLD_DIR" ]; then
  # Stopped between the last two steps, or a server that never had the old name.
  [ ! -d "$NEW_DIR" ] || ln -s "$NEW_DIR" "$OLD_DIR"
  echo "  $NEW: nothing to move"; exit 0
fi
[ ! -e "$NEW_DIR" ] || { echo "::error::$OLD_DIR and $NEW_DIR both exist; look at them by hand."; exit 1; }
[ -w "$(dirname "$OLD_DIR")" ] || { echo "::error::no right to rename $OLD_DIR; run this as root."; exit 1; }
docker volume inspect "$OLD_VOLUME" >/dev/null

compose() { docker compose --project-name "$OLD" --project-directory "$OLD_DIR" -f "$OLD_DIR/docker-compose.yml" -f "$OLD_DIR/$OVERRIDE" "$@"; }

# A volume of the new name is only ever removed if an earlier, unfinished run made it.
drop_new_volume() {
  docker rm -f "$TEMP" >/dev/null 2>&1 || true
  if [ "$(docker volume inspect -f '{{index .Labels "rename-stack"}}' "$NEW_VOLUME" 2>/dev/null)" = yes ]; then
    docker volume rm "$NEW_VOLUME" >/dev/null
  fi
}
drop_new_volume
! docker volume inspect "$NEW_VOLUME" >/dev/null 2>&1 \
  || { echo "::error::the volume $NEW_VOLUME exists and is not from this script."; exit 1; }

size=$(docker run --rm -v "$OLD_VOLUME:/from:ro" "$IMAGE" du -sk /from | cut -f1)
free=$(docker run --rm -v "$OLD_VOLUME:/from:ro" "$IMAGE" df -Pk /from | awk 'NR==2 {print $4}')
[ "$free" -gt $((size * 2 + 1048576)) ] \
  || { echo "::error::not enough disk space: $((free / 1024)) MB free, the database has $((size / 1024)) MB."; exit 1; }

wait_ready() {
  for _ in $(seq 1 60); do
    # Over TCP: the image's first-start helper server does not listen there.
    docker exec "$1" pg_isready -h 127.0.0.1 -U "$2" >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "::error::postgres in $1 did not start"; return 1
}
# databases <container> <user>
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

started=$SECONDS
finish() {
  local status=$?
  set +e
  trap '' HUP INT TERM
  [ "$status" = 0 ] || {
    echo "::error::the move did not finish; starting $OLD again as it was"
    drop_new_volume || true
    # What was there, not what the compose file could start.
    if compose up -d --no-build $running; then rm -f "$MARK"
    else echo "::error::$OLD did not start again. It is DOWN."; fi
  }
  exit "$status"
}
if [ -s "$MARK" ]; then
  echo "  an earlier run was cut off; starting $OLD again first"
  running=$(cat "$MARK")
  compose up -d --no-build $running
  wait_ready "$OLD-postgres-1" "$OLD_USER"
else
  running=$(compose ps --services --status running --status restarting)
fi
others=$(grep -vx postgres <<<"$running" || true)
grep -qx postgres <<<"$running" || { echo "::error::$OLD-postgres is not running; start the stack first."; exit 1; }
# A lost connection must not end the script without its way back, so no SIGPIPE.
trap finish EXIT; trap 'exit 1' HUP INT TERM; trap '' PIPE

echo "  stopping $OLD (database: $((size / 1024)) MB)"
echo "$running" > "$MARK"
# Without names this would stop postgres too.
[ -z "$others" ] || compose stop $others >/dev/null 2>&1
before=$(fingerprint "$OLD-postgres-1" "$OLD_USER")
mkdir -p "$OLD_DIR/backups"
for db in $(databases "$OLD-postgres-1" "$OLD_USER"); do
  [ "$db" = postgres ] || (umask 077; docker exec "$OLD-postgres-1" pg_dump -U "$OLD_USER" --no-owner "$db" \
    | gzip > "$OLD_DIR/backups/$db-before-rename-$(date -u +%Y%m%dT%H%M%SZ).sql.gz")
done
compose down --remove-orphans >/dev/null 2>&1   # never with -v: that deletes the data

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

# From here on the new name counts.
trap '' HUP INT TERM
mv "$OLD_DIR" "$NEW_DIR"
trap - EXIT
ln -s "$NEW_DIR" "$OLD_DIR"
rm -f "$NEW_DIR/.moving"
echo "  $OLD is now $NEW, stopped for $((SECONDS - started))s so far"
echo "  the old data stays in the volume $OLD_VOLUME; remove it once all is well"
