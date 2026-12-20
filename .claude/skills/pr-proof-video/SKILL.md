---
name: pr-proof-video
description: Record a before/after proof video for any pull request against a local stack with Playwright. One browser session, code swapped between passes, a live URL bar and captions, a results file, a blocking wait for the one SSO login, and frames checked before sharing. Use when asked to prove a fix on video, record a PR demo, attach visual evidence to a PR, or "test it locally like last time".
---

# PR proof video

Produce one video that shows the bug on the base code, then the fix on the branch, for the same steps, in the same browser session. A reviewer should understand the result from the video and a short table without running anything.

## Output

- `<slug>-before-after.mp4`, where `<slug>` is the ticket key or a short name. The before pass comes first, then the after pass. Every frame shows the live URL and a caption naming the pass, the step, and ✅ or ❌.
- `results.txt`: one `PASS` or `FAIL` line per step with the landing URL and the outcome detail.
- A side-by-side PNG of the key before and after frames, used to check the result, not posted.
- Final files copied to `~/Desktop/<slug>/`. Never leave the only copy in `/tmp`.

## Workflow

1. **Write the scenario table first.** List each step: the URL, the starting state (signed in, signed out, no access), and the expected outcome before and after. Include at least one regression check (an unchanged path still works) and one permission check when the change touches access. Done when every acceptance criterion maps to a row.
2. **Bring up the local stack** from the project's own README or compose file. Done when every service the steps touch answers a health check.
3. **Make the outcome visible.** When the page under test does not show the thing being fixed (a URL it received, a header, an iframe or not), put a stand-in in front of it. `scripts/echo_app.py` prints the path it received and whether it rendered top-level or inside an iframe. Done when a curl to the stand-in shows the value.
4. **Copy and edit the templates.** Copy `scripts/` into `/tmp/<slug>/`. In `swap.sh`, set `FILES` to the changed source files and set `restart` for servers that do not hot-reload. In `record.py`, edit the block marked `EDIT`: `BASE`, the sign-in check, `landed()`, and `SCENARIOS`. Done when `uv run --no-project python -c "import ast; ast.parse(open('record.py').read())"` passes.
5. **Preflight without a browser.** Run `PROOF_REPO=<repo root> bash swap.sh after`, curl the key URL, and confirm the response changed the way the fix intends. Run `bash swap.sh before` and confirm it did not. Then `bash swap.sh stop`. Done when both curls match the table.
6. **Record, then wait for the login in the foreground.** Tell the user in one line that a separate **Chromium** window will open, that it is not their normal browser, and that they sign in there once. Start `PROOF_REPO=<repo root> PROOF_WORK=/tmp/<slug> PROOF_SLUG=<slug> uv run record.py` with `bg_run`. Immediately run `bash /tmp/<slug>/wait_for_login.sh` as a foreground command with a 15-minute tool timeout. Do not end the turn until it exits. Done when it prints `signed in`.
7. **Check the evidence after the run finishes.** Read `results.txt`, look at the per-step screenshots, and stack the key before and after frames with `ffmpeg ... -filter_complex vstack`. Confirm the URL bar and the page agree with every `PASS` and `FAIL`. Done when every row is confirmed from a frame, not from the log.
8. **Deliver.** Convert to mp4 (`-c:v libx264 -pix_fmt yuv420p -movflags +faststart`), copy it and `results.txt` to `~/Desktop/<slug>/`, embed the recording in the PR with `gh --attach` (see the rule below), and give the user the before and after table for the PR description.

## Rules

Each rule comes from a run that failed without it.

