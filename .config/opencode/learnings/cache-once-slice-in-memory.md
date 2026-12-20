# Cache once, slice in memory for bounded filters

- **Rule**: When a detail view loads a bounded item set (hundreds to ~1,000 items) from a slow API, fetch and cache the full set once per entity ID and run filter, search, and pagination in memory.
- **When you hit it**: Toggling filter chips, changing difficulty/status tabs, or typing in search triggers multi-second server round-trips on already-fetched data.
- **Fix**:
  - Cache the full bounded dataset per ID, compute filtered subsets and page slices client-side, and wrap search input with `useDeferredValue` or a short debounce for summary counts.
  - Mirror active filters and page in URL search params with shallow client updates so links stay shareable without re-fetching.
  - Set `staleTime: Infinity` only for immutable terminal states (`completed`, `failed`); use a bounded `staleTime` for mutable states and poll strictly while `running`.
- **See also**: [Honest status and data-density hygiene](honest-status-and-density.md)
