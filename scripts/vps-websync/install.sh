#!/bin/bash
# One-time setup on the VPS (run as root in the hPanel Browser terminal):
#   curl -fsSL https://avicore-admin.web.app/vps/install-web-sync.sh | bash
# Finds the folders nginx serves avicore.pro/admin and avicore.pro/crew from
# (the folder whose index.html is the page that is live right now), writes
# /etc/avicore-web-sync.conf, installs the sync script + a 2-minute timer, and
# runs the first sync. Safe to run again.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }

find_root() {
  local app=$1 asset dirs
  asset=$(curl -fsS --max-time 30 "https://avicore.pro/$app/" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1 || true)
  [ -n "$asset" ] || { echo ""; return; }
  dirs=$(grep -rlsF --include=index.html --exclude-dir=node_modules --exclude-dir=.git \
           "$asset" /var/www /srv /opt /home /usr/share/nginx /root 2>/dev/null | xargs -r -n1 dirname | sort -u \
         | grep -v '\.prev$' | grep -v '\.new$' || true)
  [ "$(printf '%s\n' "$dirs" | grep -c .)" = 1 ] && echo "$dirs" || { echo "$dirs" >&2; echo ""; }
}

if [ -f /etc/avicore-web-sync.conf ]; then
  . /etc/avicore-web-sync.conf
fi
ADMIN_ROOT=${ADMIN_ROOT:-$(find_root admin)}
CREW_ROOT=${CREW_ROOT:-$(find_root crew)}
echo "avicore.pro/admin  -> ${ADMIN_ROOT:-NOT FOUND}"
echo "avicore.pro/crew   -> ${CREW_ROOT:-NOT FOUND}"
if [ -z "$ADMIN_ROOT" ] || [ -z "$CREW_ROOT" ]; then
  echo "Could not find one of the folders for sure. Set them by hand, e.g.:"
  echo "  ADMIN_ROOT=/var/www/avicore/admin CREW_ROOT=/var/www/avicore/crew bash install-web-sync.sh"
  exit 1
fi

cat > /etc/avicore-web-sync.conf <<CONF
# Folders nginx serves avicore.pro/admin and avicore.pro/crew from.
ADMIN_ROOT=$ADMIN_ROOT
CREW_ROOT=$CREW_ROOT
CONF

curl -fsSL -o /usr/local/bin/avicore-web-sync "https://avicore-admin.web.app/vps/avicore-web-sync.sh?t=$(date +%s)"
chmod 755 /usr/local/bin/avicore-web-sync

cat > /etc/systemd/system/avicore-web-sync.service <<'UNIT'
[Unit]
Description=AviCore web sync (avicore.pro/admin + /crew follow the Firebase deploys)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/avicore-web-sync
UNIT

cat > /etc/systemd/system/avicore-web-sync.timer <<'UNIT'
[Unit]
Description=Check for a new AviCore web version every 2 minutes

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now avicore-web-sync.timer
/usr/local/bin/avicore-web-sync
echo "Done. Log: journalctl -u avicore-web-sync -n 20 --no-pager"
