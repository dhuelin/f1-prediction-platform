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
STACK=/opt/pitwall-guru
SITES=/etc/nginx/sites-enabled
REALIP=/etc/nginx/conf.d/cloudflare-realip.conf
PREV=/var/backups/pitwall-nginx

# Whoever owns the deployed files is the deploy user.
deploy_user() { stat -c %U "$STACK/nginx-pitwall.conf"; }
deploy_home() { getent passwd "$(deploy_user)" | cut -d: -f6; }

site_file() { case "$1" in prod) echo nginx-pitwall.conf ;; test) echo nginx-test.conf ;; esac; }
site_name() { case "$1" in prod) echo pitwall.guru ;; test) echo test.pitwall.guru ;; esac; }

# The site as it should be on the server. Refuses anything but the whole, real file:
# nginx also accepts an empty one.
render() {
  local src home; home=$(deploy_home)
  case "$1" in
    prod) src="$STACK/nginx-pitwall.conf" ;;
    test) src="$home/pitwall-guru-test/nginx-test.conf" ;;
  esac
  if [ -L "$src" ] || ! grep -qE "^ *server_name $(site_name "$1")[ ;]" "$src" || [ "$(tail -n 1 "$src")" != "}" ]; then
    echo "::error::$src is missing or incomplete" >&2
    return 1
  fi
  sed "s|/home/DEPLOY_USER|$home|g" "$src"
}

# Whom to believe about the visitor's address. Two downloads: the lists come without
# a line break at the end. Anything but addresses in one of them fails.
cloudflare_ranges() {
  local list ranges
  for list in ips-v4 ips-v6; do
    ranges=$(curl -fsS --max-time 20 "https://www.cloudflare.com/$list") || return 1
    [ -n "$ranges" ] || return 1
    if printf '%s\n' "$ranges" | grep -qvE '^[0-9a-f:.]+/[0-9]+$'; then return 1; fi
    printf '%s\n' "$ranges" | sed 's|^|set_real_ip_from |; s|$|;|'
  done
  printf 'real_ip_header CF-Connecting-IP;\nreal_ip_recursive off;\n'
}

# Replaces a file, or a link to one, in one step: never half a file. nginx does not
# load names that start with a dot.
put() {
  local new; new="$(dirname "$2")/.$(basename "$2").new"
  install -m 644 "$1" "$new" && mv -fT "$new" "$2"
}

restore() {
  local f
  for f in "$site" "$REALIP"; do
    if [ -e "$PREV/$(basename "$f")" ]; then put "$PREV/$(basename "$f")" "$f"; else rm -f "$f"; fi
  done
  echo "::error::nginx was not updated; the previous files are back and nginx runs as before"
}

# Global, because the EXIT trap uses them.
tmp='' site='' changing=''
finish() {
  local status=$?
  trap '' HUP INT TERM
  [ -z "$changing" ] || restore
  rm -rf "$tmp"
  exit "$status"
}

install_site() {
  local f other name; name=$(site_name "$1")
  site="$SITES/$(site_file "$1")"
  # The deploys of production and the test site share the address list and `nginx -t`.
  exec 9>/run/pitwall-nginx.lock
  flock -w 120 9 || { echo "::error::another nginx update is still running"; return 1; }
  tmp=$(mktemp -d)
  trap finish EXIT; trap 'exit 1' HUP INT TERM

  render "$1" > "$tmp/site"
  # Of two definitions nginx uses one and says nothing.
  other=$(grep -lE "^[^#]*server_name([^;]*[[:space:]])?${name//./\\.}[[:space:];]" "$SITES"/* /etc/nginx/conf.d/*.conf 2>/dev/null | grep -vxF "$site" || true)
  [ -z "$other" ] || { echo "::error::$name is also defined in $other; nginx not touched."; return 1; }
  nginx -t || { echo "::error::nginx does not accept its files as they are now; not touched."; return 1; }

  # Backups outside sites-enabled: nginx loads every file in there.
  mkdir -p "$PREV"
  for f in "$site" "$REALIP"; do
    if [ -e "$f" ]; then
      cp -L "$f" "$PREV/$(basename "$f")"
      # What was there before the first run stays.
      [ -e "$PREV/$(basename "$f").first" ] || cp -L "$f" "$PREV/$(basename "$f").first"
    else
      rm -f "$PREV/$(basename "$f")"
    fi
  done

  changing=yes
  if cloudflare_ranges > "$tmp/realip"; then
    put "$tmp/realip" "$REALIP"
    echo "  cloudflare ranges: $(grep -c set_real_ip_from "$REALIP") trusted"
  else
    echo "::warning::could not fetch Cloudflare's ranges; keeping the existing list"
  fi
  put "$tmp/site" "$site"
  nginx -t
  systemctl reload nginx
  changing=''
  echo "  nginx: $(basename "$site") installed"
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
    echo "  changes to the production site (- server, + repository):"
    render prod | diff -u "$SITES/nginx-pitwall.conf" - || true
    "$ROOT_COPY" prod
    if [ -f "$(deploy_home)/pitwall-guru-test/nginx-test.conf" ]; then "$ROOT_COPY" test; fi
    ;;
  prod|test)
    need_root
    install_site "$1"
    ;;
  auto)
    if sudo -n -l "$ROOT_COPY" "$2" >/dev/null 2>&1; then
      cmp -s "$SELF" "$ROOT_COPY" || echo "::warning::infra/install-nginx.sh changed: run '$SELF setup' once as root on the server."
      sudo -n "$ROOT_COPY" "$2"
    elif render "$2" | cmp -s - "$SITES/$(site_file "$2")"; then
      echo "  nginx: up to date"
    else
      echo "::warning::nginx on the server is out of date. Run '$SELF setup' once as root."
    fi
    ;;
  *) echo "usage: $0 setup | prod | test | auto prod|test"; exit 2 ;;
esac
