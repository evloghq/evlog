import type { WideEvent } from '../types'
import type { ConfigField } from '../shared/config'
import { formatPublicEnvKeys, resolveAdapterConfig } from '../shared/config'
import type { HttpDrainRequest } from '../shared/drain'
import { defineHttpDrain, sendEncodedDrainRequest } from '../shared/drain'
import { trimTrailingSlashes } from '../utils'

const DEFAULT_LOGLANE_ENDPOINT = 'https://events.loglane.dev'
const DEFAULT_LOGLANE_DATASET = 'evlog'

export interface LoglaneConfig {
  /** Loglane ingest token (`lli_...`), sent as `x-loglane-token`. A Loglane API key (`llk_...`) cannot send events. */
  apiKey: string
  /**
   * Dataset the events are written to. Loglane creates it on first use.
   * Must be 1 to 64 letters, digits, dots, dashes, or underscores.
   * @default `'evlog'`
   */
  dataset?: string
  /** Override the service name on each event. Defaults to each event's `service` field. */
  serviceName?: string
  /**
   * Base URL of the Loglane events endpoint. Self-hosted deployments serve it at `https://events.<domain>`.
   * @default `'https://events.loglane.dev'` (Loglane Cloud)
   */
  endpoint?: string
  /** Request timeout in milliseconds. @default 5000 */
  timeout?: number
  /** Number of retry attempts on transient failures. @default 2 */
  retries?: number
}

// LOGLANE_API_KEY is absent on purpose: Loglane's own CLI reads an `llk_` key from it, and ingest rejects those.
const API_KEY_ENV = ['NUXT_LOGLANE_INGEST_TOKEN', 'LOGLANE_INGEST_TOKEN']

const LOGLANE_FIELDS: ConfigField<LoglaneConfig>[] = [
  { key: 'apiKey', env: API_KEY_ENV },
  { key: 'dataset', env: ['NUXT_LOGLANE_DATASET', 'LOGLANE_DATASET'] },
  { key: 'serviceName', env: ['NUXT_LOGLANE_SERVICE_NAME', 'LOGLANE_SERVICE_NAME'] },
  { key: 'endpoint', env: ['NUXT_LOGLANE_INGEST_URL', 'LOGLANE_INGEST_URL'] },
  { key: 'timeout' },
  { key: 'retries' },
]

const DURATION_PATTERN = /^(\d+(?:\.\d+)?)(ms|s)$/

function parseDurationMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return undefined
  const match = DURATION_PATTERN.exec(value.trim())
  if (!match) return undefined
  return Math.round(Number(match[1]) * (match[2] === 's' ? 1000 : 1))
}

// Loglane reads the message of an error-level event as its error and groups by it, so error text stands
// alone and the request line carries no duration.
function formatLoglaneMessage(event: WideEvent): string {
  const error = event.error as { message?: unknown } | string | undefined
  const errorMessage = typeof error === 'string' ? error : error?.message
  if (typeof errorMessage === 'string' && errorMessage) return errorMessage
  if (!event.method || !event.path) return ''
  const request = `${event.method} ${event.path}`
  return event.status === undefined ? request : `${request} ${event.status}`
}

/**
 * Resolve the Loglane JSON events URL (`<endpoint>/v1/<dataset>`).
 * @upstream npm:loglane packages/cli/src/commands/ingest.ts#ingestUrl
 */
export function resolveLoglaneUrl(config: Pick<LoglaneConfig, 'endpoint' | 'dataset'>): string {
  const base = trimTrailingSlashes((config.endpoint ?? '').trim()) || DEFAULT_LOGLANE_ENDPOINT
  const dataset = (config.dataset ?? '').trim() || DEFAULT_LOGLANE_DATASET
  return `${base}/v1/${encodeURIComponent(dataset)}`
}

/**
 * Convert an evlog wide event into the JSON shape Loglane fills its `$metadata.*` fields from:
 * numeric `duration` in milliseconds, `statusCode` mirrored from `status`, and a `message` when
 * none was set (the error message, else `METHOD path status`). Every other field is kept as a
 * queryable attribute.
 * @upstream npm:loglane packages/telemetry/operations/entry.ts#getTracingMetadata
 * @upstream npm:loglane packages/telemetry/operations/entry.ts#getErrorMetadata
 */
export function toLoglaneEvent(event: WideEvent, serviceName?: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...event }
  if (serviceName) out.service = serviceName

  const duration = parseDurationMs(event.durationMs) ?? parseDurationMs(event.duration)
  if (duration !== undefined) out.duration = duration

  if (out.statusCode === undefined && typeof event.status === 'number') {
    out.statusCode = event.status
  }

  if (out.message === undefined) {
    const message = formatLoglaneMessage(event)
    if (message) out.message = message
  }

  return out
}

// @upstream npm:loglane packages/receptors/telemetry-tokens.ts#TOKEN_HEADER
function encodeLoglaneRequest(events: WideEvent[], config: LoglaneConfig): HttpDrainRequest {
  return {
    url: resolveLoglaneUrl(config),
    headers: {
      'Content-Type': 'application/json',
      'x-loglane-token': config.apiKey,
    },
    body: JSON.stringify(events.map(event => toLoglaneEvent(event, config.serviceName))),
  }
}

/**
 * Create a drain that sends wide events to [Loglane](https://loglane.dev/docs/send-data/json-events),
 * on Loglane Cloud or your own deployment.
 *
 * Configuration priority (highest to lowest):
 * 1. Overrides passed to `createLoglaneDrain()`
 * 2. `runtimeConfig.evlog.loglane`
 * 3. `runtimeConfig.loglane`
 * 4. Environment variables: `LOGLANE_INGEST_TOKEN`, `LOGLANE_DATASET`,
 *    `LOGLANE_SERVICE_NAME`, `LOGLANE_INGEST_URL`
 *
 * @example
 * ```ts
 * // Loglane Cloud: set LOGLANE_INGEST_TOKEN
 * initLogger({ drain: createLoglaneDrain() })
 *
 * // Self-hosted
 * initLogger({ drain: createLoglaneDrain({ endpoint: 'https://events.logs.example.com' }) })
 * ```
 */
export function createLoglaneDrain(overrides?: Partial<LoglaneConfig>) {
  return defineHttpDrain<LoglaneConfig>({
    name: 'loglane',
    label: 'Loglane',
    resolve: async () => {
      const config = await resolveAdapterConfig<LoglaneConfig>('loglane', LOGLANE_FIELDS, overrides)
      if (!config.apiKey) {
        console.error(`[evlog/loglane] Missing apiKey. Set ${formatPublicEnvKeys(API_KEY_ENV)} env var or pass apiKey to createLoglaneDrain()`)
        return null
      }
      return config as LoglaneConfig
    },
    encode: encodeLoglaneRequest,
  })
}

/**
 * Send a single wide event to Loglane.
 */
export async function sendToLoglane(event: WideEvent, config: LoglaneConfig): Promise<void> {
  await sendBatchToLoglane([event], config)
}

/**
 * Send a batch of wide events to Loglane in one request.
 */
export async function sendBatchToLoglane(events: WideEvent[], config: LoglaneConfig): Promise<void> {
  if (!config.apiKey) {
    throw new Error('[evlog/loglane] Missing apiKey')
  }
  if (events.length === 0) return
  await sendEncodedDrainRequest(encodeLoglaneRequest(events, config), {
    label: 'Loglane',
    source: 'loglane',
    timeout: config.timeout,
    retries: config.retries,
  })
}
