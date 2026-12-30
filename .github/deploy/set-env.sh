# Runs on the server through ssh: reads NAME=value lines from stdin and writes
# them to /opt/pitwall-guru/.env. Prints names only, never values. Keeps a dated
# copy of the old file when something changes.
set -euo pipefail
cd "${ENV_DIR:-/opt/pitwall-guru}"
tmp=$(mktemp .env.XXXXXX)
trap 'rm -f "$tmp"' EXIT
cp -p .env "$tmp"
while IFS= read -r line; do
  name=${line%%=*}
  [ "$(grep "^$name=" .env || true)" != "$line" ] || continue
  rest=$(grep -v "^$name=" "$tmp" || true)
  printf '%s\n' "$rest" "$line" > "$tmp"
  echo "  $name: updated"
done
if cmp -s "$tmp" .env; then echo "  already set"; exit 0; fi
cp -p .env ".env.bak-$(date +%Y%m%d%H%M%S)"
mv "$tmp" .env
