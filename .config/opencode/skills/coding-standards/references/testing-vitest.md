# Vitest

Apply to TypeScript and React tests. Read `testing.md` first; this file says how to do it the Vitest way. Targets Vitest 5, MSW 3, fishery 2.

## Configuration

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";

export default defineConfig({
  plugins: [react()],
  test: {
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/**/*.test.ts"],
          setupFiles: ["tests/setup.ts"],
        },
      },
      {
        test: {
          name: "browser",
          include: ["tests/**/*.test.tsx"],
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }] },
        },
      },
    ],
  },
});
```

Browser Mode needs `@vitest/browser-playwright` and `vitest-browser-react` as dev dependencies, and `npx playwright install chromium` once.

- Vitest 5 already defaults `clearMocks: true`. Add `restoreMocks`, `unstubEnvs`, and `unstubGlobals`, so no test leaks a spy, env var, or global into the next.
- Inline projects inherit the root config in Vitest 5, so shared options live at the root once.
- No `globals: true`. Import `describe`, `expect`, `test`, `vi` from `vitest` in every file.
- Add `.vitest` to `.gitignore`; every report goes there.

## Layout

Vitest has no `conftest.py`; the same job is split across three files.

| pytest | Vitest |
|---|---|
| root `conftest.py` fixtures | `tests/fixtures.ts`: one extended `test` every file imports |
| nested `tests/<area>/conftest.py` | `tests/<area>/fixtures.ts`: extends the root `test` |
| autouse session setup (MSW server) | `tests/support/msw/setup.ts`, listed in `setupFiles` |

```text
tests/
├── fixtures.ts              root `test`: settings, clients, services, app
├── factories.ts             fishery factories
├── support/
│   └── msw/
│       ├── handlers/
│       │   ├── index.ts         collects every service's handlers
│       │   ├── open-meteo.ts    URL helpers + default happy-path handlers for one service
│       │   └── jira.ts
│       ├── node.ts              `setupServer(...handlers)`, imported by setup and tests
│       ├── requests.ts          `recordRequests()`, `requestsTo()`, `jsonTo()`
│       └── setup.ts             server lifecycle (setupFiles)
├── clients/open-meteo.test.ts
└── weather/
    ├── fixtures.ts          area `test`: extends root with weather-only fixtures
    ├── routes.test.ts
    └── service.test.ts
```

- Tests mirror `src/` and live in `tests/` (see `typescript.md`). Name tests after the behavior: `test("returns 404 for an unknown city")`.
- A test file that uses fixtures imports `test` from the nearest `fixtures.ts`; `describe` and `expect` still come from `vitest`. Only a file of pure-function tests with no fixtures imports `test` from `vitest`.
- A fixture lives in `fixtures.ts`, not the test file. Area fixtures go in that area's `fixtures.ts`, which extends the root one.

## Plain tests and exact assertions

```ts
import { expect, test } from "vitest";

test("converts celsius to fahrenheit", () => {
  expect(toFahrenheit(100)).toBe(212);
});
```

- `test`, not `it`. Use `describe` only to group a unit with several behaviors, never just to repeat the file name.
- No `if`, `for`, or `try` in a test. Cases go in `test.for`; branches become two tests.
- `toStrictEqual` for objects (it checks `undefined` keys and class types); `toBe` for primitives; `toBeCloseTo` for floats.
- Await every async assertion: `await expect(p).resolves.toStrictEqual(...)`. Vitest 5 fails a test with an unawaited one.
- `await expect.poll(() => fn(), { timeout })` to wait for something eventually true. Never `setTimeout` to wait.
- `expectTypeOf` for type-level contracts, in `*.test-d.ts` files.

## Fixtures with `test.extend`

Shared setup is a fixture, not a `let` assigned in `beforeEach`. Use the builder form; it infers types and registers cleanup with `onCleanup`. Each fixture builds on the ones above it, like pytest fixtures requesting each other.

```ts
// tests/fixtures.ts
import type { Hono } from "hono";
import { test as base } from "vitest";
import { createApp } from "../src/app";
import { OpenMeteoClient } from "../src/clients/open-meteo/client";
import { WeatherService } from "../src/weather/service";
import { SettingsFactory } from "./factories";

export const test = base
  .extend("settings", () => SettingsFactory.build())
  .extend("openMeteo", ({ settings }) => OpenMeteoClient.create(settings))
  .extend("weather", ({ openMeteo }) => new WeatherService(openMeteo))
  .extend("app", ({ weather }): Hono => createApp({ weather }));
```

```ts
// tests/weather/fixtures.ts
import { test as base } from "../fixtures";

