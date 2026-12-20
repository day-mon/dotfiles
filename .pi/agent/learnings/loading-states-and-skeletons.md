# Loading states and when to skip skeletons

- **Rule**: Match the loading indicator to wait duration and layout predictability — skip skeletons on fast loads, variable layouts, and data-dense internal dashboards.
- **When you hit it**: Over-detailed bar/pill skeletons flash on sub-second loads, mismatch the real layout on swap, or make multi-second data fetches feel slower than a clean loader.
- **Fix**:
  - Under ~250–300 ms: show nothing (delay loaders ~250 ms to avoid flicker).
  - 1–10 s with variable or data-heavy layouts: render real page chrome immediately and pair a crafted branded loader with a thin indeterminate sweep bar — Viget's 2015 study (n=106) found novel branded loaders beat generic spinners on wait tolerance and abandonment, while Viget's 2017 test (n=136) found skeletons scored worse than spinners on perceived wait.
  - Reserve skeletons for full-page loads under 10 s with a fixed, predictable layout and progressive reveal, keeping placeholders low-fidelity (macro blocks only, never per-chip replicas).
  - Use a determinate progress bar only for real measurable steps (>10 s or multi-stage jobs); otherwise show an indeterminate bar or elapsed `tabular-nums` timer.
- **See also**: [Preserve scroll on in-list navigation](preserve-scroll-on-pagination.md)
