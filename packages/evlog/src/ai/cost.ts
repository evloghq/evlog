interface TokenRates {
  /** Dollars per 1M input tokens. */
  input: number
  /** Dollars per 1M output tokens. */
  output: number
  /**
   * Dollars per 1M input tokens read from the prompt cache.
   * @default the `input` rate
   */
  cacheRead?: number
  /**
   * Dollars per 1M input tokens written to the prompt cache.
   * @default the `input` rate
   */
  cacheWrite?: number
}

/**
 * Pricing entry for a single model, in dollars per 1 million tokens.
 *
 * @example
 * ```ts
 * const haiku: ModelCost = {
 *   input: 0.1,
 *   output: 0.5,
 *   cacheRead: 0.01,
 *   cacheWrite: 0.125,
 *   longPrompt: { above: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
 * }
 * ```
 */
export interface ModelCost extends TokenRates {
  /**
   * Rates for the whole call once its prompt, cached tokens included, is longer
   * than `above` tokens.
   */
  longPrompt?: TokenRates & { above: number }
}

/** `inputTokens` includes the cached tokens. */
export interface CallTokens {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
}

export function estimateCallCost(pricing: ModelCost, tokens: CallTokens): number {
  const { longPrompt } = pricing
  const rates = longPrompt && tokens.inputTokens > longPrompt.above ? longPrompt : pricing
  const { input, output, cacheRead = input, cacheWrite = input } = rates
  const uncachedTokens = Math.max(0, tokens.inputTokens - tokens.cacheReadTokens - tokens.cacheWriteTokens)
  return (
    uncachedTokens * input
    + tokens.cacheReadTokens * cacheRead
    + tokens.cacheWriteTokens * cacheWrite
    + tokens.outputTokens * output
  ) / 1_000_000
}

function normalizeModelId(id: string): string {
  return id.slice(id.indexOf('/') + 1).replaceAll('.', '-')
}

/**
 * One model has several IDs: `claude-haiku-5.5` on a gateway, `claude-haiku-5-5`
 * in the stream of the same gateway, and a dated snapshot such as
 * `gpt-4o-2024-08-06` in a response to `gpt-4o`. The closest key wins.
 */
export function findModelCost(costMap: Record<string, ModelCost>, model: string): ModelCost | undefined {
  if (Object.hasOwn(costMap, model)) return costMap[model]
  const id = normalizeModelId(model)
  const undatedId = id.replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, '')
  const entries = Object.entries(costMap)
  const match = entries.find(([key]) => normalizeModelId(key) === id)
    ?? entries.find(([key]) => normalizeModelId(key) === undatedId)
  return match?.[1]
}

export type ProviderMetadata = Record<string, Record<string, unknown> | undefined>

const XAI_TICKS_PER_DOLLAR = 10_000_000_000

/**
 * The dollars a provider says it charged for a call. The gateway comes first
 * because its metadata sits next to the metadata of the provider it routed to.
 *
 * @upstream https://vercel.com/docs/ai-gateway/observability-and-spend/response-metadata "The total charge for the request"
 * @upstream https://openrouter.ai/docs/guides/administration/usage-accounting "The total amount charged to your account"
 * @upstream https://docs.x.ai/developers/cost-tracking "This is the actual amount billed"
 */
export function readReportedCost(metadata: ProviderMetadata | undefined): number | undefined {
  if (!metadata) return undefined
  const { gateway, openrouter, xai } = metadata
  if (gateway) return toAmount(gateway.gatewayCost ?? gateway.cost)
  if (openrouter) return toAmount((openrouter.usage as { cost?: unknown } | undefined)?.cost)
  const ticks = toAmount(xai?.costInUsdTicks)
  return ticks === undefined ? undefined : ticks / XAI_TICKS_PER_DOLLAR
}

function toAmount(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
  const amount = Number.parseFloat(String(value))
  return Number.isFinite(amount) ? amount : undefined
}
