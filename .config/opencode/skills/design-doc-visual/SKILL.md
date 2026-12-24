---
name: design-doc-visual
description: Builds visual design docs as one self-contained HTML page in a Notion-style look (outlined objects, light blue arrows, beige JSON panels with lines from each field to its meaning), written for a reader with ADHD and dyslexia - pictures first, very few words, details hidden until clicked. Use whenever the user asks for a design doc, a visual design doc, an architecture explainer, a "how does X work" page, a system map, or a visual version of an existing plan, RFC or markdown design. Not for quick inline sketches in chat (use show-me) or for decision records (use writing-adrs).
---

# Visual design docs

Build design docs as one HTML file in a fixed Notion-style look. The reader has ADHD and dyslexia. Pictures carry the meaning. Words only label the pictures. Anything longer is hidden behind a click.

Start from `assets/template.html`. Read `references/style.md` before drawing anything new.

## Word budgets (hard limits)

| Where | Limit |
| --- | --- |
| Page title | 2 to 4 words |
| Summary under the title | 1 sentence, 12 words max |
| "In 30 seconds" box | 3 rows: what it does, what changes, what to decide. 10 words max each |
| Section heading | A plain question, 5 words max ("What talks to what?") |
| Section lead | 1 sentence, 12 words max |
| Box in a diagram | Title plus 1 fact, 4 words max each |
| Arrow label | Step number plus 1 to 3 words. Put the exact path in the step details |
| Table cell | 6 words max |
| Step row | Title 4 words max. Input and output 3 words max each |
| Step details (hidden) | 8 words max per field |
| Anything longer | Goes in a closed `<details class="more">` |

If a fact does not fit its budget, move it into the step details or cut it. Never shrink the font to fit more words.

## Workflow

1. **Gather facts.** Read the code, configs and any written design. Record exact names: endpoints, fields, tables, env vars, timeouts, limits. Never invent a field, limit or behavior. Mark anything not in code yet as new or changed.
2. **Pick sections.** Use the outline below. Drop sections that do not apply.
3. **Copy the template.** Copy `assets/template.html` to the output path. Keep the `<style>` block whole. Replace the content. Delete unused components.
4. **Draw first, then label.** Build each diagram, then add the fewest words that make it readable.
5. **Check.** Run the checks below and fix every problem.
6. **Show it.** Open the file for the user. Report the path in one line.

## Section outline

| # | Heading | Component |
| --- | --- | --- |
| top | Title, summary, "In 30 seconds", legend, contents | `.tldr` box |
| 0 | Why change it? | Short table: when, today, new |
| 1 | What talks to what? | System map: dashed boundaries, record boxes, numbered blue arrows |
| 2 | What gets decided? | Flow: question boxes, yes and no, loop back |
| 3 | Each step | Clickable rows: number, title, input → output. Details hidden |
| 4 | Before and after | Page icons and a beige diff |
| 5 | What gets sent? | Beige JSON with a line from each field to a 1 to 4 word note |
| 6 | Over time | Before and after panels per run |
| 7 | What gets stored? | Tables as record boxes, linked by labeled arrows |
| 8 | What can fail? | Table with outcome chips, then open questions |

A small design needs only the top, 1, 3, 5 and 8.

## Rules

- One file. Inline CSS and SVG only. No external fonts, scripts, images or requests.
- Color means state only: blue is new or changed, black outline is the same as today. Say so once in the legend.
- Plain words. Short sentences. No em dashes, emoji, italics, or all caps.
- Every sentence states a plain fact. Never write slogans. See "No slogans" in `references/style.md` for the banned patterns and how to fix them.
- Never use: gradients, shadows, dark code blocks, rows of identical cards, decorative icons.
- Every arrow number matches a step in section 3.
- Wide SVGs get `class="scroll"` and a scroll hint.
- Use fake but realistic example values. No secrets or personal data.

## Checks

1. Run `python3 scripts/check_reading.py page.html` from this skill folder. Fix every line it prints. It flags long blocks, long sentences, long diagram labels and SVG text under 12px.
2. Render at 1440px and 390px wide (browser tool, or headless Chrome through Playwright). Confirm no text overflows a box or crosses a line, and the page body does not scroll sideways at 390px.
3. Confirm leader lines start just after their field and end at their note.
4. Confirm the file has no em dash character (U+2014).
