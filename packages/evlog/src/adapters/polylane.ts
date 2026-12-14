import type { WideEvent } from '../types'
import type { ConfigField } from '../shared/config'
import { formatPublicEnvKeys, resolveAdapterConfig } from '../shared/config'
import type { HttpDrainRequest } from '../shared/drain'
import { defineHttpDrain, sendEncodedDrainRequest } from '../shared/drain'
import { formatDuration, trimTrailingSlashes } from '../utils'

const DEFAULT_POLYLANE_ENDPOINT = 'https://events.polylane.com'
const DEFAULT_POLYLANE_DATASET = 'evlog'

export interface PolylaneConfig {
  /** Polylane telemetry token, sent as `x-polylane-telemetry-token`. */
  apiKey: string
  /**
   * Dataset name appended to `/v1/<dataset>`.
   * Must be 1 to 64 letters, digits, dots, dashes, or underscores.
   * @default `'evlog'`
   */
  dataset?: string
  /**
   * Override the service name sent on each event and in the `x-polylane-service` header.
   * Defaults to each event's `service` field.
   */
  serviceName?: string
  /**
   * Base URL of the Polylane events ingest API.
   * @default `'https://events.polylane.com'`
   */
  endpoint?: string
  /** Request timeout in milliseconds. @default 5000 */
  timeout?: number
  /** Number of retry attempts on transient failures. @default 2 */
  retries?: number
}

const API_KEY_ENV = [
  'NUXT_POLYLANE_TELEMETRY_TOKEN',
  'POLYLANE_TELEMETRY_TOKEN',
  'NUXT_POLYLANE_API_KEY',
  'POLYLANE_API_KEY',
]

const POLYLANE_FIELDS: ConfigField<PolylaneConfig>[] = [
  { key: 'apiKey', env: API_KEY_ENV },
  { key: 'dataset', env: ['NUXT_POLYLANE_DATASET', 'POLYLANE_DATASET'] },
  { key: 'serviceName', env: ['NUXT_POLYLANE_SERVICE', 'POLYLANE_SERVICE', 'NUXT_POLYLANE_SERVICE_NAME', 'POLYLANE_SERVICE_NAME'] },
  { key: 'endpoint', env: ['NUXT_POLYLANE_ENDPOINT', 'POLYLANE_ENDPOINT'] },
  { key: 'timeout' },
  { key: 'retries' },
]

const DURATION_PATTERN = /^(\d+(?:\.\d+)?)(ms|s)$/

function parseDurationMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return undefined
  const match = DURATION_PATTERN.exec(value.trim())
  if (!match) return undefined
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return undefined
  return match[2] === 's' ? Math.round(amount * 1000) : Math.round(amount)
}

function formatPolylaneMessage(event: WideEvent, durationMs?: number): string {
  const parts: string[] = []
  if (event.method && event.path) parts.push(`${event.method} ${event.path}`)
  if (event.status !== undefined) parts.push(String(event.status))
  if (typeof event.duration === 'string' && event.duration) {
    parts.push(`in ${event.duration}`)
  } else if (durationMs !== undefined) {
    parts.push(`in ${formatDuration(durationMs)}`)
  }
  const error = event.error as { message?: unknown } | string | undefined
  if (typeof error === 'string') {
    if (error) parts.push(error)
  } else if (typeof error?.message === 'string' && error.message) {
    parts.push(error.message)
  }
  return parts.join(' ')
}

/**
 * Resolve the Polylane JSON events ingest URL (`<endpoint>/v1/<dataset>`).
 * @upstream https://docs.polylane.com/connect/telemetry "Send a POST request to https://events.polylane.com/v1/<dataset>"
 */
export function resolvePolylaneUrl(config: Pick<PolylaneConfig, 'endpoint' | 'dataset'>): string {
  const base = trimTrailingSlashes((config.endpoint ?? '').trim()) || DEFAULT_POLYLANE_ENDPOINT
  const dataset = (config.dataset ?? '').trim() || DEFAULT_POLYLANE_DATASET
  return `${base}/v1/${encodeURIComponent(dataset)}`
}