- **Run both passes in one browser session.** `record.py` calls `swap.sh` between passes instead of relaunching the browser. SSO session cookies live only as long as the browser process, so a second launch lands on a login page mid-recording.
- **Use bundled Chromium with a dedicated persistent profile.** Do not attach to the user's everyday browser over CDP (Chrome, Dia, Arc). Chrome 136+ refuses remote debugging on the default profile, attached tabs open in the background, and Playwright lost track of the tab across the SSO redirect.
- **Force one SSO login at the start, then never again.** A persistent profile can hold app tokens without a live SSO session. The template clears the app's storage, triggers the login, brings the window to the front, and waits once, so every later signed-out step completes unattended.
- **Stay in the turn until the login is confirmed.** Run `wait_for_login.sh` in the foreground right after starting the recording. Ending the turn while the user is at the login screen turns into rounds of "are you signed in?".
- **Ask the page, not `page.url`.** `page.url` can stay on the SSO page after the tab has returned to the app. Detect state with `wait_for_function(..., timeout=...)` inside each tab, and scan every tab: SSO helpers such as Okta FastPass can finish the login in a new tab.
- **Never call `page.evaluate` bare.** It has no timeout and throws "Execution context was destroyed" during client-side redirects. Use `evaluate_settled` from the template.
- **Log progress every 5 seconds.** The template prints the step, `goto returned`, the outcome, and the current URL while waiting. A silent wait cannot be diagnosed without killing the run.
- **Recreate the swap backup on every run.** `record.py` deletes `after-src/` at start. A stale backup restores old code over newer edits. After the run, check that the working tree still holds the fix.
- **Restore the code even when the run dies.** `record.py` calls `swap.sh stop` in `finally`. After `bg_kill` or `pkill`, run `bash swap.sh stop` yourself and check `git diff --stat`.
- **Keep the last good recording.** Each run writes to `recording-<timestamp>/`. Do not delete an earlier run's directory until the new one passes.
- **Scope destructive steps.** Clear cookies by name and domain, never by name alone. Undo any database, cache, or flag change in the same scenario's `teardown`.
- **Believe the user about what they see.** If they say they are signed in and the run still waits, look for a stale `page.url`, a second tab, or a sign-in check that does not match the app, before asking again.

## Time budget

About 15 minutes to adapt the templates for a new change, about 3 minutes per run, and one user action: a single SSO login. If a run fails twice on the same step, stop and test the premise (`principle-attack-the-premise`) before a third attempt.

## Files

- `scripts/record.py`: the Playwright harness. Edit only the block marked `EDIT`.
- `scripts/swap.sh`: swaps the changed files between `HEAD` and the working tree, restarts what does not hot-reload, and prints a preflight curl.
- `scripts/wait_for_login.sh`: blocks until `record.py` reports `signed-in`, `failed`, or a timeout.
- `scripts/echo_app.py`: a stand-in upstream that prints the received path and whether it rendered in an iframe.

## Embedding media in the PR

`gh` ≥ 2.99 uploads media as GitHub user-attachments, so the recording lands
in the PR without a browser (changelog: "GitHub CLI media in issues, pull
requests, and comments", 2026-09-01):

```
gh pr edit 23 --body-file body.md \
  --attach ./<slug>-before-after.mp4 \
  --attach "./key-frames.png#before state, login error highlighted"
```


- Run from the directory holding the `--body-file`, the mp4, and the PNG; the
  flag paths and the references in the body must spell the paths the same way.
- `--attach` rewrites `![alt](./key-frames.png)` image references in place, but a
  bare video path line is NOT rewritten — the player is appended to the end of
  the body instead. To place the player inline: keep `./<slug>-before-after.mp4`
  on its own line as a placeholder, upload, then edit the body once more and move
  the bare `user-attachments` URL onto that line, keeping exactly one copy.
- Videos render as a player and cannot carry alt text; PNGs take `#alt text` in
  the flag.
- After editing, verify the body: one `user-attachments` URL for the video on its
  own line, one referenced image, and zero leftover local-path references
  (`gh pr view <n> --json body -q .body | grep -n "user-attachments\|\./"`).

## PR description

Add a "Before vs after" table (step, before, after) and the recording under the test summary — embedded, not linked: use the `gh --attach` flow above so reviewers press play on the PR page. Say which parts were stand-ins (for example, the echo app instead of the real upstream) and add a post-deploy spot check under "Post-PR Activities".
