#!/usr/bin/env bun
const DEFAULT_SOURCE = "https://models.dev/experimental/v2.0/api.json"
const OUTPUT = `${import.meta.dir}/../server/pricing/models.generated.ts`

type Json = Record<string, unknown>
type Rate = readonly [number, number, number, number, number]
type Facts = Record<string, string | number | boolean>

interface ResolveRateArgs {
  cost: unknown
  facts: Facts
}

interface FormatCatalogArgs {
  source: string
  evaluatedOn: string
  providers: Record<string, Record<string, Rate>>
}

interface MatchClauseArgs {
  key: string
  value: unknown
  facts: Facts
}

interface ResolveTextSidesArgs {
  text: unknown
  facts: Facts
}

interface PriceSides {
  input: Json
  output: Json
}

interface PricePair {
  inputPrice: number
  outputPrice: number
}

interface CachePrices {
  cacheRead: number
  cacheWrite: number
}

interface ResolveCacheArgs {
  input: Json
  inputPrice: number
}

interface CacheSources {
  cache: Json | undefined
  explicit: Json | undefined
}

interface ResolveCacheValueArgs extends CacheSources {
  inputPrice: number
}

interface ResolveMultipliersArgs {
  value: unknown
  facts: Facts
}

interface MultiplierFactorArgs {
  multipliers: readonly Json[]
  path: readonly string[]
}

interface BuildProviderRatesArgs {
  provider: unknown
  baseFacts: Facts
}

interface ModelRatesArgs {
  models: Json
  modelKeys: readonly string[]
  baseFacts: Facts
}

interface ModelModeRatesArgs {
  modelKey: string
  model: Json
  models: Json
  baseFacts: Facts
}

interface ResolveModeRateArgs {
  model: Json
  mode: Json
  baseFacts: Facts
}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function compareKeys(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

function every(results: readonly (boolean | undefined)[]): boolean | undefined {
  if (results.includes(undefined)) return undefined
  return results.every((result) => result === true)
}

function any(results: readonly (boolean | undefined)[]): boolean | undefined {
  if (results.includes(undefined)) return undefined
  return results.some((result) => result === true)
}

function compare(
  fact: string | number | boolean,
  value: unknown,
): number | undefined {
  if (typeof fact === "number" && typeof value === "number") return fact - value
  if (typeof fact === "string" && typeof value === "string") {
    if (fact < value) return -1
    if (fact > value) return 1
    return 0
  }
  return undefined
}

const ORDER_CHECKS: readonly (readonly [string, (order: number) => boolean])[] =
  [
    ["gt", (order) => order > 0],
    ["gte", (order) => order >= 0],
    ["lt", (order) => order < 0],
    ["lte", (order) => order <= 0],
  ]

function holds(condition: unknown, fact: string | number | boolean): boolean {
  if (!isRecord(condition)) return false
  if ("equals" in condition) return fact === condition.equals
  if ("in" in condition) {
    const values = condition.in
    return Array.isArray(values) && values.includes(fact)
  }
  return holdsComparison(condition, fact)
}

function holdsComparison(
  condition: Json,
  fact: string | number | boolean,
): boolean {
  for (const [key, check] of ORDER_CHECKS) {
    if (!(key in condition)) continue
    const order = compare(fact, condition[key])
    return order !== undefined && check(order)
  }
  return false
}

function matches(when: unknown, facts: Facts): boolean | undefined {
  if (!isRecord(when)) return undefined
  const results = Object.entries(when).map(([key, value]) =>
    matchClause({ key, value, facts }),
  )
  return every(results)
}

function matchClause({
  key,
  value,
  facts,
}: MatchClauseArgs): boolean | undefined {
  if (key === "all") return matchAll(value, facts)
  if (key === "any") return matchAny(value, facts)
  if (key === "not") return matchNot(value, facts)
  const fact = facts[key]
  return fact === undefined ? undefined : holds(value, fact)
}

function matchAll(value: unknown, facts: Facts): boolean | undefined {
  if (!Array.isArray(value)) return undefined
  const items = value.map((item) => matches(item, facts))
  return every(items)
}

function matchAny(value: unknown, facts: Facts): boolean | undefined {
  if (!Array.isArray(value)) return false
  const items = value.map((item) => matches(item, facts))
  return any(items)
}

function matchNot(value: unknown, facts: Facts): boolean | undefined {
  const nested = matches(value, facts)
  return nested === undefined ? undefined : !nested
}

function mergeValue(base: unknown, patch: unknown): unknown {
  if (patch === undefined) return base
  if (!isRecord(base) || !isRecord(patch)) return patch
  const merged: Json = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    merged[key] = mergeValue(base[key], value)
  }
  return merged
}

