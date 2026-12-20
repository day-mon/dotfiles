# TypeScript

Apply every relevant rule to TypeScript source.

## Strict code

Write code that passes with `strict: true`.

- Use interfaces for extendable object shapes.
- Use type aliases for unions, tuples, mapped types, and transformations.
- Prefer literal unions and `as const` collections to enums.
- Use `unknown` at untrusted boundaries, then validate or narrow it.
- Use `null` for a present but empty value. Use `undefined` or an optional property for an absent value.
- Add return types to exported functions and complex local logic. Let simple locals infer.
- Prefer `===`, `!==`, destructuring, and `??`.
- Keep ternaries flat.

`any` is not an escape hatch. A type assertion is a last resort after runtime evidence or a narrow boundary proves the type.

```typescript
const element = document.getElementById("profile");
if (!(element instanceof HTMLElement)) {
  throw new Error("#profile must be an HTMLElement");
}
```

## Naming

| Item | Convention |
| --- | --- |
| Types and interfaces | `PascalCase` |
| Variables and functions | `camelCase` |
| Constants | `SCREAMING_SNAKE_CASE` |
| Booleans | Verb prefix such as `isLoading` or `hasError` |

Constants live on the class that uses them: `private static readonly MAX_STEPS = 8`. Helpers are private or static methods. Keep them module-level only when several classes share them.

Inside a static method, refer to other statics through `this` (`this.MAX_STEPS`, `this.describe(part)`), not the class name. Instance methods still use the class name, because there `this` is the instance.

```typescript
export class ConciergeAgent {
  static readonly MAX_STEPS = 20;

  static create({ model }: { model: LanguageModel }): ConciergeAgent {
    return new ConciergeAgent(model);
  }

  private constructor(private readonly model: LanguageModel) {}
}
```

## Function boundaries

Use one destructured object with a named interface when a function has more than two parameters or any optional parameter. Never pass `undefined` or `{}` as a placeholder argument. No IIFEs; make it a private method.

```typescript
interface CreateTicketArgs {
  key: string;
  project: string;
  assignee: string;
  priority: number;
}

function createTicket({ key, project, assignee, priority }: CreateTicketArgs) {
  // ...
}
```

Keep signatures imposed by libraries unchanged.

## Error handling

When the repository uses `better-result`, expected failures are values: read `better-result.md` in this folder before writing or reviewing code that can fail. The rules below apply to code without it, and to the seams with it.

Do not write `try { } catch { }`. Use the callback chain or `better-result`.

```typescript
return this.execute(input).finally(() => span.end());

const history = await this.loadChannelHistory(conversationId)
  .catch((err: unknown) => {
    logger.warn({ err, conversationId }, "stored history lookup failed");
    return [];
  });

const parsed = Result.try(() => JSON.parse(text));
```

- Never catch to rethrow or wrap. Without `better-result`, let errors reach the global handler. With it, wrap a throwing call once, at the I/O boundary, with `Result.tryPromise`, and return the `Result`.
- `async` functions already wrap returns and throws. Never write `Promise.resolve` or `Promise.reject` inside them.
- Know the error type. Catch the specific error (`instanceof`), not every error, when only one case is recoverable.

## No hacked-together types

Banned: `ReturnType<typeof x>`, `Awaited<ReturnType<…>>`, `Parameters<typeof f>[0]`, `as { … }` coercions. Import the library's exported type (`ToolLoopAgent`, `LanguageModel`, `StepResult`) or define a named type.

No `typeof` checks when a zod schema can parse the value instead. `error?.status === 429` beats a hand-written type guard.

## Logging

Use pino: `logger.error({ err, ...context }, "message")`. Never `console`. Never hand-build error-chain strings; pino's `err` serializer prints the stack and causes.

## Collections

Prefer `map`, `filter`, `reduce`, and `flatMap` to index-driven loops.

Collapse a filter-and-map chain into one pass when the extra traversal and intermediate array matter. Use `reduce` or `for...of`. Keep a readable chain in JSX and in non-hot code where the performance difference is irrelevant.

## Model states explicitly

Use a discriminated union when fields depend on a state. Every variant should have a stable discriminator.

```typescript
type User =
  | { status: "anonymous" }
  | {
      status: "registered";
      name: string;
      email: string;
      verified: boolean;
    };
```

## Brand domain primitives

Brand primitives when mixing two values of the same runtime type would be a domain error. Create branded values at a validated boundary instead of scattering assertions.

```typescript
declare const userIdBrand: unique symbol;
type UserId = string & { readonly [userIdBrand]: true };

declare const orderIdBrand: unique symbol;
type OrderId = string & { readonly [orderIdBrand]: true };
```

## Choose unions or overloads

Use a union when inputs share one return type. Use overloads when the return type depends on the input shape.

```typescript
function fetchUser(id: string): Promise<User>;
function fetchUser(ids: string[]): Promise<User[]>;
function fetchUser(id: string | string[]): Promise<User | User[]> {
  return Array.isArray(id) ? fetchMany(id) : fetchOne(id);
}
```

## Derive instead of duplicate

Use mapped and utility types to derive related shapes. Use `as const` to preserve literals and `satisfies` to check a value without widening it.

```typescript
const COLORS = ["red", "green", "blue"] as const;
type Color = (typeof COLORS)[number];

const config = {
  retries: 3,
  timeout: 30,
} satisfies { retries: number; timeout: number };
```

## Narrow unknown values

Write explicit type predicates or parse untrusted data with a schema. Do not cast an unchecked object into the desired type.

```typescript
function isString(value: unknown): value is string {
  return typeof value === "string";
}
```

## Keep keys explicit

Prefer named properties when the key set is known. Use `Record<Key, Value>` for a genuine map. Include `undefined` when a lookup may miss.

## Comments

Default to clear code with no comment. Add a comment only for a non-obvious constraint, workaround, tradeoff, or external fact. Rename or restructure confusing code before explaining it with a comment.

## Tooling

Use the repository's existing commands first. Supplement them rather than replacing project configuration.

Use Bun for dependency and script work. Prefer `bunx --bun` for one-off TypeScript tools. Fall back to plain `bunx` when a package is incompatible with Bun's runtime.

Run the repository's configured linter (oxlint or Biome). When none is configured, run Biome scoped to changed files.

```bash
bunx --bun @biomejs/biome check <changed files>
```

Tests live in `tests/`, not next to source. Mock HTTP with `msw`. Test rules: `testing-vitest.md`.

Run the repository's type-check script when one exists. Otherwise run:

```bash
bunx --bun tsc --noEmit
```

Before completing TypeScript work, verify the changed code is strict, contains no `any`, no `try/catch`, no hacked-together types, and no module-level constants that belong to a class, and passes the repository's linter and TypeScript for the changed scope. Report any blocked check and its exact reason.
