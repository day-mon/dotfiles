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
| `when: { imports: react-hook-form }` | Bun's import scanner finds that exact module in the file. Comments, plain strings and type-only imports don't count. |
| `when: { dependency: better-result }` | The nearest `package.json` declares the package as a regular, dev, optional or peer dependency. |
| `when.syntax` | At least one Python pattern or JavaScript/TypeScript check matches the file's syntax. |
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

### Python

Write [ast-grep patterns](https://ast-grep.github.io/guide/pattern-syntax.html)
as Python code. `$PATTERN` and `$DATA` each match one syntax node. A comment
or a string containing the example call doesn't match.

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

### JavaScript and TypeScript

Oxc follows simple local `const` bindings in JS, JSX, TS and TSX. It doesn't
resolve types. A regex literal alone doesn't trigger the reminder.

| Check | Example |
| --- | --- |
| `serialized-data-match` | `expect(JSON.stringify(data)).not.toMatch(/secret/)` |
| `schema-regex` | `z.string().regex(/abc/)` with `z` imported from Zod |
| `dynamic-regex` | `new RegExp(userInput)` |
| `manual-tokenization` | `text.split(/\s+/).filter(Boolean)` |
| `rendered-text-match` | `buildSystemPrompt().replace(/header/, "")` |

### Reads and patches

Reads and new files check the whole file. On a modified file, the plugin
looks for added text in the matching expression or a referenced value.
It skips syntax checks if the diff is missing or unusable, the file doesn't
parse, or the file exceeds 512 KiB. It also skips `*.generated.*` files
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