export const test = base.extend("trackedWeather", async ({ weather, settings }) => {
  await weather.refreshTracked(settings.trackedCities);
  return weather;
});
```

```ts
// tests/weather/service.test.ts
import { HttpResponse, http } from "msw/http";
import { describe, expect } from "vitest";
import { CityNotFoundError } from "../../src/platform/errors";
import { SettingsFactory } from "../factories";
import { GEOCODING_URL } from "../support/msw/handlers/open-meteo";
import { server } from "../support/msw/node";
import { test } from "./fixtures";

test("caches the tracked cities", async ({ trackedWeather }) => {
  expect(trackedWeather.trackedCities()).toStrictEqual(["Berlin"]);
});

test("serves a tracked city without geocoding it again", async ({ trackedWeather }) => {
  server.use(http.get(GEOCODING_URL, () => HttpResponse.error()));

  await expect(trackedWeather.currentTemperature("berlin")).resolves.toMatchObject({ city: "Berlin" });
});

test("rejects an unknown city", async ({ weather }) => {
  await expect(weather.currentTemperature("Atlantis")).rejects.toBeInstanceOf(CityNotFoundError);
});

describe("with two tracked cities", () => {
  test.override("settings", () => SettingsFactory.build({ trackedCities: ["Berlin", "Tokyo"] }));

  test("refreshes every tracked city from settings", async ({ trackedWeather }) => {
    expect(trackedWeather.trackedCities()).toStrictEqual(["Berlin", "Tokyo"]);
  });
});
```

Fixtures that hold resources register cleanup:

```ts
export const test = base
  .extend("db", { scope: "file" }, async ({}, { onCleanup }) => {
    const db = await createTestDatabase();
    onCleanup(() => db.close());
    return db;
  })
  .extend("now", ({}, { onCleanup }) => {
    const now = new Date("2030-01-01T00:00:00Z");
    vi.useFakeTimers({ now });
    onCleanup(() => {
      vi.useRealTimers();
    });
    return now;
  });
```

- Fixtures are lazy: a test only builds what it destructures. Always destructure (`{ weather }`), never `(context) => context.weather`.
- A fixture with no dependencies still destructures: `({}, { onCleanup })`. Vitest rejects `(_, { onCleanup })` with a `FixtureParseError`.
- `onCleanup` callbacks return `void` or a promise. Wrap a call that returns something else in a block body, or `tsc` fails.
- Scope: test (default) for anything mutable, `file` or `worker` for expensive and immutable.
- Override a fixture with `test.override(...)` **inside a `describe`**. At the top level of a file it applies to every test in the file, including the ones above it. `test.scoped` is deprecated.
- Suite hooks that need fixtures are `test.beforeAll`, not the global `beforeAll`.

## Parameterize with `test.for`

```ts
test.for([
  { city: "Berlin", status: 200 },
  { city: "Tokyo", status: 200 },
  { city: "Atlantis", status: 404 },
])("$city returns $status", async ({ city, status }, { app }) => {
  const response = await app.request(`/v1/weather/${city}`);

  expect(response.status).toBe(status);
});
```

`test.for` over `test.each`: it doesn't spread arrays, and it passes the test context (fixtures) as the second argument. The title says the case, not just the values.

## HTTP with MSW 3

Mock the network, not `fetch` or your client. Keep the server in its own module so `setup.ts` and tests share one instance.

Each upstream service gets one handler file: its URL helpers and default happy-path responses. `handlers/index.ts` collects them, and the server starts with all of them, so a test only overrides what it is about.

```ts
// tests/support/msw/handlers/jira.ts
import { http, HttpResponse } from "msw/http";

export const jiraSite = "https://jira.test";

export function jira(path: string) {
  return new URL(path, jiraSite).href;
}

export const handlers = [
  http.post(jira("/rest/api/3/issue"), () => HttpResponse.json({ id: "1", key: "ONCALL-7" })),
];
```

```ts
// tests/support/msw/handlers/index.ts
import { handlers as jiraHandlers } from "./jira";
import { handlers as forecastHandlers } from "./open-meteo";

export const handlers = [...jiraHandlers, ...forecastHandlers];
```

```ts
// tests/support/msw/node.ts
import { setupServer } from "msw/node";
import { handlers } from "./handlers/index";

export const server = setupServer(...handlers);
```

```ts
// tests/support/msw/setup.ts
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./node";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

`requests.ts` records requests for the tests that check them. Call `recordRequests()` once at file scope; use it only when the request is the observable contract (the payload sent to Jira, the query sent to Loki).

