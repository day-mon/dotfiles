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
path activates the rule. Only successful `read` calls on files inside the
checkout count. Directory listings, searches, shell commands and edits don't.

The plugin adds each matching rule to the session once, starting with the
next model request. Reading a second matching file doesn't add another copy.
After changing rules, run `/reload` and read a matching file again. Start a
new session to discard previously attached instructions.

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
