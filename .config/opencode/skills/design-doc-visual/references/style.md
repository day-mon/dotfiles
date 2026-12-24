# Style reference

The look copies the diagrams in Notion's engineering post "The data model behind Notion's flexibility": outlined black objects, light blue connectors, small labels, and beige code panels with blue leader lines. The type and spacing follow dyslexia-friendly guidance: large sans text, generous line and letter spacing, short lines, an off-white background, left-aligned text, bold for emphasis, no italics. `assets/template.html` implements every rule here.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#fcfbf8` | Page background (off-white, less glare than pure white) |
| `--ink` | `#2f2d29` | Headings, outlines, main text |
| `--body` | `#3f3d39` | Body text |
| `--muted` | `#6b6964` | Secondary text and labels (still high contrast) |
| `--line` | `#e7e5e0` | Rules between rows |
| `--soft` | `#f4f2ed` | Beige panels: JSON, diffs, the "In 30 seconds" box, start nodes |
| `--blue` | `#4ea6dc` | Arrows, leader lines, outline of the new or changed item |
| `--blue-ink` / `--blue-fill` | `#1f6696` / `#e8f3fb` | Text and fill of new or changed items |
| `--amber-ink` / `--amber-fill` | `#8f4e10` / `#fbeedd` | Changed chip only |
| `--key` / `--str` / `--num` | `#a0365a` / `#4f7a1f` / `#8a5e00` | JSON keys and removals / strings and additions / numbers |

## Type

- Body 17px, line height 1.7, letter spacing 0.01em, word spacing 0.04em. Text lines max 60 to 65 characters.
- H1 34px, H2 26px, H3 19px, all bold (700).
- Emphasis is bold. Never italics, underline for emphasis, or all caps.
- Mono only for code, paths, fields and JSON. Never for sentences.
- SVG text: 12px minimum. Box titles 16px bold. Facts 13 to 14px. Arrow labels 14px.

## Shapes

All outlines 2.5px, `--ink`, radius 10px. Arrows 2.5px `--blue` with the open chevron marker.

- **Record box** (service, table, agent): rounded box with a 32px gray icon cell on the left holding a 2 to 4 letter tag (`API`, `DB`, `JOB`). Title plus at most one fact. Tables list their columns in mono 13px.
- **Page icon** (document, file, content store): folded top-right corner. Only for content, not services.
- **Service boundary**: dashed `#c7c5bf`, 1.5px, dash `6 6`, radius 16px, bold gray label top left.
- **Question box**: rounded box with the question in bold. Outcome boxes to the right with a gray key chip (`done`, `wait`, `skip`).
- **Arrow label**: bold step number (blue if new, amber if changed), then 1 to 3 plain words. Responses are dashed (`7 6`).
- **Changed item**: blue outline and blue tint. Only one or two per diagram.

## Leader lines (the signature component)

Use for every payload or row with fields worth explaining.

1. Beige panel on the left, about 620px wide in a 1000px wide SVG.
2. JSON in mono 13px, lines 23px apart. Keys `jk`, strings `js`, numbers and null `jn`.
3. Notes at `x = 700`, 15px, same baseline as the field, 1 to 4 words.
4. Blue path from just after the field text to `x = 688`: `M{x0} {y-5} C{x0+30} {y-5} 640 {y-5} 688 {y-5}`.
5. Mark new fields with a `new` chip before the note.

Measuring mono text: at 13px one character is about 7.82px wide (12px: 7.22px). A line starting at `x` with `n` characters ends near `x + n * 7.82`. Start the leader 8px after that. Check the render and adjust.

## Progressive disclosure

- Steps are `<details class="step">` rows. The summary shows number, title, and input → output. Reads, writes, limits and failures sit inside.
- Long explanations go in `<details class="more">` with a question as the summary.
- Nothing important for a first read may be hidden. Hide only detail.

## Layout

- Page max 1080px wide, 32px side padding. Sections 88px apart.
- Each section: numbered question heading, one short lead, then the picture.
- Diagrams sit directly on the page. No frames, cards or shadows.

## Never do these

- Paragraphs where a picture, table or list would work.
- Slogans. See the next section.
- Gradients, glow, shadows, dark code blocks.
- Rows of identical cards with icons.
- More than one accent color in a diagram.
- Text under 12px anywhere, or gray text lighter than `--muted`.

## No slogans

Every sentence, lead, caption and label states a plain fact. Never write a line built to sound clever or quotable. Banned:

| Pattern | Never write |
| --- | --- |
| Antithesis slogan | "Half an answer counts as no answer." |
| "Not X, it's Y" | "It's not a bug, it's a missing contract." |
| Repeated word for rhythm | "Fast to build, fast to test, fast to ship." |
| Rhythmic triple, often counting down | "Two pages, two nights, one gap closed." |
| Dramatic fragments | "One table. Zero tools. No surprises." |
| Reversal or paradox | "Don't fit the data to the model, fit the model to the data." |
| Teaser setup | "The result? Fewer calls." / "Here's the thing:" |
| Abstract stand-in | "Progress is preserved." |

Fix: name the real thing, who acts, and what happens, in a normal sentence with a subject and a verb.

- Before: "Half an answer counts as no answer."
- After: "Today a gap only closes when one page answers all of it."

Test: if it could be a tagline or a keynote closer, or the reader has to translate a word back into the real system, rewrite it.
