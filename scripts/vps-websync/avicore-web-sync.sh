#!/bin/bash
# AviCore web sync - keeps avicore.pro/admin and avicore.pro/crew on the same
# version as the Firebase sites (Capt. Weera, 25 Dec 2026: "every deploy goes
# to both the old and the new address").
#
# Runs on the VPS every 2 minutes (systemd timer avicore-web-sync.timer).
# GitHub Actions deploys to Firebase and, beside each site, publishes
#   /vps/<app>-version.txt   and   /vps/<app>-site.tar.gz
# This script reads the version, and when it differs from what is installed,
# downloads the package, checks it, and swaps it in. The folder it replaces is
# kept as <root>.prev, so a bad update can be undone by hand:
#   mv <root> <root>.bad && mv <root>.prev <root>
# Nothing is pushed into the VPS and no key is kept anywhere: it only pulls
# public files.
set -uo pipefail

CONF=${AVI_WEB_SYNC_CONF:-/etc/avicore-web-sync.conf}
STATE=${AVI_WEB_SYNC_STATE:-/var/lib/avicore-web-sync}
[ -f "$CONF" ] || { echo "No $CONF - run the installer first"; exit 1; }
. "$CONF"
mkdir -p "$STATE"

sync_one() {
  local name=$1 base=$2 root=$3
  [ -n "$root" ] && [ -d "$root" ] || { echo "$name: no folder set - skipped"; return; }
  local want have tmp got owner
  want=$(curl -fsS --max-time 30 "$base/vps/$name-version.txt?t=$(date +%s)" | tr -d '[:space:]') \
    || { echo "$name: could not read the version (network?) - will retry"; return; }
  [[ "$want" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$name: unexpected version '$want' - skipped"; return; }
  have=$(cat "$STATE/$name.version" 2>/dev/null || true)
  [ "$want" = "$have" ] && return

  tmp=$(mktemp -d)
  if ! curl -fsS --max-time 600 -o "$tmp/site.tgz" "$base/vps/$name-site.tar.gz?v=$want"; then
    echo "$name: download failed - will retry"; rm -rf "$tmp"; return
  fi
  mkdir "$tmp/new"
  if ! tar -xzf "$tmp/site.tgz" -C "$tmp/new" 2>/dev/null; then
    echo "$name: package is not a valid archive - skipped"; rm -rf "$tmp"; return
  fi
  # Must be the app: an index.html with the React root, and the version it says.
  grep -q 'id="root"' "$tmp/new/index.html" 2>/dev/null \
    || { echo "$name: package has no app index.html - skipped"; rm -rf "$tmp"; return; }
  got=$(sed -n 's/.*"version":"\([^"]*\)".*/\1/p' "$tmp/new/version.json" 2>/dev/null)
  [ "$got" = "$want" ] || { echo "$name: package is '$got', expected $want - skipped"; rm -rf "$tmp"; return; }

  owner=$(stat -c %U:%G "$root")
  rm -rf "$root.new" "$root.prev"
  mv "$tmp/new" "$root.new"
  chown -R "$owner" "$root.new"
  find "$root.new" -type d -exec chmod 755 {} +
  find "$root.new" -type f -exec chmod 644 {} +
  mv "$root" "$root.prev" && mv "$root.new" "$root"
  echo "$want" > "$STATE/$name.version"
  rm -rf "$tmp"
  echo "$name: updated ${have:-(first install)} -> $want in $root"
}

sync_one admin "${ADMIN_BASE:-https://avicore-admin.web.app}" "${ADMIN_ROOT:-}"
sync_one crew  "${CREW_BASE:-https://avicore-crew.web.app}"  "${CREW_ROOT:-}"
