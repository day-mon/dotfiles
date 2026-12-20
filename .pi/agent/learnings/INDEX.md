# Learnings Index

Flat, atomic engineering and design notes. Keep entries generic — this directory lives in a public dotfiles repo.

## UI & Design

- [Spatial stability (Fitts's Law)](spatial-stability.md) — keep repeated controls (`Next`, `Prev`, close, page buttons) at fixed viewport coordinates across page and state changes.
- [Loading states and when to skip skeletons](loading-states-and-skeletons.md) — pick no loader (<250 ms), crafted branded loader + indeterminate sweep (variable 1–10 s), or low-fidelity macro skeletons (fixed full-page <10 s).
- [Inspector drawer over inline accordion](inspector-drawer-over-accordion.md) — keep dense triage rows fixed-height and open multi-section details in a wide side sheet with lazy tabs and `j`/`k` navigation.
- [Honest status and data-density hygiene](honest-status-and-density.md) — separate `N/A`, `incomplete`, and fetch-unavailable states from `Fail`, `Running`, and empty results; verify dark-mode tokens and cap row chips.

## Frontend & React

- [Preserve scroll on in-list navigation](preserve-scroll-on-pagination.md) — pass `scroll: false` on pagination/filter routes and keep rows mounted during transitions to stop pogo-sticking.
- [Cache once, slice in memory for bounded filters](cache-once-slice-in-memory.md) — fetch bounded slow datasets once per ID, filter/paginate client-side with URL param sync, and bound `staleTime`/polling to non-terminal states.

## Backend & APIs

## Testing & Tooling

## Architecture

## Workflow
