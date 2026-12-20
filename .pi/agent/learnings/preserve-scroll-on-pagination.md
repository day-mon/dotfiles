# Preserve scroll on in-list navigation

- **Rule**: Changing pages or filters inside the same list must keep the viewport scroll position steady instead of jumping back to the top ("pogo-sticking").
- **When you hit it**: Clicking `Next` or toggling a filter resets `scrollY` to `0`, forcing the user to scroll down past headers and filters again to reach the next row or button.
- **Fix**:
  - Pass `{ scroll: false }` on `router.push` and `scroll={false}` on `<Link>` for every pagination and filter change; reserve `scroll: true` for true cross-view navigation.
  - During pending transitions (`useTransition`), keep the current rows mounted at reduced opacity with a thin top progress sweep instead of replacing the table with a short placeholder.
- **See also**: [Spatial stability (Fitts's Law)](spatial-stability.md)
