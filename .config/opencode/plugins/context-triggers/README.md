# Context triggers

Add a Markdown file to `~/.config/opencode/rules/` and run `/reload` in OpenCode.
Use `rules/private/` for rules you don't want to commit. Both locations send
matching instructions to the model, so keep secrets out of the files.

```markdown
---
paths:
  - "src/api/**/*.ts"
  - "openapi.yaml"
---

When changing the API, check the endpoint against the OpenAPI document.
```

Quote glob patterns. Each path is relative to the checkout root. Any matching
path activates the rule. Successful `read` and `patch` calls count for files
inside the checkout. Patches use the changed files reported by OpenCode.
Deleted files, directory listings, searches and shell commands don't count.

Use `read` before editing when you need guidance for the first edit.
Patch triggers apply from the next model request, not to the edit itself.
The plugin adds each matching rule once, even when a patch touches several files.
After changing rules, run `/reload` and read a matching file again. Start a
new session to discard previously attached instructions.

## Choose a trigger

Use `paths` for a preference that applies before the agent writes any code.
For example, [property-access.md](../../rules/property-access.md) loads with
the first TypeScript or Python source file, even if the file is empty. Both
languages share one instruction: name the result before reading a property
like `tickets.length`. Method chains such as `input.trim().toLowerCase()`
are fine.

Use a package or import condition for library guidance. Use `when.syntax`
when the code itself makes a reminder relevant. A reminder appears once
per session. Use the project's linter or type checker when you need to
report every occurrence.

## Reuse a skill reference

List Markdown sources in `include` instead of copying the guidance. You can
omit the rule body or add a short note after the closing `---`.

```markdown
---
paths:
  - "**/*.{test,spec}.tsx"
include:
  - coding-standards/references/testing.md
  - coding-standards/references/testing-vitest.md
---
```

Both global and trusted project rules resolve includes from your global
`~/.config/opencode/skills/` directory. Use `skill-name/SKILL.md` or
`skill-name/references/file.md`. The plugin includes the Markdown body,
not the YAML metadata. It doesn't run the skill or expand nested includes.
Rules that share a reference share one session entry.

An unsafe path or invalid header disables that rule. Missing, empty or linked
references are skipped without dropping the rest of the rule. Run `/reload`
after editing a reference.

## Narrow a path match

Add one `when` condition to a rule. It must match in addition to the path.
For example, this reminder only appears after reading a file that imports the
package. It doesn't load the entire companion skill.

```markdown
---
paths: ["**/*.{ts,tsx}"]
when:
  imports: "@tanstack/react-query"
---

Use the `tanstack-query` skill for query and mutation changes in this file.
```

| Condition | What the plugin checks |
| --- | --- |
| `when: { imports: react-hook-form }` | Bun's import scanner finds the module in JavaScript or TypeScript, including JSX in `.js` files. Comments, plain strings and type-only imports don't count. |
| `when: { dependency: better-result }` | The nearest `package.json` declares the package as a regular, dev, optional or peer dependency. |
| `when.syntax` | At least one ast-grep pattern matches Python, JavaScript or TypeScript code and passes its capture checks. |
| `when: shadcn` | `components.json` exists in that package, or at the checkout root if there's no package manifest. |
| `when: next-cache-components` | The package declares Next.js 16.3+ and `next.config.js`, `.mjs` or `.ts` contains a literal `cacheComponents: true`. |

Manifest lookup stops at the checkout root. The Next.js check prefers the
package's local `node_modules/next/package.json` over the declared version.
It doesn't follow symlinks or execute configuration files. Dynamic values,
hoisted installs and complex version ranges can need a project-specific rule.

## Match code instead of text

Use `when.syntax` to add a reminder without blocking an edit. The plugin
loads the parser only for a matching path with a pending syntax rule. All
rules for that file share one parse per tool call. Only the Markdown body
and its includes go into the session, never matched code or captures.
The included `regex.md` uses one reminder for Python and JavaScript/TypeScript.

