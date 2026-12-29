#!/usr/bin/env bash
# Restores a dump made by backup-db.sh (issue #400).
#
#   ./restore-db.sh --check backups/pitwall_db-<stamp>.sql.gz   practise: load it beside
#                                                               the live data, show what is
#                                                               in it, remove it again
#   ./restore-db.sh backups/pitwall_db-<stamp>.sql.gz           swap it in
#
# The dump is loaded into a new database first, and all of it or nothing, so a damaged
# file never touches the live data. The swap stops pitwall-api for a few seconds and
# renames the live database instead of deleting it.

set -euo pipefail

CONTAINER="${POSTGRES_CONTAINER:-pitwall-guru-postgres-1}"
API="${API_CONTAINER:-pitwall-guru-pitwall-api-1}"
PGUSER="${PGUSER:-pitwall_guru}"
DB="${DB:-pitwall_db}"

CHECK=0 YES=0 DUMP=""
for arg in "$@"; do
  case "$arg" in
    --check) CHECK=1 ;;
    --yes) YES=1 ;;
    -*) echo "unknown option $arg"; exit 2 ;;
    *) DUMP="$arg" ;;
  esac
done
[ -f "$DUMP" ] || { echo "usage: $0 [--check] [--yes] <dump.sql.gz>"; exit 2; }

STAMP=$(date -u +%Y%m%d%H%M%S)
NEW="${DB}_restore_${STAMP}"
OLD="${DB}_before_${STAMP}"
sql() { docker exec "$CONTAINER" psql -U "$PGUSER" -d "$1" -v ON_ERROR_STOP=1 -tAc "$2"; }
drop_new() { sql postgres "DROP DATABASE IF EXISTS $NEW WITH (FORCE)" >/dev/null; }

gzip -t "$DUMP" || { echo "ERROR: $DUMP is damaged"; exit 1; }
sql postgres "CREATE DATABASE $NEW" >/dev/null
trap drop_new EXIT
echo "loading $DUMP into $NEW"
gunzip -c "$DUMP" | docker exec -i "$CONTAINER" \
  psql -U "$PGUSER" -d "$NEW" -v ON_ERROR_STOP=1 --single-transaction -q >/dev/null

# contents <database>
contents() {
  sql "$1" "SELECT 'schema V' || (SELECT max(version::int) FROM flyway_schema_history WHERE success)
    || ', ' || (SELECT count(*) FROM users) || ' accounts'
    || ', ' || (SELECT count(*) FROM leagues) || ' leagues'
    || ', ' || (SELECT count(*) FROM predictions) || ' predictions'
    || ', newest prediction ' || COALESCE((SELECT max(updated_at)::text FROM predictions), 'none')"
}
IN_DUMP=$(contents "$NEW") && [ -n "$IN_DUMP" ] \
  || { echo "ERROR: $DUMP is not a complete dump of $DB. Nothing was changed."; exit 1; }
echo "  in the dump: $IN_DUMP"
echo "  live now:    $(contents "$DB" 2>/dev/null || echo 'cannot be read')"

if [ "$CHECK" = 1 ]; then
  echo "check passed: this dump can be restored. Nothing was changed."
  exit 0
fi
if [ "$YES" != 1 ]; then
  read -r -p "Replace the live data with the dump? Type 'restore': " answer
  [ "$answer" = restore ] || { echo "nothing changed"; exit 1; }
fi

# From here on the API comes back whatever happens.
trap 'docker start "$API" >/dev/null; drop_new' EXIT
docker stop "$API" >/dev/null
docker exec -i "$CONTAINER" psql -U "$PGUSER" -d postgres -v ON_ERROR_STOP=1 -q <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$DB', '$NEW') \g /dev/null
BEGIN;
ALTER DATABASE $DB RENAME TO $OLD;
ALTER DATABASE $NEW RENAME TO $DB;
COMMIT;
SQL
echo "restored. The data from before is kept as $OLD; once all is well, remove it:"
echo "  docker exec $CONTAINER psql -U $PGUSER -d postgres -c 'DROP DATABASE $OLD'"
echo "starting $API"