function factorAt(factor: unknown, path: readonly string[]): number {
  return factorValue(walkFactor(factor, path))
}

function walkFactor(factor: unknown, path: readonly string[]): unknown {
  let node: unknown = factor
  for (const key of path) {
    if (typeof node === "number") return node
    if (!isRecord(node)) return undefined
    node = node[key]
  }
  return node
}

function factorValue(node: unknown): number {
  if (typeof node === "number") return validFactor(node)
  if (isRecord(node)) {
    const values = Object.values(node)
    return validFactor(values[0])
  }
  return 1
}

function validFactor(value: unknown): number {
  return isFiniteNumber(value) && value >= 0 ? value : 1
}

function numberValue(value: unknown): number | undefined {
  return isFiniteNumber(value) && value >= 0 ? value : undefined
}

function cacheWriteValue(value: unknown): number | undefined {
  const direct = numberValue(value)
  if (direct !== undefined) return direct
  if (!isRecord(value)) return undefined
  const values = Object.values(value)
  return numberValue(values[0])
}

function normalize(value: number): number {
  if (value === 0) return 0
  return Number.parseFloat(value.toPrecision(15))
}

function resolveSide(prices: unknown, facts: Facts): Json | undefined {
  if (!isRecord(prices)) return undefined
  let merged: Json = prices
  const overrides = Array.isArray(prices.overrides) ? prices.overrides : []
  for (const item of overrides) {
    if (!isRecord(item) || matches(item.when, facts) !== true) continue
    const next = mergeValue(merged, item)
    if (isRecord(next)) merged = next
  }
  return merged
}

function resolveRate({ cost, facts }: ResolveRateArgs): Rate | undefined {
  if (!isRecord(cost)) return undefined
  const sides = resolveTextSides({ text: cost.text, facts })
  if (!sides) return undefined
  const prices = resolvePrices(sides)
  if (!prices) return undefined
  const cache = resolveCachePrices({
    input: sides.input,
    inputPrice: prices.inputPrice,
  })
  const reasoning = numberValue(sides.output.reasoning) ?? prices.outputPrice
  const multipliers = resolveMultipliers({ value: cost.multipliers, facts })
  const factorFor = (path: readonly string[]): number =>
    multiplierFactor({ multipliers, path })

  return [
    normalize(prices.inputPrice * factorFor(["text", "input", "price"])),
    normalize(prices.outputPrice * factorFor(["text", "output", "price"])),
    normalize(cache.cacheRead * factorFor(["text", "input", "cache", "read"])),
    normalize(
      cache.cacheWrite * factorFor(["text", "input", "cache", "write"]),
    ),
    normalize(reasoning * factorFor(["text", "output", "reasoning"])),
  ]
}

function resolveTextSides({
  text,
  facts,
}: ResolveTextSidesArgs): PriceSides | undefined {
  if (!isRecord(text)) return undefined
  const input = resolveSide(text.input, facts)
  const output = resolveSide(text.output, facts)
  if (!input || !output) return undefined
  return { input, output }
}

function resolvePrices(sides: PriceSides): PricePair | undefined {
  const inputPrice = numberValue(sides.input.price)
  const outputPrice = numberValue(sides.output.price)
  if (inputPrice === undefined || outputPrice === undefined) return undefined
  return { inputPrice, outputPrice }
}

function resolveCachePrices({
  input,
  inputPrice,
}: ResolveCacheArgs): CachePrices {
  const cache = isRecord(input.cache) ? input.cache : undefined
  const explicit = isRecord(cache?.explicit) ? cache.explicit : undefined
  return {
    cacheRead: resolveCacheRead({ cache, explicit, inputPrice }),
    cacheWrite: resolveCacheWrite({ cache, explicit, inputPrice }),
  }
}

function resolveCacheRead({
  cache,
  explicit,
  inputPrice,
}: ResolveCacheValueArgs): number {
  return cacheReadSource(cache) ?? cacheReadSource(explicit) ?? inputPrice
}

function cacheReadSource(source: Json | undefined): number | undefined {
  return numberValue(source?.read)
}

function resolveCacheWrite({
  cache,
  explicit,
  inputPrice,
}: ResolveCacheValueArgs): number {
  return cacheWriteValue(cacheWriteSource({ cache, explicit })) ?? inputPrice
}