Each `syntax` entry needs a `language` and a list of `patterns`. Write
[ast-grep patterns](https://ast-grep.github.io/guide/pattern-syntax.html)
as code. `$VALUE` captures one syntax node. `$$$ARGS` captures a sequence.
The plugin checks the pattern against code, so comments and strings that
contain an example call don't count.

Use `python` for `.py`, `javascript` for `.js`, `.jsx`, `.mjs` and `.cjs`,
or `typescript` for `.ts`, `.tsx`, `.mts` and `.cts`. List both languages
when a pattern applies to JavaScript and TypeScript. The extension selects
the parser even if the path glob matches several languages.

### Check where a pattern appears

Two optional conditions pass directly to ast-grep:

- `has` checks a direct child in the specified `field` against `any` of
  the listed `kind` or `pattern` alternatives. For example, `field: object`
  checks the receiver itself without following a variable to its assignment.
- `not.inside` excludes a match in a specific parent `kind` and `field`.
  Excluding a call's `function` field allows `user().validate()` without
  hiding a property passed as an argument, such as `print(user().name)`.

### Python

```markdown
---
paths: ["**/*.py"]
when:
  syntax:
    - language: python
      imports: [re, json]
      patterns:
        - 're.search($PATTERN, json.dumps($DATA))'
---

Can you check the data directly instead of searching the serialized JSON?
```

To match `text = json.dumps(data)` followed by `re.search(pattern, text)`
as well as the inline call, replace `patterns` with the following two fields.
The second pattern adds `re.findall` without a plugin change.

```yaml
      patterns:
        - 're.search($PATTERN, $TEXT)'
        - 're.findall($PATTERN, $TEXT)'
      resolves:
        TEXT: 'json.dumps($DATA)'
```

- `patterns` matches any listed alternative. Add another line and run `/reload`.
- `imports` is optional. It requires every listed module to be imported by
  name and visible at the call. A parameter named `re` shadows `import re`.
  The plugin doesn't rewrite aliases or follow imports into other files.
- `resolves` is optional. Each key names a capture without `$`. The plugin
  checks its expression directly or follows one prior, unconditional
  assignment to the name. It skips ambiguous or reassigned names.

The [shipped regex rule](../../rules/regex.md) also accepts search flags
and JSON options. It uses `strictness: relaxed` with `$$$FLAGS` and
`$$$OPTIONS` so both argument lists can be empty. `ignoreEdits` skips
patches that change only those arguments.

### JavaScript and TypeScript

This rule matches both `client.send(encode(data))` and
`const body = encode(data); client.send(body)`. To cover another method,
add a pattern such as `'client.upload($VALUE)'` and run `/reload`.

```markdown
---
paths: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"]
when:
  syntax:
    - language: [javascript, typescript]
      patterns: ['client.send($VALUE)']
      resolves:
        VALUE: 'encode($DATA)'
---

Use the typed client so it can encode the request.
```

`resolves` follows simple `const` bindings, including aliases. It respects
local scopes but doesn't infer types or follow values into other files.
Every capture listed must pass. Give one capture a list of alternatives
to accept any of them. You can also nest `patterns` and `resolves` to
check a capture inside a resolved value.

| Check | Meaning |
| --- | --- |
| `globals: [JSON]` | Require an unshadowed name where the pattern matches. Put this next to `patterns`, including inside a nested check. |
| `PATTERN: { kind: regex }` | Require a tree-sitter node kind, here a regex literal. |
| `INPUT: { literal: false }` | Exclude literals, including templates without substitutions. |
| `SCHEMA: { from: [zod, zod/v4] }` | Require a receiver or method chain rooted in a value import from a listed module. Aliases count. |
| `TEXT: { names: [prompt, render] }` | Match an identifier or the name of a called function or method. |

Use `strictness: relaxed` for calls like `'client.send($DATA, $$$OPTIONS)'`
when the extra arguments and their comma are optional. Relaxed matching
ignores unnamed tokens, including operators. Omit it for exact operators.
`ignoreEdits: [OPTIONS]` excludes changes confined to that capture.

The old string names under `when.syntax` are no longer valid. For existing
custom rules, copy the corresponding entry from `rules/regex.md`. That file
defines all five checks and reuses the `&regex` alternatives via `*regex`.
When copying a single entry, replace `*regex` with those alternatives.

### Reads and patches

Reads and new files check the whole file, even if OpenCode truncates the
preview of a new file. On a modified file, the plugin looks for added text
in the matching expression or a referenced value. It skips that check when
the diff is missing, truncated or unusable.

Syntax checks skip files that don't parse or exceed 512 KiB, `*.generated.*` files
and the `generated`, `vendor` and `node_modules` directories. Other rules
still apply.

## Included rules

Reading `UserCard.test.tsx` loads the general, TypeScript, React, testing and
Vitest references. A plain `.ts` file doesn't trigger React guidance unless
it's under `hooks/` or uses a hook name such as `use-user.ts` or `useUser.ts`.
Python, Rust and test files have their own rules. The `packages/` rules add
the relevant error or caching guide and short reminders for shadcn, TanStack
Query and React Hook Form.

## Trust a checkout

1. Run `pwd -P` at the checkout root.
2. Add that absolute path to the JSON array in
   `~/.config/opencode/rules/private/trusted-projects.json`.
3. Add rules under `<checkout>/.opencode/rules/` and run `/reload`.

```json
["/absolute/path/to/checkout"]
```

The plugin reads global rules first, then trusted project rules. Each worktree
needs its own entry. A missing or invalid list disables project rules. To revoke
trust, remove the path, run `/reload` and start a new session. This list only
controls this plugin, not OpenCode's built-in `AGENTS.md` discovery.

## Development

OpenCode supplies Effect and the plugin API at runtime. From this directory,
run `bun install`, `bun run test` and `bun run typecheck`.
