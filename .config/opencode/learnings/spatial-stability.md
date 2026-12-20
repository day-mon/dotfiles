# Spatial stability (Fitts's Law)

- **Rule**: Keep repeated controls (`Next`, `Prev`, close, page buttons) at fixed viewport coordinates across page and state changes so users can click repeatedly without re-aiming.
- **When you hit it**: Clicking `Next` on a paginated list or drawer causes the button to jump vertically (variable row heights or a partial last page) or horizontally (growing counters like `9 / 60` → `10 / 60`, or page lists changing slot count).
- **Fix**:
  - Pin pagination in a single sticky bottom bar (`sticky bottom-0`) instead of floating under variable-length content.
  - Use a constant-width page-slot window (e.g., always 7 slots once total pages exceed 7) and fixed `min-w-*` widths with `tabular-nums` on counters and buttons.
  - Lock row heights with explicit height + single-line `truncate`/`line-clamp`, and reserve `min-height` for a full page on multi-page lists.
- **See also**: [Preserve scroll on in-list navigation](preserve-scroll-on-pagination.md), [Inspector drawer over inline accordion](inspector-drawer-over-accordion.md)