function cacheWriteSource({ cache, explicit }: CacheSources): unknown {
  return cache?.write ?? explicit?.write
}

function resolveMultipliers({ value, facts }: ResolveMultipliersArgs): Json[] {
  if (!Array.isArray(value)) return []
  const rules: unknown[] = value
  return rules.filter(
    (rule): rule is Json =>
      isRecord(rule) && matches(rule.when, facts) === true && "factor" in rule,
  )
}

function multiplierFactor({ multipliers, path }: MultiplierFactorArgs): number {
  return multipliers.reduce(
    (product, rule) => product * factorAt(rule.factor, path),
    1,
  )
}

function modeTier(mode: Json): string | undefined {
  if (typeof mode.service_tier === "string") return mode.service_tier
  if (isRecord(mode.body) && typeof mode.body.service_tier === "string") {
    return mode.body.service_tier
  }
  return undefined
}

function buildProviders(
  catalog: Json,
  evaluatedOn: string,
): Record<string, Record<string, Rate>> {
  const providers: Record<string, Record<string, Rate>> = {}
  const providerKeys = Object.keys(catalog).toSorted(compareKeys)
  const baseFacts: Facts = { date: evaluatedOn, batch: false }

  for (const providerKey of providerKeys) {
    const rates = buildProviderRates({
      provider: catalog[providerKey],
      baseFacts,
    })
    if (rates) providers[providerKey] = rates
  }
  return providers
}

function buildProviderRates({
  provider,
  baseFacts,
}: BuildProviderRatesArgs): Record<string, Rate> | undefined {
  if (!isRecord(provider) || !isRecord(provider.models)) return undefined
  const models = provider.models
  const rates = collectProviderRates({
    models,
    modelKeys: Object.keys(models).toSorted(compareKeys),
    baseFacts,
  })
  const sorted = sortRates(rates)
  const sortedKeys = Object.keys(sorted)
  if (sortedKeys.length === 0) return undefined
  return sorted
}

function collectProviderRates({
  models,
  modelKeys,
  baseFacts,
}: ModelRatesArgs): Record<string, Rate> {
  const rates: Record<string, Rate> = {}
  for (const modelKey of modelKeys) {
    const model = models[modelKey]
    if (!isRecord(model)) continue
    const rate = resolveRate({ cost: model.cost, facts: baseFacts })
    if (rate) rates[modelKey] = rate
  }
  for (const modelKey of modelKeys) {
    const model = models[modelKey]
    if (!isRecord(model)) continue
    const modeRates = resolveModelModeRates({
      modelKey,
      model,
      models,
      baseFacts,
    })
    Object.assign(rates, modeRates)
  }
  return rates
}

function resolveModelModeRates({
  modelKey,
  model,
  models,
  baseFacts,
}: ModelModeRatesArgs): Record<string, Rate> {
  const rates: Record<string, Rate> = {}
  const modes = resolvedModes(model.experimental)
  if (!modes) return rates
  for (const modeKey of Object.keys(modes).toSorted(compareKeys)) {
    const mode = modes[modeKey]
    if (!isRecord(mode)) continue
    const alias = `${modelKey}-${modeKey}`
    if (Object.hasOwn(models, alias)) continue
    const rate = resolveModeRate({ model, mode, baseFacts })
    if (rate) rates[alias] = rate
  }
  return rates
}

function resolvedModes(experimental: unknown): Json | undefined {
  if (!isRecord(experimental) || !isRecord(experimental.modes)) return undefined
  return experimental.modes
}

function resolveModeRate({
  model,
  mode,
  baseFacts,
}: ResolveModeRateArgs): Rate | undefined {
  const tier = modeTier(mode)
  const facts: Facts = {
    ...baseFacts,
    ...(tier === undefined ? {} : { service_tier: tier }),
  }
  const cost = isRecord(mode.cost) ? mode.cost : model.cost
  return resolveRate({ cost, facts })
}

function sortRates(rates: Record<string, Rate>): Record<string, Rate> {
  const sorted: Record<string, Rate> = {}
  for (const modelKey of Object.keys(rates).toSorted(compareKeys)) {
    const rate = rates[modelKey]
    if (rate) sorted[modelKey] = rate
  }
  return sorted
}

function formatRate(rate: Rate): string {
  return `[${rate.map((value) => JSON.stringify(value)).join(", ")}]`
}