```ts
// tests/support/msw/requests.ts
export function recordRequests(): Request[] {
  const requests: Request[] = [];
  const record = ({ request }: LifeCycleEventsMap["request:start"][0]) => {
    requests.push(request.clone());
  };
  beforeAll(() => server.events.on("request:start", record));
  afterEach(() => { requests.length = 0; });
  afterAll(() => server.events.removeListener("request:start", record));
  return requests;
}

export function requestsTo(requests: readonly Request[], method: string, url: string) {
  return requests.filter(
    (request) => request.method === method && matchRequestUrl(new URL(request.url), url).matches,
  );
}

export async function jsonTo(requests: readonly Request[], method: string, url: string) {
  return Promise.all(requestsTo(requests, method, url).map(async (request) => request.clone().json()));
}
```

```ts
// tests/weather/routes.test.ts
import { HttpResponse, http } from "msw/http";
import { describe, expect } from "vitest";
import { test } from "../fixtures";
import { forecast } from "../support/msw/handlers/open-meteo";
import { server } from "../support/msw/node";

describe("GET /v1/weather/:city", () => {
  test("returns 424 when the forecast upstream fails", async ({ app }) => {
    server.use(http.get(forecast("/v1/forecast"), () => new HttpResponse(null, { status: 503 })));

    const response = await app.request("/v1/weather/Berlin");

    expect(response.status).toBe(424);
  });
});
```

- Test HTTP apps without a server: Hono's `app.request(path)` returns a `Response`.
- Put upstream URLs in the service's handler file and build settings from them in the factory, so handlers and the client can't disagree.
- A test-specific fake upstream (a scripted fake model) registers its own handler with `server.use(fake.handler())`.
- On MSW 2, import `http`/`HttpResponse` from `msw` and use `onUnhandledRequest: "error"`.
- MSW 3 imports: `http`/`HttpResponse` from `msw/http`, `setupServer` from `msw/node`, `delay` from `msw/utils/delay`.
- `onUnhandledFrame: "error"` so a request nobody mocked fails the test.
- Per-test responses go through `server.use(...)`; `resetHandlers` undoes them.

## Mocks and spies, in order of preference

1. **Inject a fake** or a real object built by a factory.
2. **MSW** for anything over HTTP.
3. **`vi.spyOn(obj, "method")`** for a boundary you don't own. Restored automatically by `restoreMocks`.
4. **`vi.mock("module")`** only for a module you can't inject. Vitest 5 throws if it isn't at the top level of the file. Use `vi.hoisted` for values the factory needs, and `vi.mocked(fn)` for types.

Type every mock: `vi.fn<typeof fetchWeather>()`. Never assert that an internal helper was called; assert what the caller sees.

## Make real failures

Prefer breaking a real dependency over mocking a failure:

- **Database:** run the real migrations on an in-process database (PGlite) and empty the tables before each test. To prove a store outage, change the schema for one test (rename a table, add a constraint that rejects the write) and undo it in `onTestFinished`.
- **Key-value store:** wrap the real test store so keys under the app's prefix reject, while the framework's own keys keep working.
- **Upstream:** return the status from MSW (`529`, `400`), not a thrown error from a mock.

## Time and environment

- Fake the clock in a fixture (the `now` fixture above): `vi.useFakeTimers({ now })`, restored in `onCleanup`. In Vitest 5 this also fakes `Temporal`.
- Advance time with `await vi.advanceTimersByTimeAsync(ms)`, not the sync version, when promises are involved.
- `vi.stubEnv("KEY", "value")`, never assign `process.env` directly; `unstubEnvs` restores it.
- When rows are ordered by time-based ids (UUIDv7), give tests a clock that only moves forward (`vi.setSystemTime` to a value past the previous one), even across tests, or rows created in the same millisecond sort at random and ordering tests flake.

## Factories with fishery

```ts
import { Factory } from "fishery";

export const UserFactory = Factory.define<User>(({ sequence }) => ({
  id: `user-${sequence}`,
  name: "Ada",
  role: "member",
}));

const admin = UserFactory.build({ role: "admin" });
```

Types come from the zod schema (`z.infer`), so a factory that drifts from the contract stops compiling.

## React components

Run component tests in Browser Mode (a real browser), with `vitest-browser-react`. Give the browser project its own `tests/web/` folder: its own `fixtures.tsx`, MSW worker, and setup file.

```text
tests/web/
├── fixtures.tsx        extends root `test`: api, queryClient, render helper
├── setup.ts            msw worker lifecycle (browser project's setupFiles)
├── mocks/handlers.ts   handlers for the app's own API
├── mocks/worker.ts     `setupWorker(...handlers)` from `msw/browser`
└── WeatherCard.test.tsx
```