/**
 * Convert an evlog wide event into the JSON shape Polylane's standard fields read:
 * numeric `duration` in milliseconds, `statusCode` mirrored from `status`, and a
 * headline `message` when none was set. Every other wide-event field is preserved
 * as a queryable attribute.
 * @upstream https://docs.polylane.com/connect/telemetry "duration The duration in milliseconds."
 */
export function toPolylaneEvent(event: WideEvent, serviceName?: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...event }
  if (serviceName) out.service = serviceName

  const numericDuration = parseDurationMs(event.durationMs) ?? parseDurationMs(event.duration)
  if (numericDuration !== undefined) {
    out.duration = numericDuration
  }

  if (out.statusCode === undefined && typeof event.status === 'number') {
    out.statusCode = event.status
  }

  if (out.message === undefined) {
    const headline = formatPolylaneMessage(event, numericDuration)
    if (headline) out.message = headline
  }

  return out
}

// @upstream https://docs.polylane.com/connect/telemetry "Set the service name in the x-polylane-service header"
function encodePolylaneRequest(events: WideEvent[], config: PolylaneConfig): HttpDrainRequest {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-polylane-telemetry-token': config.apiKey,
  }
  if (config.serviceName) {
    headers['x-polylane-service'] = config.serviceName
  }
  return {
    url: resolvePolylaneUrl(config),
    headers,
    body: JSON.stringify(events.map(event => toPolylaneEvent(event, config.serviceName))),
  }
}

/**
 * Create a drain that sends wide events to [Polylane](https://docs.polylane.com/connect/telemetry).
 *
 * Configuration priority (highest to lowest):
 * 1. Overrides passed to `createPolylaneDrain()`
 * 2. `runtimeConfig.evlog.polylane`
 * 3. `runtimeConfig.polylane`
 * 4. Environment variables: `POLYLANE_TELEMETRY_TOKEN` (or `POLYLANE_API_KEY`),
 *    `POLYLANE_DATASET`, `POLYLANE_SERVICE`, `POLYLANE_ENDPOINT`
 *
 * @example
 * ```ts
 * // Zero config — set POLYLANE_TELEMETRY_TOKEN
 * initLogger({ drain: createPolylaneDrain() })
 *
 * // With overrides
 * initLogger({ drain: createPolylaneDrain({ dataset: 'checkout-api' }) })
 * ```
 */
export function createPolylaneDrain(overrides?: Partial<PolylaneConfig>) {
  return defineHttpDrain<PolylaneConfig>({
    name: 'polylane',
    label: 'Polylane',
    resolve: async () => {
      const config = await resolveAdapterConfig<PolylaneConfig>('polylane', POLYLANE_FIELDS, overrides)
      if (!config.apiKey) {
        console.error(`[evlog/polylane] Missing apiKey. Set ${formatPublicEnvKeys(API_KEY_ENV)} env var or pass apiKey to createPolylaneDrain()`)
        return null
      }
      return config as PolylaneConfig
    },
    encode: encodePolylaneRequest,
  })
}

/**
 * Send a single wide event to Polylane.
 */
export async function sendToPolylane(event: WideEvent, config: PolylaneConfig): Promise<void> {
  await sendBatchToPolylane([event], config)
}

/**
 * Send a batch of wide events to Polylane in one request.
 */
export async function sendBatchToPolylane(events: WideEvent[], config: PolylaneConfig): Promise<void> {
  if (!config.apiKey) {
    throw new Error('[evlog/polylane] Missing apiKey')
  }
  if (events.length === 0) return
  await sendEncodedDrainRequest(encodePolylaneRequest(events, config), {
    label: 'Polylane',
    source: 'polylane',
    timeout: config.timeout,
    retries: config.retries,
  })
}
