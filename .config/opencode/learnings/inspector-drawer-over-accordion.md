# Inspector drawer over inline accordion

- **Rule**: For dense triage lists with multi-section item details, keep rows compact and fixed-height and open full details in a wide side-sheet inspector instead of expanding accordions inline.
- **When you hit it**: Expanding rubrics, sources, logs, or forms inside list rows blows up scroll height, breaks list scanability, and shifts pagination controls.
- **Fix**:
  - Render scannable fixed-height rows (index, status/tier badges, clamped preview) that open a wide right-side `Sheet`.
  - Split drawer content into 2–3 focused tabs and lazy-fetch heavy tabs (e.g., raw traces) only when that tab is active (`enabled: isOpen && tab === "trace"`).
  - Pin `Prev`/`Next` (fixed width + `tabular-nums`) and the primary triage action in a sticky drawer footer, bind `j`/`k` shortcuts (ignoring form inputs), and skip animations on rapid item-to-item steps.
- **See also**: [Spatial stability (Fitts's Law)](spatial-stability.md)
