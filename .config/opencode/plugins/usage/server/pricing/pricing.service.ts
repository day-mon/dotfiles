import { MODELS_DEV_CATALOG, type ModelsDevRate } from "./models.generated"

export interface PriceInput {
  readonly providerID: string
  readonly modelID: string
  readonly tokens: {
    readonly input: number
    readonly output: number
    readonly reasoning: number
    readonly cache: { readonly read: number; readonly write: number }
  }
}

export type PriceEstimate =
  | { readonly status: "priced"; readonly cost: number }
  | { readonly status: "unpriced" }

export class Pricing {
  static readonly source = MODELS_DEV_CATALOG.source
  static readonly evaluatedOn = MODELS_DEV_CATALOG.evaluatedOn

  static rate(providerID: string, modelID: string): ModelsDevRate | undefined {
    const providers = MODELS_DEV_CATALOG.providers
    if (!Object.hasOwn(providers, providerID)) return undefined
    const models = providers[providerID]
    if (!models || !Object.hasOwn(models, modelID)) return undefined
    return models[modelID]
  }

  static estimate({ providerID, modelID, tokens }: PriceInput): PriceEstimate {
    const rate = this.rate(providerID, modelID)
    if (!rate) return { status: "unpriced" }
    const [input, output, cacheRead, cacheWrite, reasoning] = rate
    return {
      status: "priced",
      cost:
        (tokens.input * input +
          tokens.output * output +
          tokens.reasoning * reasoning +
          tokens.cache.read * cacheRead +
          tokens.cache.write * cacheWrite) /
        1_000_000,
    }
  }
}
