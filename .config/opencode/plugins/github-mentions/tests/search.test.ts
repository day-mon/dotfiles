import { vi } from "vitest"
import type { Items, Snapshot } from "../contracts/github"
import { test } from "./fixtures"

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

test("a warmed list searches repository names and keeps equal PR numbers distinct", async ({
  expect,
  mount,
}) => {
  const rows = ["alpha", "beta"].flatMap((name) =>
    items.map((item) => ({
      ...item,
      repository: { nameWithOwner: `example/${name}` },
      url: `https://github.com/example/${name}/pull/42`,
    })),
  )
  const { search } = mount(async () => success({ ...fresh, items: rows }))
  search.warm("/one")
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/one", "")).toStrictEqual(rows)
  expect(search.query("/one", "beta")).toStrictEqual(rows.slice(1))
})

test("typing during a cold fetch shares one request and matches title, author and number", async ({
  expect,
  mount,
}) => {
  const { search, requests } = mount(async () => success(fresh))
  expect(search.query("/one", "")).toStrictEqual([])
  expect(search.query("/one", "au")).toStrictEqual([])
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/one", "AUTH")).toStrictEqual(items)
  expect(search.query("/one", "octo")).toStrictEqual(items)
  expect(search.query("/one", "#42")).toStrictEqual(items)
  expect(search.query("/one", "other")).toStrictEqual([])
  expect(requests).toHaveBeenCalledTimes(1)
})

test("a late result cannot replace the active repository", async ({
  expect,
  mount,
}) => {
  const first = Promise.withResolvers<Snapshot>()
  const { search } = mount(async ({ directory }) =>
    success(directory === "/one" ? await first.promise : fresh),
  )
  search.query("/one", "")
  search.query("/two", "")
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/two", "")).toStrictEqual(items)
  first.resolve({ ...fresh, items: [] })
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/two", "")).toStrictEqual(items)
  expect(search.query("/one", "")).toStrictEqual([])
})

test("a failed lookup notifies once and can retry after cooldown", async ({
  expect,
  mount,
}) => {
  const { search, requests, failed } = mount(async () => ({
    ok: false,
    error: "Sign in with gh auth login.",
  }))
  search.query("/one", "")
  await vi.advanceTimersByTimeAsync(9999)
  expect(failed).toHaveBeenCalledExactlyOnceWith("Sign in with gh auth login.")
  expect(search.query("/one", "auth")).toStrictEqual([])
  expect(requests).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  search.query("/one", "auth")
  expect(requests).toHaveBeenCalledTimes(2)
})

test("stale SQLite results stay visible until a refresh replaces them", async ({
  expect,
  mount,
}) => {
  const refresh = Promise.withResolvers<Snapshot>()
  const { search } = mount(async ({ mode }) =>
    success(mode === "cached" ? { items, expires: 0 } : await refresh.promise),
  )
  search.warm("/one")
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/one", "")).toStrictEqual(items)
  refresh.resolve({ ...fresh, items: [] })
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/one", "")).toStrictEqual([])
})

test("live search waits for the last key and merges without duplicate URLs", async ({
  expect,
  mount,
}) => {
  const more = items.map((item) => ({
    ...item,
    number: 41,
    url: `${item.url}1`,
  }))
  const { search, requests } = mount(async ({ mode }) =>
    success(
      mode === "cached" ? fresh : { ...fresh, items: [...items, ...more] },
    ),
  )
  search.query("/one", "a")
  await vi.advanceTimersByTimeAsync(200)
  search.query("/one", "auth")
  await vi.advanceTimersByTimeAsync(249)
  expect(requests).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(search.query("/one", "auth")).toStrictEqual([...items, ...more])
  expect(requests).toHaveBeenCalledTimes(2)
})

test("a stale live failure cannot invalidate a new search for the same term", async ({
  expect,
  mount,
}) => {
  const first = Promise.withResolvers<Snapshot>()
  const { search, failed } = mount(async ({ mode }) =>
    success(mode === "search" ? await first.promise : fresh),
  )
  search.query("/one", "auth")
  await vi.advanceTimersByTimeAsync(250)
  search.query("/one", "other")
  search.query("/one", "auth")
  first.reject(new Error("offline"))
  await vi.advanceTimersByTimeAsync(0)
  expect(failed).toHaveBeenCalledTimes(0)
  expect(search.query("/one", "auth")).toStrictEqual(items)
})

test("five local matches suppress live search", async ({ expect, mount }) => {
  const five = Array.from({ length: 5 }, (_, i) =>
    items.map((item) => ({ ...item, url: `${item.url}${i}` })),
  ).flat()
  const { search, requests } = mount(async () =>
    success({ ...fresh, items: five }),
  )
  search.query("/one", "auth")
  await vi.advanceTimersByTimeAsync(500)
  expect(search.query("/one", "auth")).toHaveLength(5)
  expect(requests).toHaveBeenCalledTimes(1)
})

test("repeated focus warms once per directory and ignores an empty directory", async ({
  expect,
  mount,
}) => {
  const { search, requests } = mount(async () => success(fresh))
  search.warm("")
  expect(requests).toHaveBeenCalledTimes(0)
  search.warm("/one")
  search.warm("/one")
  await vi.advanceTimersByTimeAsync(0)
  search.warm("/one")
  expect(requests).toHaveBeenCalledTimes(1)
  search.warm("/two")
  expect(search.query("/two", "")).toStrictEqual([])
  await vi.advanceTimersByTimeAsync(0)
  expect(search.query("/two", "")).toStrictEqual(items)
  expect(requests).toHaveBeenCalledTimes(2)
})

test("a missing output is not mistaken for an empty list", async ({
  expect,
  mount,
}) => {
  const { search, failed } = mount(async () => ({ ok: true }))
  search.warm("/one")
  await vi.advanceTimersByTimeAsync(0)
  expect(failed).toHaveBeenCalledExactlyOnceWith(
    "Invalid GitHub mentions response.",
  )
})

test("a rejected transport reports failure without throwing from the query", async ({
  expect,
  mount,
}) => {
  const { search, failed } = mount(() => Promise.reject(new Error("offline")))
  search.warm("/one")
  await vi.advanceTimersByTimeAsync(0)
  expect(failed).toHaveBeenCalledExactlyOnceWith(
    "Could not reach the GitHub mentions plugin.",
  )
})
