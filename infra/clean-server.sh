#!/usr/bin/env bash
# Frees what old deploys leave behind and says how full the disk is (issue #405).
#
# Run on the server at the end of deploy.yml and deploy-test.yml, and daily by cron. Both stacks share one
# Docker, so this keeps the images that either stack names in its compose files: the
# running version, the last healthy one and the one before it (see start-api.sh).
# A removed image can still be pulled again; it stays in the registry.

set -euo pipefail

DAYS="${DAYS:-14}"
IMAGES="${IMAGES:-ghcr.io/*/f1-predict/* ghcr.io/*/pitwall-guru/*}"
STACK_DIRS="${STACK_DIRS:-/opt/pitwall-guru $HOME/pitwall-guru-test}"
WARN_PERCENT="${WARN_PERCENT:-80}"

docker image prune -f >/dev/null

named=""
for dir in $STACK_DIRS; do
  named+=$(cat "$dir"/docker-compose*.yml "$dir"/.last-good/*.yml "$dir"/.previous/*.yml 2>/dev/null || true)$'\n'
done

cutoff=$(date -u -d "$DAYS days ago" +%s)
filters=()
read -ra patterns <<<"$IMAGES"   # not a plain loop: the shell would expand the stars
for pattern in "${patterns[@]}"; do filters+=(--filter "reference=$pattern"); done
for image in $(docker image ls "${filters[@]}" --format '{{.Repository}}:{{.Tag}}'); do
  grep -qF -- "$image" <<<"$named" && continue
  created=$(date -u -d "$(docker image inspect -f '{{.Created}}' "$image")" +%s) || continue
  [ "$created" -lt "$cutoff" ] || continue
  # Without -f: Docker refuses to remove an image that a container uses.
  docker image rm "$image" >/dev/null 2>&1 && echo "  removed ${image##*/}" || true
done

for dir in $STACK_DIRS; do
  [ -d "$dir" ] || continue
  find "$dir" -maxdepth 1 -name 'failed-start-*.log' -mtime "+$DAYS" -delete
  [ ! -d "$dir/logs" ] || find "$dir/logs" -maxdepth 1 -name 'pitwall-api-*.log.gz' -mtime "+$DAYS" -delete
done

used=$(df --output=pcent / | tail -1 | tr -dc 0-9)
echo "  disk: ${used}% full"
if [ "$used" -gt "$WARN_PERCENT" ]; then
  echo "::warning::The server's disk is ${used}% full."
fi
