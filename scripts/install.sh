#!/usr/bin/env bash
# Installs Noxxaz as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [-b BINARY] [-e] [-s] [-a] [-c] [-u] [-h]
#   -b BINARY  binary to install (default bin/noxxaz; run "make build" first)
#   -e         enable and start the service (and the certificate watcher)
#   -s         build and load the SELinux policy (needs selinux-policy-devel)
#   -a         install and load the AppArmor profile
#   -c         generate a self-signed certificate in /etc/noxxaz/tls if none
#              exists (the TLS configuration is then installed)
#   -u         uninstall (keeps /var/lib/noxxaz, the high scores, and
#              /etc/noxxaz; remove those by hand to delete everything)
#
# What is installed:
#   /usr/local/bin/noxxaz                    the server (static binary)
#   /etc/noxxaz/noxxaz.json                   configuration (never overwritten)
#   /etc/noxxaz/tls/                         certificates (scripts/gen-selfsigned.sh,
#                                           scripts/letsencrypt.sh)
#   /etc/systemd/system/noxxaz.service       the hardened unit
#   /etc/systemd/system/noxxaz-certs-reload.{path,service}
#   /var/lib/noxxaz                          high scores (StateDirectory)
#   /var/lib/noxxaz-acme                     ACME HTTP-01 webroot
#   /usr/local/share/doc/noxxaz              documentation
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
bin=$here/bin/noxxaz enable=0 selinux=0 apparmor=0 selfsigned=0 uninstall=0
while getopts "b:esacuh" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    e) enable=1 ;;
    s) selinux=1 ;;
    a) apparmor=1 ;;
    c) selfsigned=1 ;;
    u) uninstall=1 ;;
    *) sed -n '2,23p' "$0"; exit 1 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo $0)" >&2; exit 1; }
have_systemd=0; [ -d /run/systemd/system ] && have_systemd=1

if [ "$uninstall" = 1 ]; then
  if [ "$have_systemd" = 1 ]; then
    systemctl disable --now noxxaz.service noxxaz-certs-reload.path 2>/dev/null || true
  fi
  rm -f /etc/systemd/system/noxxaz.service /etc/systemd/system/noxxaz-certs-reload.path \
        /etc/systemd/system/noxxaz-certs-reload.service /usr/local/bin/noxxaz \
        /etc/letsencrypt/renewal-hooks/deploy/noxxaz.sh
  rm -rf /usr/local/share/doc/noxxaz
  [ "$have_systemd" = 1 ] && systemctl daemon-reload
  if command -v semodule >/dev/null && semodule -l 2>/dev/null | grep -qw noxxaz; then
    semodule -r noxxaz || true
  fi
  if [ -f /etc/apparmor.d/usr.local.bin.noxxaz ]; then
    apparmor_parser -R /etc/apparmor.d/usr.local.bin.noxxaz 2>/dev/null || true
    rm -f /etc/apparmor.d/usr.local.bin.noxxaz
  fi
  echo "Noxxaz removed. Kept: /etc/noxxaz (configuration, certificates), /var/lib/noxxaz (high scores)."
  exit 0
fi

[ -x "$bin" ] || { echo "$bin not found: run 'make build' first or pass -b" >&2; exit 1; }
"$bin" -version

# 1. the service account: no shell, no home, no login
if ! getent group noxxaz >/dev/null; then groupadd --system noxxaz; fi
if ! getent passwd noxxaz >/dev/null; then
  useradd --system --gid noxxaz --home-dir /var/lib/noxxaz --no-create-home \
          --shell /usr/sbin/nologin --comment "Noxxaz" noxxaz
fi

# 2. files
install -D -m 0755 -o root -g root "$bin" /usr/local/bin/noxxaz
install -d -m 0750 -o root -g noxxaz /etc/noxxaz
install -d -m 0750 -o root -g noxxaz /etc/noxxaz/tls
install -d -m 0700 -o noxxaz -g noxxaz /var/lib/noxxaz
install -d -m 0755 -o root -g root /var/lib/noxxaz-acme

if [ "$selfsigned" = 1 ] && [ ! -f /etc/noxxaz/tls/fullchain.pem ]; then
  "$here/scripts/gen-selfsigned.sh" -o /etc/noxxaz/tls "$(hostname -f 2>/dev/null || hostname)" localhost
fi
if [ -f /etc/noxxaz/tls/privkey.pem ]; then
  chown root:noxxaz /etc/noxxaz/tls/privkey.pem /etc/noxxaz/tls/fullchain.pem
  chmod 0640 /etc/noxxaz/tls/privkey.pem
  chmod 0644 /etc/noxxaz/tls/fullchain.pem
fi

if [ ! -f /etc/noxxaz/noxxaz.json ]; then
  if [ -f /etc/noxxaz/tls/fullchain.pem ]; then
    src=$here/configs/noxxaz.json      # HTTPS on 8443, redirect + ACME on 8080
  else
    src=$here/configs/noxxaz-plain.json # plain HTTP on 8080
  fi
  install -m 0640 -o root -g noxxaz "$src" /etc/noxxaz/noxxaz.json
  echo "installed /etc/noxxaz/noxxaz.json (from $(basename "$src"))"
else
  echo "keeping existing /etc/noxxaz/noxxaz.json"
fi

install -d -m 0755 /usr/local/share/doc/noxxaz
install -m 0644 "$here"/docs/*.md "$here/README.md" "$here/LICENSE" /usr/local/share/doc/noxxaz/
install -m 0644 "$here/configs/noxxaz.json" /usr/local/share/doc/noxxaz/noxxaz.json.example

# 3. systemd
if [ "$have_systemd" = 1 ]; then
  install -m 0644 "$here"/deploy/systemd/noxxaz.service \
                  "$here"/deploy/systemd/noxxaz-certs-reload.path \
                  "$here"/deploy/systemd/noxxaz-certs-reload.service /etc/systemd/system/
  systemctl daemon-reload
fi

# 4. mandatory access control (optional)
if [ "$selinux" = 1 ]; then
  (cd "$here/deploy/selinux" && ./build.sh)
fi
if [ "$apparmor" = 1 ]; then
  install -m 0644 "$here/deploy/apparmor/usr.local.bin.noxxaz" /etc/apparmor.d/
  apparmor_parser -r /etc/apparmor.d/usr.local.bin.noxxaz
fi

# 5. check and start
runuser -u noxxaz -- /usr/local/bin/noxxaz -config /etc/noxxaz/noxxaz.json -check-config
if [ "$enable" = 1 ] && [ "$have_systemd" = 1 ]; then
  systemctl enable --now noxxaz.service
  [ -f /etc/noxxaz/tls/fullchain.pem ] && systemctl enable --now noxxaz-certs-reload.path
  systemctl --no-pager status noxxaz.service | head -5 || true
else
  echo "start with: systemctl enable --now noxxaz.service"
fi
echo "Done. Check the sandbox with: systemd-analyze security noxxaz.service"
