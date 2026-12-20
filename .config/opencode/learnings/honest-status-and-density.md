# Honest status and data-density hygiene

- **Rule**: Never conflate missing, unapplicable, stalled, or failed-to-load states with real failures, live work, or empty results.
- **When you hit it**: Unapplicable checks render as red `Fail`, stalled jobs pulse as `Running`, a failed secondary fetch silently renders an empty state, or dark mode drops semantic colors.
- **Fix**:
  - Keep `N/A` / `not graded` neutral; reserve destructive red strictly for actual failures, and never communicate status by color alone.
  - Transition runs without an end timestamp past a sensible threshold to `incomplete` so live indicators and polling stop.
  - Surface secondary read failures as explicit non-blocking unavailable banners instead of caching empty arrays; cap per-row chips (`max 3 + +N`) and shorten opaque URIs with full text in `title`.
  - Define every semantic color token (including `--destructive`) in both light and dark themes, and bind webfont variables on `<html>` with `font-sans` on `<body>`.
