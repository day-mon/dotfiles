#!/usr/bin/env bash
# swap.sh before|after|stop
#   before: put the HEAD version of FILES in place (the base code)
#   after:  put the working-tree version back (the fix)
#   stop:   restore the fix and stop anything restart() started
# The first call of a run backs up the working tree to $WORK/after-src; record.py deletes it at start.
set -euo pipefail

WORK="$(cd "$(dirname "$0")" && pwd)"
BACKUP="$WORK/after-src"
PIDFILE="$WORK/server.pid"

# ── EDIT ───────────────────────────────────────────────────────────────────────
REPO="${PROOF_REPO:?set PROOF_REPO to the repo root}"
FILES=(
  # path/relative/to/repo/changed_file.py
)

# Restart servers that do not hot-reload. Leave empty when everything reloads on file change.
restart() {
  # cd "$REPO/backend" && nohup .venv/bin/python -m uvicorn app.main:app --port 8000 >"$WORK/server-$1.log" 2>&1 &
  # echo $! >"$PIDFILE"
  # for _ in $(seq 1 60); do curl -sf -o /dev/null http://127.0.0.1:8000/health && return; sleep 1; done
  # echo "server did not start"; exit 1
  :
}

# One curl that shows the fix (status, Location header, body snippet). Printed after each swap.
preflight() {
  # curl -s -o /dev/null -w '%{http_code} %header{location}' http://127.0.0.1:3000/some/link
  :
}
# ── end EDIT ───────────────────────────────────────────────────────────────────

stop_server() {
  [ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null || true
  rm -f "$PIDFILE"
}

[ "${#FILES[@]}" -gt 0 ] || { echo "swap.sh: set FILES"; exit 1; }
cd "$REPO"
if [ ! -d "$BACKUP" ]; then
  for f in "${FILES[@]}"; do mkdir -p "$BACKUP/$(dirname "$f")"; cp "$f" "$BACKUP/$f"; done
fi

stop_server
case "${1:?before|after|stop}" in
  before) for f in "${FILES[@]}"; do git show "HEAD:$f" >"$f"; done ;;
  after | stop) for f in "${FILES[@]}"; do cp "$BACKUP/$f" "$f"; done ;;
  *) echo "usage: swap.sh before|after|stop"; exit 1 ;;
esac

if [ "$1" = stop ]; then
  git diff --stat -- "${FILES[@]}"
  exit 0
fi

restart "$1"
sleep 3
echo "$1 preflight: $(preflight)"
