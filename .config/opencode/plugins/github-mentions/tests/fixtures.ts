import { test as base, vi } from "vitest"
import { Search, type Source } from "../gui/search"

export const test = base.extend("mount", ({}, { onCleanup }) => {
  vi.useFakeTimers()
  onCleanup(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  return (load: Source["load"]) => {
    const failed = vi.fn<Source["failed"]>()
    const source = { load, failed }
    const requests = vi.spyOn(source, "load")
    return { search: new Search(source), requests, failed }
  }
})
