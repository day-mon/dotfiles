---
name: jj
description: Use in Jujutsu (jj) repos or when the user mentions jj. Covers the auto-snapshotted working copy, splitting/squashing/absorbing logical commits, bookmarks, and pushing safely.
---

# jj (Jujutsu)

Jujutsu replaces the Git staging area. The working copy is itself a commit (`@`). Every `jj` command snapshots all working-copy changes into `@` and amends it in place. Nothing is ever left uncommitted.

## Detect the repo

- `.jj/` exists or `jj root` succeeds → use jj.
- In a jj repo do not run mutating git commands (`git add`, `git commit`, `git reset`, `git checkout`, `git stash`). Read-only `git log` etc is fine; use jj for everything else. Colocated repos keep `.git`, but jj owns working-copy state.
- Plain git repo → use git.

## Inspect

- `jj st` — status; also snapshots current edits into `@`
- `jj diff` — diff of `@` vs parent; `jj diff -r <rev>`
- `jj log -n 10` — graph; `@` = working copy, `@-` = parent
- `jj show <rev>`

## Logical commits

- Describe current change: `jj describe -m "type(scope): summary"` (alias `jj desc -m ...`)
- Finish current change and start the next: `jj new` (empty `@` on top; previous commit stays)
- Finish + describe in one step: `jj commit -m "type(scope): summary"` (describes `@`, creates new empty `@`)
- Split mixed changes in `@`:
  - `jj split <paths...> -m "message"` — non-interactive, file-level. Those paths become the parent commit; the remaining changes become a new child `@`.
  - `jj split` — interactive hunk editor; only if the user can interact.
- Fold changes into the parent (`@-`):
  - `jj squash <paths...>` — move only those paths' changes into `@-` (non-interactive)
  - `jj squash` — fold all of `@` into `@-`
  - `jj squash -i` — interactive hunks
- Fix an earlier commit while continuing on top: edit files in `@`, then `jj absorb` — moves each hunk into the mutable ancestor that last touched those lines. Or `jj squash --into <rev> <paths...>`.
- Edit an older commit directly: `jj edit <rev>` sets `@` to it; edits auto-amend it; then `jj new` at the tip. Rewrites descendants; local only.
- Undo / recover:
  - `jj undo` — undo the last operation
  - `jj op log` / `jj op restore <op-id>` — reach any prior state
  - `jj evolog` — previous versions of a change
  - `jj restore <paths...>` — discard working-copy changes in those paths back to parent
- Never make manual "backup" copies of files; snapshots are automatic.

## Bookmarks and pushing (only when the user asks)

- bookmarks are branches: `jj bookmark list`, `jj bookmark set main -r @-`
- `jj git fetch` — update remotes
- `jj git push --bookmark main` — push a bookmark
- do not push `@` while still editing it: finish with `jj new`, point the bookmark at the completed commit (`@-`), then push
- never run `jj git push` unless the user explicitly asks

## Conflicts

Fix conflict markers in the files, then `jj st`; or run `jj resolve` for a merge tool.

## When an agent edits files

1. After edits run `jj st` (or any jj command) to snapshot. The change is now in `@`.
2. If the task is a complete logical change, run `jj describe -m "..."` then `jj new` — unless the user wants it left in the current change.
3. Report the change id/commit summary, not "uncommitted changes".