function wrapValues(rate: Rate): string[] {
  const indent = "        "
  const values = rate.map((value) => `${JSON.stringify(value)},`)
  const lines: string[] = []
  let line = indent
  for (const value of values) {
    const next = line === indent ? `${indent}${value}` : `${line} ${value}`
    if (next.length > 80 && line !== indent) {
      lines.push(line)
      line = `${indent}${value}`
      continue
    }
    line = next
  }
  lines.push(line)
  return lines
}

function formatModelLines(modelKey: string, rate: Rate): string[] {
  const key = JSON.stringify(modelKey)
  const single = `      ${key}: ${formatRate(rate)},`
  if (single.length <= 80) return [single]
  return [`      ${key}: [`, ...wrapValues(rate), "      ],"]
}

function formatCatalog({
  source,
  evaluatedOn,
  providers,
}: FormatCatalogArgs): string {
  const providerKeys = Object.keys(providers)
  const providerCount = providerKeys.length
  const allModels = Object.values(providers)
  const modelCount = allModels.reduce((total, models) => {
    const modelKeys = Object.keys(models)
    return total + modelKeys.length
  }, 0)
  const lines = [
    `// Generated from ${source} (evaluated ${evaluatedOn}).`,
    `// ${providerCount} providers, ${modelCount} priced model ids.`,
    "// USD per 1M tokens: [input, output, cacheRead, cacheWrite, reasoning].",
    "// Standard tier, default cache TTL, no context-tier or time-of-day guesses.",
    "// Do not edit by hand. Refresh with: bun run refresh-models-dev",
    "export type ModelsDevRate = readonly [",
    "  input: number,",
    "  output: number,",
    "  cacheRead: number,",
    "  cacheWrite: number,",
    "  reasoning: number,",
    "]",
    "export interface ModelsDevCatalog {",
    "  readonly source: string",
    "  readonly evaluatedOn: string",
    "  readonly providers: Readonly<",
    "    Record<string, Readonly<Record<string, ModelsDevRate>>>",
    "  >",
    "}",
    "export const MODELS_DEV_CATALOG: ModelsDevCatalog = {",
    `  source: ${JSON.stringify(source)},`,
    `  evaluatedOn: ${JSON.stringify(evaluatedOn)},`,
    "  providers: {",
  ]
  for (const [providerKey, models] of Object.entries(providers)) {
    lines.push(`    ${JSON.stringify(providerKey)}: {`)
    for (const [modelKey, rate] of Object.entries(models)) {
      lines.push(...formatModelLines(modelKey, rate))
    }
    lines.push("    },")
  }
  lines.push("  },", "}", "")
  return lines.join("\n")
}

async function loadCatalog(source: string): Promise<Json> {
  if (source.startsWith("https://")) {
    // oxlint-disable-next-line no-restricted-globals -- Refresh fetches the public models.dev catalog with no credentials.
    const response = await fetch(source)
    if (!response.ok) {
      throw new Error(`${source} returned ${response.status}`)
    }
    const body: unknown = await response.json()
    if (!isRecord(body)) throw new Error("Expected a JSON object")
    return body
  }
  // oxlint-disable-next-line no-undef -- Bun runtime provides Bun.file.
  const body: unknown = await Bun.file(source).json()
  if (!isRecord(body)) throw new Error("Expected a JSON object")
  return body
}

function parseArguments(): { source: string; evaluatedOn: string } {
  const positional: string[] = []
  let evaluatedOn = new Date().toISOString().slice(0, 10)
  for (const argument of process.argv.slice(2)) {
    if (argument.startsWith("--date=")) {
      evaluatedOn = argument.slice("--date=".length)
      continue
    }
    if (argument.startsWith("--")) {
      throw new Error(`Unknown option: ${argument}`)
    }
    positional.push(argument)
  }
  const normalized = new Date(`${evaluatedOn}T00:00:00Z`)
  if (
    Number.isNaN(normalized.getTime()) ||
    normalized.toISOString().slice(0, 10) !== evaluatedOn
  ) {
    throw new Error("Date must be YYYY-MM-DD")
  }
  return { source: positional[0] ?? DEFAULT_SOURCE, evaluatedOn }
}

const { source, evaluatedOn } = parseArguments()
const catalog = await loadCatalog(source)
const providers = buildProviders(catalog, evaluatedOn)
const output = formatCatalog({ source, evaluatedOn, providers })
// oxlint-disable-next-line no-undef -- Bun runtime provides Bun.write.
await Bun.write(OUTPUT, output)
