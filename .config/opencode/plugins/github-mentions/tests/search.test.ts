import { expect, test, vi } from "vitest"
import type { Items, Snapshot } from "../contracts/github"
import { Search } from "../gui/search"

const items: Items = [
  {
    number: 42,
    title: "Fix OAuth",
    url: "https://github.com/example/project/pull/42",
    author: { login: "octocat" },
    state: "OPEN",
  },
]

const fresh = { items, expires: Number.MAX_SAFE_INTEGER }
const success = (output: Snapshot) => ({ ok: true, json: { output } })

test("a warmed PR list is available on the first keystroke and searches repo names", async () => {
  const rows = ["alpha", "beta"].flatMap((name) =>
    items.map((item) => ({
      ...item,
      repository: { nameWithOwner: `example/${name}` },
      url: `https://github.com/example/${name}/pull/42`,
    })),
  )
  const search = new Search({
    load: async () => success({ ...fresh, items: rows }),
    failed: vi.fn(),
  })
  search.warm("/one")
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(search.query("/one", "")).toStrictEqual(rows)
  expect(search.query("/one", "beta")).toStrictEqual(rows.slice(1))
  search.query("/one", "")
})

test("typing during a cold fetch shares one request and matches title, author and number", async () => {
  const load = vi.fn(async () => success(fresh))
  const search = new Search({ load, failed: vi.fn() })
  expect(search.query("/one", "")).toStrictEqual([])
  expect(search.query("/one", "au")).toStrictEqual([])
  await expect.poll(() => search.query("/one", "AUTH")).toStrictEqual(items)
  expect(search.query("/one", "octo")).toStrictEqual(items)
  expect(search.query("/one", "#42")).toStrictEqual(items)
  expect(search.query("/one", "other")).toStrictEqual([])
  search.query("/one", "")
  expect(load).toHaveBeenCalledTimes(1)
})

test("a late result cannot replace the active repository", async () => {
  const first = Promise.withResolvers<Snapshot>()
  const search = new Search({
    load: async ({ directory }) =>
      success(directory === "/one" ? await first.promise : fresh),
    failed: vi.fn(),
  })
  search.query("/one", "")
  await expect.poll(() => search.query("/two", "")).toStrictEqual(items)
  first.resolve({ ...fresh, items: [] })
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(search.query("/two", "")).toStrictEqual(items)
  expect(search.query("/one", "")).toStrictEqual([])
})

test("a failed lookup notifies once rather than retrying every keystroke", async () => {
  const failed = vi.fn()
  const load = vi.fn(async () => ({
    ok: false,
    error: "Sign in with gh auth login.",
  }))
  const search = new Search({ load, failed })
  search.query("/one", "")
  await expect.poll(() => failed.mock.calls.length).toBe(1)
  expect(failed).toHaveBeenCalledWith("Sign in with gh auth login.")
  expect(search.query("/one", "auth")).toStrictEqual([])
  expect(load).toHaveBeenCalledTimes(1)
})

test("stale SQLite results stay visible until a refresh replaces them", async () => {
  const refresh = Promise.withResolvers<Snapshot>()
  const search = new Search({
    load: async ({ mode }) =>
      success(
        mode === "cached" ? { items, expires: 0 } : await refresh.promise,
      ),
    failed: vi.fn(),
  })
  await expect.poll(() => search.query("/one", "")).toStrictEqual(items)
  refresh.resolve({ ...fresh, items: [] })
  await expect.poll(() => search.query("/one", "")).toStrictEqual([])
})

test("live search waits for the last key and merges without duplicate URLs", async ({
  onTestFinished,
}) => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const more = items.map((item) => ({
    ...item,
    number: 41,
    url: `${item.url}1`,
  }))
  const load = vi.fn(async ({ mode }: { mode: string }) =>
    success(
      mode === "cached" ? fresh : { ...fresh, items: [...items, ...more] },
    ),
  )
  const search = new Search({ load, failed: vi.fn() })
  search.query("/one", "a")
  await vi.advanceTimersByTimeAsync(200)
  search.query("/one", "auth")
  await vi.advanceTimersByTimeAsync(249)
  expect(load).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(search.query("/one", "auth")).toStrictEqual([...items, ...more])
  expect(load).toHaveBeenCalledTimes(2)
})

test("five local matches suppress live search", async ({ onTestFinished }) => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const five = Array.from({ length: 5 }, (_, i) =>
    items.map((item) => ({ ...item, url: `${item.url}${i}` })),
  ).flat()
  const load = vi.fn(async () => success({ ...fresh, items: five }))
  const search = new Search({ load, failed: vi.fn() })
  search.query("/one", "auth")
  await vi.advanceTimersByTimeAsync(500)
  expect(search.query("/one", "auth")).toHaveLength(5)
  expect(load).toHaveBeenCalledTimes(1)
})

test("repeated focus warms once per directory and ignores an empty directory", async () => {
  const load = vi.fn(async () => success(fresh))
  const search = new Search({ load, failed: vi.fn() })
  search.warm("")
  expect(load).not.toHaveBeenCalled()
  search.warm("/one")
  search.warm("/one")
  await expect.poll(() => search.query("/one", "")).toStrictEqual(items)
  search.warm("/one")
  expect(load).toHaveBeenCalledTimes(1)
  search.warm("/two")
  expect(search.query("/two", "")).toStrictEqual([])
  await expect.poll(() => search.query("/two", "")).toStrictEqual(items)
  expect(load).toHaveBeenCalledTimes(2)
})

test("a missing output is not mistaken for an empty list", async () => {
  const failed = vi.fn()
  const search = new Search({ load: async () => ({ ok: true }), failed })
  search.warm("/one")
  await expect
    .poll(() => failed.mock.calls)
    .toStrictEqual([["Invalid GitHub mentions response."]])
})

test("a rejected transport reports failure without throwing from the query", async () => {
  const failed = vi.fn()
  const search = new Search({
    load: () => Promise.reject(new Error("offline")),
    failed,
  })
  search.warm("/one")
  await expect
    .poll(() => failed.mock.calls)
    .toStrictEqual([["Could not reach the GitHub mentions plugin."]])
})
