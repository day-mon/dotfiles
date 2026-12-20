#!/usr/bin/env bash
# Block until record.py reports the SSO login is done. Run in the foreground right after starting
# the recording, so the agent stays in the turn while the user signs in.
# Exit 0: signed in (or the run already finished). Exit 1: the run failed or the wait timed out.
set -uo pipefail

STATE="$(cd "$(dirname "$0")" && pwd)/state"
TIMEOUT_S="${1:-660}"
start=$(date +%s)
announced=""

while :; do
  elapsed=$(( $(date +%s) - start ))
  if [ -e "$STATE/signed-in" ] || [ -e "$STATE/done" ]; then
    echo "signed in after ${elapsed}s; recording continues unattended"
    exit 0
  fi
  if [ -e "$STATE/failed" ]; then
    echo "recording failed after ${elapsed}s; read results.txt in the newest recording-* directory"
    exit 1
  fi
  if [ -e "$STATE/login-required" ] && [ -z "$announced" ]; then
    echo "login required: sign in inside the Chromium window the script opened (not your normal browser)"
    announced=1
  fi
  if [ "$elapsed" -ge "$TIMEOUT_S" ]; then
    echo "gave up after ${elapsed}s; state: $(ls "$STATE" 2>/dev/null | tr '\n' ' ')"
    exit 1
  fi
  [ $(( elapsed % 15 )) -eq 0 ] && echo "waiting for login (${elapsed}s)"
  sleep 1
done
