#!/usr/bin/env -S uv run --quiet
"""Archive OpenCode sessions that have gone unused for N days (default 7).

Runs via the opencode CLI against the running server so the normal archive
events and caches are updated. Set AUTO_ARCHIVE_DAYS to change the threshold
and AUTO_ARCHIVE_DRY_RUN=1 to only report.
"""

import json
import os
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

DAYS = float(os.environ.get("AUTO_ARCHIVE_DAYS", "7"))
DRY_RUN = os.environ.get("AUTO_ARCHIVE_DRY_RUN", "") not in ("", "0", "false", "no")
VERBOSE = os.environ.get("AUTO_ARCHIVE_VERBOSE", "") not in ("", "0", "false", "no")
OPENCODE_BIN = os.environ.get("OPENCODE_BIN") or str(
    Path.home() / ".opencode" / "bin" / "opencode"
)

now_ms = int(time.time() * 1000)
cutoff_ms = now_ms - int(DAYS * 24 * 60 * 60 * 1000)


def api(method: str, path: str, data: dict | None = None):
    cmd = [OPENCODE_BIN, "api", method, path]
    if data is not None:
        cmd += ["--data", json.dumps(data)]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(
            f"{method} {path} failed: {(result.stderr or result.stdout).strip()[:400]}"
        )
    out = result.stdout.strip()
    return json.loads(out) if out else None


def list_sessions():
    sessions = []
    seen = set()
    cursor = None
    while True:
        query = "archived=false&order=desc&limit=50"
        if cursor:
            query = "cursor=" + urllib.parse.quote(cursor, safe="")
        page = api("get", f"/api/session?{query}") or {}
        for session in page.get("data") or []:
            sid = session.get("id")
            if sid and sid not in seen:
                seen.add(sid)
                sessions.append(session)
        cursor = (page.get("cursor") or {}).get("next")
        if not cursor:
            return sessions


def last_used_ms(session):
    times = session.get("time") or {}
    return max(
        int(times.get("updated") or 0),
        int(times.get("viewed") or 0),
        int(times.get("idle") or 0),
        int(times.get("busy") or 0),
    )


def main():
    current = os.environ.get("OPENCODE_SESSION_ID")
    sessions = list_sessions()
    stale = []
    for session in sessions:
        sid = session.get("id")
        if not sid or sid == current:
            continue
        if last_used_ms(session) < cutoff_ms:
            stale.append(sid)

    archived = 0
    failed = 0
    for sid in stale:
        if VERBOSE or DRY_RUN:
            print(f"{'would archive' if DRY_RUN else 'archiving'} {sid}")
        if DRY_RUN:
            continue
        try:
            api("patch", f"/api/session/{sid}", {"archived": True})
            archived += 1
        except Exception as exc:
            failed += 1
            print(f"failed {sid}: {exc}", file=sys.stderr)

    if DRY_RUN:
        print(
            f"dry-run: would archive {len(stale)} of {len(sessions)} sessions (>{DAYS:g}d unused)"
        )
    else:
        print(
            f"auto-archive: archived {archived}, failed {failed}, "
            f"stale {len(stale)}, scanned {len(sessions)} (>{DAYS:g}d unused)"
        )
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
