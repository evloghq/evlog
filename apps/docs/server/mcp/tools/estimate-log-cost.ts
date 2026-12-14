import { createError } from 'evlog'
import { defineMcpTool } from 'nitro-mcp-toolkit'
import { z } from 'zod'
import {
  estimateLogCost,
  EVLOG_EVENT_BYTES,
  LOG_COST_PROVIDERS,
  PINO_LINE_BYTES,
  PRICES_READ_ON,
} from '../../../app/utils/log-cost'

const PROVIDER_IDS = LOG_COST_PROVIDERS.map(p => p.id) as [string, ...string[]]

export default defineMcpTool({
  name: 'estimate-log-cost',
  description:
    `Compare monthly log cost before and after evlog (${PINO_LINE_BYTES} B/pino vs ${EVLOG_EVENT_BYTES} B/evlog). Presets read ${PRICES_READ_ON}.`,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: z.object({
    requestsPerMonth: z.number().positive().describe('Monthly requests'),
    linesPerRequest: z.number().min(1).default(4).describe('Current lines/request'),
    provider: z.enum(PROVIDER_IDS).optional().describe('Provider preset'),
    perGb: z.number().min(0).optional().describe('USD per GB ingested'),
    perMillionIndexed: z.number().min(0).optional().describe('USD per 1M events'),
    keepPercent: z.number().min(1).max(100).default(100).describe('% kept after sampling'),
  }).meta({
    examples: [{ requestsPerMonth: 10_000_000, linesPerRequest: 4, provider: 'datadog' }],
  }),
  outputSchema: z.object({
    currency: z.string(),
    before: z.object({ events: z.number(), gb: z.number(), cost: z.number() }),
    after: z.object({ events: z.number(), gb: z.number(), cost: z.number() }),
    saved: z.number(),
    savedPercent: z.number(),
    basis: z.object({
      pinoLineBytes: z.number(),
      evlogEventBytes: z.number(),
      ratesFrom: z.string(),
      ratesReadOn: z.string(),
      perGb: z.number(),
      perMillionIndexed: z.number(),
      keepPercent: z.number(),
    }),
  }),
  handler: ({ requestsPerMonth, linesPerRequest, provider, perGb, perMillionIndexed, keepPercent }) => {
    const preset = LOG_COST_PROVIDERS.find(p => p.id === provider)
    if (provider && !preset) {
      throw createError({ status: 400, message: `Unknown provider "${provider}"`, fix: `Use one of: ${PROVIDER_IDS.join(', ')}.` })
    }
    const gbRate = perGb ?? preset?.perGb
    const indexedRate = perMillionIndexed ?? preset?.perMillionIndexed
    if (gbRate === undefined || indexedRate === undefined) {
      throw createError({ status: 400, message: 'No rate to price against', fix: 'Pass a provider, or both perGb and perMillionIndexed.' })
    }

    const estimate = estimateLogCost({
      requestsPerMonth,
      linesPerRequest,
      perGb: gbRate,
      perMillionIndexed: indexedRate,
      keepRatio: keepPercent / 100,
    })

    return {
      currency: 'USD',
      before: estimate.before,
      after: estimate.after,
      saved: estimate.saved,
      savedPercent: Math.round(estimate.savedRatio * 100),
      basis: {
        pinoLineBytes: PINO_LINE_BYTES,
        evlogEventBytes: EVLOG_EVENT_BYTES,
        ratesFrom: preset ? `${preset.name} list rate (${preset.note})` : 'caller-supplied rates',
        ratesReadOn: PRICES_READ_ON,
        perGb: gbRate,
        perMillionIndexed: indexedRate,
        keepPercent,
      },
    }
  },
})
