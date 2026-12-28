#!/usr/bin/env bash
# Installs this repository's nginx files on the server (#401, #427, docs/DEPLOYMENT.md).
#
#   install-nginx.sh setup       once, as root: lets the deploy run the two below
#   install-nginx.sh prod|test   as root: install one site, reload only if nginx accepts it
#   install-nginx.sh auto prod|test   from the deploy: the above through sudo, or a
#                                warning if the site on the server is out of date
#
# The deploys copy this file and the site files to the server. Root runs its own copy
# (ROOT_COPY), so after a change to this script `setup` has to be run again.

set -euo pipefail

SELF=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
ROOT_COPY=/usr/local/sbin/pitwall-nginx
STACK=/opt/f1predict
SITES=/etc/nginx/sites-enabled
REALIP=/etc/nginx/conf.d/cloudflare-realip.conf
PREV=/var/backups/pitwall-nginx

# Whoever owns the deployed files is the deploy user.
deploy_user() { stat -c %U "$STACK/nginx-pitwall.conf"; }
deploy_home() { getent passwd "$(deploy_user)" | cut -d: -f6; }

# The site as it should be on the server.
render() {
  case "$1" in
    prod) cat "$STACK/nginx-pitwall.conf" ;;
    test) sed "s|/home/DEPLOY_USER|$(deploy_home)|g" "$(deploy_home)/f1predict-test/nginx-test.conf" ;;
  esac
}
site_file() { case "$1" in prod) echo nginx-pitwall.conf ;; test) echo nginx-test.conf ;; esac; }

# Whom to believe about the visitor's address. An empty line after each list: they
# come without a line break at the end.
cloudflare_ranges() {
  local v4 v6
  v4=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4) || return 1
  v6=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6) || return 1
  printf '%s\n%s\n' "$v4" "$v6" | grep -E '^[0-9a-f:.]+/[0-9]+$' | sed 's|^|set_real_ip_from |; s|$|;|'
  printf 'real_ip_header CF-Connecting-IP;\nreal_ip_recursive off;\n'
}

install_site() {
  local name site other
  name=$(site_file "$1"); site="$SITES/$name"
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  render "$1" > "$tmp/$name"

  if [ "$1" = test ]; then
    other=$(grep -lE 'server_name[[:space:]]+test\.pitwall\.guru' "$SITES"/* 2>/dev/null | grep -vxF "$site" || true)
    [ -z "$other" ] || { echo "::warning::test.pitwall.guru is also defined in $other; nginx not touched."; return 0; }
  fi

  # Backups outside sites-enabled: nginx loads every file in there.
  mkdir -p "$PREV"
  local f
  for f in "$site" "$REALIP"; do
    if [ -e "$f" ]; then cp -L "$f" "$PREV/$(basename "$f")"; else rm -f "$PREV/$(basename "$f")"; fi
  done

  if cloudflare_ranges > "$tmp/realip"; then
    install -m 644 "$tmp/realip" "$REALIP"
    echo "  cloudflare ranges: $(grep -c set_real_ip_from "$REALIP") trusted"
  else
    echo "::warning::could not fetch Cloudflare's ranges; keeping the existing list"
  fi
  # Replaces a link into sites-available instead of writing through it.
  cp --remove-destination "$tmp/$name" "$site"; chmod 644 "$site"

  if nginx -t; then
    systemctl reload nginx
    echo "  nginx: $name installed"
  else
    for f in "$site" "$REALIP"; do
      if [ -e "$PREV/$(basename "$f")" ]; then install -m 644 "$PREV/$(basename "$f")" "$f"; else rm -f "$f"; fi
    done
    echo "::error::nginx refused the new $name; the previous files are back and nginx runs as before"
    return 1
  fi
}

need_root() { [ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }; }

case "${1:-}" in
  setup)
    need_root
    user=$(deploy_user)
    [ "$user" != root ] || { echo "$STACK/nginx-pitwall.conf belongs to root; expected the deploy user."; exit 1; }
    [ "$SELF" = "$ROOT_COPY" ] || install -o root -g root -m 755 "$SELF" "$ROOT_COPY"
    rule=$(mktemp)
    echo "$user ALL=(root) NOPASSWD: $ROOT_COPY prod, $ROOT_COPY test" > "$rule"
    visudo -cqf "$rule"
    install -o root -g root -m 440 "$rule" /etc/sudoers.d/pitwall-nginx
    rm -f "$rule"
    echo "  $user may now run $ROOT_COPY"
    "$ROOT_COPY" prod
    if [ -f "$(deploy_home)/f1predict-test/nginx-test.conf" ]; then "$ROOT_COPY" test; fi
    ;;
  prod|test)
    need_root
    install_site "$1"
    ;;
  auto)
    if sudo -n -l "$ROOT_COPY" "$2" >/dev/null 2>&1; then
      sudo -n "$ROOT_COPY" "$2"
      cmp -s "$SELF" "$ROOT_COPY" || echo "::warning::infra/install-nginx.sh changed: run '$SELF setup' once as root on the server."
    elif render "$2" | cmp -s - "$SITES/$(site_file "$2")"; then
      echo "  nginx: up to date"
    else
      echo "::warning::nginx on the server is out of date. Run '$SELF setup' once as root."
    fi
    ;;
  *) echo "usage: $0 setup | prod | test | auto prod|test"; exit 2 ;;
esac