```ts
// vitest.config.ts (browser project)
import { msw } from "msw/vite";

export default defineConfig({
  plugins: [react(), msw({ mode: "worker-only" })],
  test: {
    projects: [
      {
        test: {
          name: "browser",
          include: ["tests/**/*.test.tsx"],
          setupFiles: ["tests/web/setup.ts"],
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }] },
        },
      },
    ],
  },
});
```

```ts
// tests/web/setup.ts
import { afterAll, afterEach, beforeAll } from "vitest";
import { worker } from "./mocks/worker";

beforeAll(() => worker.start({ quiet: true, onUnhandledFrame: "error" }));
afterEach(() => worker.resetHandlers());
afterAll(() => worker.stop());
```

```tsx
// tests/web/fixtures.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "vitest-browser-react";
import { WeatherApi } from "../../src/web/api";
import { WeatherCard } from "../../src/web/WeatherCard";
import { test as base } from "../fixtures";
import { WEATHER_API_URL } from "./mocks/handlers";

export const test = base
  .extend("api", () => WeatherApi.create({ baseUrl: WEATHER_API_URL }))
  .extend("queryClient", ({}, { onCleanup }) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    onCleanup(() => {
      queryClient.clear();
    });
    return queryClient;
  })
  .extend(
    "renderWeatherCard",
    ({ api, queryClient }) =>
      (city: string) =>
        render(
          <QueryClientProvider client={queryClient}>
            <WeatherCard api={api} city={city} />
          </QueryClientProvider>,
        ),
  );
```

```tsx
// tests/web/WeatherCard.test.tsx
test("tells the user an unknown city was not found, without offering a retry", async ({
  renderWeatherCard,
}) => {
  worker.use(http.get(CURRENT_WEATHER_URL, () => new HttpResponse(null, { status: 404 })));

  const screen = await renderWeatherCard("Atlantis");

  await expect.element(screen.getByRole("alert")).toHaveTextContent("We couldn't find Atlantis.");
  await expect.element(screen.getByRole("button", { name: "Try again" })).not.toBeInTheDocument();
});

test("disables refresh while refetching, then shows the new reading", async ({ renderWeatherCard }) => {
  const screen = await renderWeatherCard("Berlin");
  await expect.element(screen.getByText("10.9 °C")).toBeVisible();
  const upstream = Promise.withResolvers<void>();
  worker.use(
    http.get(CURRENT_WEATHER_URL, async () => {
      await upstream.promise;
      return HttpResponse.json(CurrentTemperatureFactory.build({ temperatureCelsius: 12.4 }));
    }),
  );

  await screen.getByRole("button", { name: "Refresh" }).click();

  await expect.element(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();
  upstream.resolve();
  await expect.element(screen.getByText("12.4 °C")).toBeVisible();
});
```

- Browser tests mock HTTP with `setupWorker` from `msw/browser`; the `msw/vite` plugin in `worker-only` mode serves the worker script, so nothing is copied into `public/`.
- Providers (QueryClient, router, theme) come from fixtures, never a shared module-level instance. A fresh `QueryClient` per test with `retry: false`, cleared in `onCleanup`.
- A render helper is a fixture that returns a function, so one test can render with different props.
- Each state gets a test: loading (`delay("infinite")`), each error the UI tells apart, recovery, and every control.
- Hold a response open with `Promise.withResolvers()` to assert in-flight UI (spinners, disabled buttons); requires `lib: ["ES2024"]`.
- `{ once: true }` on a handler for "fails, then succeeds" retry tests.
- Query by role and accessible name first, then label, then text. Never by class or test id unless nothing else is accessible.
- `expect.element(...)` retries until it passes; don't wrap it in `expect.poll`.
- Locators match exact text by default in Vitest 5. Use `toMatchTextContent` for partial or regex matches.
- Interact through the locator (`.click()`, `.fill()`), not by calling handlers or setting state.

## Biome

Biome's `noEmptyPattern` rejects the `({}, { onCleanup })` that Vitest fixtures require. Turn it off for tests in `biome.json` once, instead of a `biome-ignore` on every fixture:

```json
{
  "overrides": [
    { "includes": ["tests/**"], "linter": { "rules": { "correctness": { "noEmptyPattern": "off" } } } }
  ]
}
```

## Running

- `vitest run` in CI, `vitest` while iterating; `--project unit` to run one project.
- `--repeats 20` to chase a flaky test. A flaky test is a bug; fix it or delete it, no `retry`.

## Before finishing

Every test that needs setup imports `test` from the nearest `fixtures.ts`, has a behavior name and no branches, gets setup from fixtures instead of `beforeEach` lets, mocks HTTP with MSW, awaits every async assertion, and passes `vitest run` and `tsc --noEmit`.
