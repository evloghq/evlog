import type { WideEvent } from '../types'
import type { ConfigField } from '../shared/config'
import { formatPublicEnvKeys, resolveAdapterConfig } from '../shared/config'
import { chunkSerialized, utf8ByteLength } from '../shared/chunk'
import type { HttpDrainRequest } from '../shared/drain'
import { defineDrain, sendEncodedDrainRequest } from '../shared/drain'
import { formatEventSummary } from '../shared/event'
import { trimTrailingSlashes } from '../utils'

export interface DatadogConfig {
  /** Datadog API key with Logs intake permission */
  apiKey: string
  /**
   * Datadog site hostname (e.g. `datadoghq.com`, `datadoghq.eu`, `us3.datadoghq.com`, `ddog-gov.com`).
   * Ignored when `intakeUrl` is set. Default: `datadoghq.com`
   */
  site?: string
  /**
   * Full Logs HTTP intake URL. When set, overrides the URL derived from `site`.
   * Default: `https://http-intake.logs.${site}/api/v2/logs`
   */
  intakeUrl?: string
  /** Request timeout in milliseconds. Default: 5000 */
  timeout?: number
  /** Number of retry attempts on transient failures. Default: 2 */
  retries?: number
  /**
   * Repository URL sent as the `git.repository_url` tag (e.g. `github.com/acme/shop`). With the
   * commit, it lets Datadog show source code next to stack frames in Error Tracking. When neither
   * this option nor `DD_GIT_REPOSITORY_URL` is set, `createDatadogDrain` detects it from the
   * GitHub Actions or Vercel environment ({@link detectDatadogRepositoryUrl}).
   */
  repositoryUrl?: string
  /**
   * Commit SHA sent as the `git.commit.sha` tag when the wide event has no `commitHash`.
   */
  commitSha?: string
}

/** The config fields {@link toDatadogLog} reads. */
export type DatadogLogOptions = Pick<DatadogConfig, 'repositoryUrl' | 'commitSha'>

const DATADOG_FIELDS: ConfigField<DatadogConfig>[] = [
  { key: 'apiKey', env: ['NUXT_DATADOG_API_KEY', 'DATADOG_API_KEY', 'DD_API_KEY'] },
  { key: 'site', env: ['NUXT_DATADOG_SITE', 'DATADOG_SITE', 'DD_SITE'] },
  { key: 'intakeUrl', env: ['NUXT_DATADOG_LOGS_URL', 'DATADOG_LOGS_URL'] },
  { key: 'timeout' },
  { key: 'retries' },
  { key: 'repositoryUrl', env: ['NUXT_DATADOG_GIT_REPOSITORY_URL', 'DD_GIT_REPOSITORY_URL'] },
  { key: 'commitSha', env: ['NUXT_DATADOG_GIT_COMMIT_SHA', 'DD_GIT_COMMIT_SHA'] },
]

const DEFAULT_SITE = 'datadoghq.com'

/**
 * Datadog treats **`status`** as log severity. evlog uses **`status`** for HTTP response codes on the wide event and
 * inside **`error`** (structured errors). Rename every **numeric** `status` at any depth to **`httpStatusCode`** so
 * nothing in the payload collides with reserved severity when Datadog processes attributes.
 *
 * Does not mutate the original {@link WideEvent} (builds new objects).
 */
export function sanitizeWideEventForDatadog(event: WideEvent): Record<string, unknown> {
  return deepRenameNumericHttpStatus(event as Record<string, unknown>) as Record<string, unknown>
}

function deepRenameNumericHttpStatus(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(deepRenameNumericHttpStatus)
  const obj = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'status' && typeof v === 'number') {
      out.httpStatusCode = v
    } else {
      out[k] = deepRenameNumericHttpStatus(v)
    }
  }
  return out
}

/**
 * Single-line summary for Datadog’s `message` column (Live Tail / Explorer list view).
 * Full context stays under {@link toDatadogLog}'s `evlog` object.
 */
export function formatDatadogMessageLine(event: WideEvent): string {
  const levelU = event.level.toUpperCase()
  const summary = formatEventSummary(event)
  if (summary) return `${levelU} ${summary}`
  return event.service ? `${levelU} ${event.service}` : levelU
}

/**
 * Severity for Datadog’s reserved `status` field (drives Live Tail coloring and facets).
 *
 * Uses the wide event’s **`level`** first (`log.error()` / `log.warn()`). If the level is
 * still `info`, falls back to the HTTP **`status`** on the wide event (`status: 4xx` → `warn`,
 * `5xx` → `error`) so client/server error responses are visible even when no `log.error()`
 * ran. Purely business errors on **HTTP 200** only change Datadog if you call `log.error()`.
 */
export function resolveDatadogLogStatus(event: WideEvent): 'error' | 'warn' | 'info' | 'debug' {
  if (event.level === 'error' || event.level === 'fatal') return 'error'
  if (event.level === 'warn') return 'warn'
  if (event.level === 'debug' || event.level === 'trace') return 'debug'
  const code = typeof event.status === 'number' ? event.status : undefined
  if (code !== undefined && code >= 500) return 'error'
  if (code !== undefined && code >= 400) return 'warn'
  return 'info'
}

/**
 * Lift `event.traceId` / `event.spanId` into Datadog’s reserved **`dd`** block.
 *
 * Datadog’s log-to-trace correlation only reads `dd.trace_id` / `dd.span_id` at the **root** of the
 * log payload — the copies nested under `evlog` are searchable but never correlate. Populated by
 * `createTraceContextEnricher` (part of `createDefaultEnrichers()`), so this works out of the box.
 *
 * Returns `undefined` when neither id is a non-empty string, so the key stays absent for anyone
 * not running trace context.
 */
export function resolveDatadogTraceContext(event: WideEvent): Record<string, string> | undefined {
  const dd: Record<string, string> = {}
  if (typeof event.traceId === 'string' && event.traceId.length > 0) {
    dd.trace_id = event.traceId
  }
  if (typeof event.spanId === 'string' && event.spanId.length > 0) {
    dd.span_id = toDatadogSpanId(event.spanId)
  }
  return Object.keys(dd).length > 0 ? dd : undefined
}

/**
 * A W3C span id is 16 hex digits. Datadog correlates on the decimal form of the same
 * 64-bit value, which is what its own tracers write, so convert it. Any other shape passes through.
 */
function toDatadogSpanId(spanId: string): string {
  return /^[\da-f]{16}$/i.test(spanId) ? BigInt(`0x${spanId}`).toString() : spanId
}

/**
 * Lift the wide event's error into Datadog's reserved root **`error`** attributes.
 *
 * [Error Tracking for Logs](https://docs.datadoghq.com/logs/error_tracking/backend/) only reads
 * `error.kind`, `error.message` and `error.stack` at the **root** of the log, and needs `error.kind`
 * or `error.stack` plus an error status. The copy under `evlog.error` is never picked up.
 *
 * Returns `undefined` unless the event's `level` is `error` or `fatal` and its `error` carries a
 * non-empty `name`, `message` or `stack`, so other logs keep no root `error` key.
 *
 * Client errors are left out at `error` level: a thrown 404, 401 or validation 400 goes through
 * `log.error()` in most integrations, but it is expected traffic, not an issue to track. The HTTP
 * code is read from `error.status`, then `error.statusCode`, then the event's `status`. A `fatal`
 * event is always tracked.
 */
export function resolveDatadogError(event: WideEvent): Record<string, string> | undefined {
  if (event.level !== 'error' && event.level !== 'fatal') return undefined
  const source = event.error
  const record: Record<string, unknown> = typeof source === 'string'
    ? { message: source }
    : typeof source === 'object' && source !== null ? source as Record<string, unknown> : {}
  if (event.level === 'error' && isClientErrorStatus(record.status ?? record.statusCode ?? event.status)) return undefined

  const error: Record<string, string> = {}
  if (isNonEmptyString(record.name)) error.kind = record.name
  if (isNonEmptyString(record.message)) error.message = record.message
  if (isNonEmptyString(record.stack)) error.stack = record.stack
  return Object.keys(error).length > 0 ? error : undefined
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isClientErrorStatus(value: unknown): boolean {
  // Only numbers and strings: converting an arbitrary object can throw and stop the whole batch.
  if (typeof value !== 'number' && typeof value !== 'string') return false
  const status = Number(value)
  return status >= 400 && status < 500
}

/**
 * `git.commit.sha` and `git.repository_url` tags for Datadog's
 * [source code integration](https://docs.datadoghq.com/source_code/), which shows code snippets
 * next to stack frames in Error Tracking. The commit comes from the event's `commitHash` (detected
 * from `COMMIT_SHA`, `GITHUB_SHA`, `VERCEL_GIT_COMMIT_SHA`…) or `options.commitSha`. A value with a
 * comma or whitespace is skipped, since it would break the comma-separated `ddtags`.
 */
export function resolveDatadogGitTags(event: WideEvent, options: DatadogLogOptions = {}): string[] {
  const tags: string[] = []
  const commit = isTagValue(event.commitHash) ? event.commitHash : options.commitSha
  if (isTagValue(commit)) tags.push(`git.commit.sha:${commit}`)
  if (isTagValue(options.repositoryUrl)) tags.push(`git.repository_url:${options.repositoryUrl}`)
  return tags
}

/** Hosts for the `VERCEL_GIT_PROVIDER` values Vercel documents. */
const VERCEL_GIT_HOSTS: Record<string, string> = {
  github: 'github.com',
  gitlab: 'gitlab.com',
  bitbucket: 'bitbucket.org',
}

/**
 * Detect the repository for the `git.repository_url` tag from the host's environment, in
 * Datadog's format (no scheme, e.g. `github.com/acme/shop`):
 * - GitHub Actions: `GITHUB_SERVER_URL` + `GITHUB_REPOSITORY`
 * - Vercel: `VERCEL_GIT_PROVIDER` + `VERCEL_GIT_REPO_OWNER` + `VERCEL_GIT_REPO_SLUG`
 *
 * Returns `undefined` when no complete set of variables is present.
 * @see https://docs.github.com/en/actions/reference/workflows-and-actions/variables
 * @see https://vercel.com/docs/environment-variables/system-environment-variables
 */
export function detectDatadogRepositoryUrl(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
): string | undefined {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY } = env
  if (isNonEmptyString(GITHUB_SERVER_URL) && isNonEmptyString(GITHUB_REPOSITORY)) {
    let host = GITHUB_SERVER_URL.replace(/^[a-z][a-z\d+.-]*:\/\//i, '')
    // A loop, not /\/+$/, which backtracks polynomially on long runs of slashes.
    while (host.endsWith('/')) host = host.slice(0, -1)
    if (host) return `${host}/${GITHUB_REPOSITORY}`
  }

  const { VERCEL_GIT_PROVIDER, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG } = env
  const provider = VERCEL_GIT_PROVIDER?.toLowerCase()
  const vercelHost = provider && Object.hasOwn(VERCEL_GIT_HOSTS, provider) ? VERCEL_GIT_HOSTS[provider] : undefined
  if (vercelHost && isNonEmptyString(VERCEL_GIT_REPO_OWNER) && isNonEmptyString(VERCEL_GIT_REPO_SLUG)) {
    return `${vercelHost}/${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}`
  }

  return undefined
}

function isTagValue(value: unknown): value is string {
  return isNonEmptyString(value) && !/[\s,]/.test(value)
}

/**
 * Map an evlog wide event to a [Datadog Logs API v2](https://docs.datadoghq.com/api/latest/logs/) log object.
 *
 * Shape:
 * - **`message`** — short line for the list view (`formatDatadogMessageLine`)
 * - **`evlog`** — full sanitized wide event (HTTP codes as `httpStatusCode`); use facets like `@evlog.path`
 * - **`dd`** — `{ trace_id, span_id }` when the event carries trace context, for log-to-trace correlation
 * - **`error`** — `{ kind, message, stack }` on error and fatal events (not client errors), for Error Tracking
 * - **`status`**, **`service`**, **`ddsource`**, **`ddtags`**, **`timestamp`** — Datadog standard fields;
 *   `ddtags` carries `env`, `version` and the `git.*` tags from {@link resolveDatadogGitTags}
 */
export function toDatadogLog(event: WideEvent, options?: DatadogLogOptions): Record<string, unknown> {
  const ms = Date.parse(event.timestamp)
  const tags = [`env:${event.environment}`]
  const versionTag = event.version
  if (versionTag !== undefined && versionTag !== null && versionTag !== '') {
    tags.push(`version:${String(versionTag)}`)
  }
  tags.push(...resolveDatadogGitTags(event, options))

  const dd = resolveDatadogTraceContext(event)
  const error = resolveDatadogError(event)

  return {
    message: formatDatadogMessageLine(event),
    evlog: sanitizeWideEventForDatadog(event),
    service: event.service,
    status: resolveDatadogLogStatus(event),
    ddsource: 'evlog',
    ddtags: tags.join(','),
    ...(dd ? { dd } : {}),
    ...(error ? { error } : {}),
    ...(Number.isFinite(ms) ? { timestamp: ms } : {}),
  }
}

// @upstream npm:@datadog/datadog-api-client packages/datadog-api-client-v2/apis/LogsApi.ts#LogsApiRequestFactory.submitLog
export function resolveDatadogIntakeUrl(config: Pick<DatadogConfig, 'site' | 'intakeUrl'>): string {
  if (config.intakeUrl) {
    return trimTrailingSlashes(config.intakeUrl)
  }
  const site = trimTrailingSlashes((config.site ?? DEFAULT_SITE).replace(/^\./, ''))
  return `https://http-intake.logs.${site}/api/v2/logs`
}

/**
 * Create a drain function for sending logs to Datadog via the HTTP Logs intake API.
 *
 * Configuration priority (highest to lowest):
 * 1. Overrides passed to `createDatadogDrain()`
 * 2. `runtimeConfig.evlog.datadog`
 * 3. `runtimeConfig.datadog`
 * 4. Environment variables: `DATADOG_*` and common `DD_*` aliases
 *
 * @example
 * ```ts
 * // Zero config — set DD_API_KEY and optionally DD_SITE
 * nitroApp.hooks.hook('evlog:drain', createDatadogDrain())
 *
 * nitroApp.hooks.hook('evlog:drain', createDatadogDrain({
 *   site: 'datadoghq.eu',
 * }))
 * ```
 */
export function createDatadogDrain(overrides?: Partial<DatadogConfig>) {
  return defineDrain<DatadogConfig>({
    name: 'datadog',
    resolve: async () => {
      const config = await resolveAdapterConfig<DatadogConfig>('datadog', DATADOG_FIELDS, overrides)
      if (!config.apiKey) {
        console.error(`[evlog/datadog] Missing API key. Set ${formatPublicEnvKeys(['NUXT_DATADOG_API_KEY', 'DATADOG_API_KEY', 'DD_API_KEY'])}, or pass apiKey to createDatadogDrain()`)
        return null
      }
      if (!isNonEmptyString(config.repositoryUrl)) {
        const detected = detectDatadogRepositoryUrl()
        if (detected) config.repositoryUrl = detected
      }
      return config as DatadogConfig
    },
    send: sendBatchToDatadog,
    // Raw callers (the pipeline) own retries: single attempt unless the config sets retries explicitly.
    rawSend: (events, config) => sendBatchToDatadog(events, { ...config, retries: config.retries ?? 0 }),
  })
}

/**
 * Datadog's Logs intake accepts at most 1000 entries and 5 MB uncompressed per request: larger batches are split.
 * @upstream npm:@datadog/datadog-api-client .generator/schemas/v2/openapi.yaml#/paths/~1api~1v2~1logs/post "Maximum array size if sending multiple logs in an array: 1000 entries"
 */
const DATADOG_MAX_ENTRIES_PER_REQUEST = 1000
const DATADOG_MAX_PAYLOAD_BYTES = 5_000_000
/**
 * Datadog truncates or drops a single log above 1 MB and still answers 2xx, so the request
 * cannot tell evlog the log was lost.
 * @see https://docs.datadoghq.com/api/latest/logs/send-logs
 */
const DATADOG_MAX_LOG_BYTES = 1_000_000
/**
 * Datadog documents `500` as an intake error to retry, on top of the statuses every drain retries.
 * @see https://docs.datadoghq.com/api/latest/logs/send-logs
 */
const DATADOG_RETRY_STATUSES = [500]

/**
 * Serialize one log, removing its largest wide-event fields until it fits Datadog's per-log
 * limit. The removed field names go in `evlogDroppedFields`, so the log stays searchable and
 * says what it lost.
 */
function serializeDatadogLog(event: WideEvent, config: DatadogConfig): string {
  const log = toDatadogLog(event, config)
  const serialized = JSON.stringify(log)
  const bytes = utf8ByteLength(serialized)
  if (bytes <= DATADOG_MAX_LOG_BYTES) return serialized

  const evlog = { ...log.evlog as Record<string, unknown> }
  const size = (key: string) => utf8ByteLength(JSON.stringify(evlog[key]) ?? '')
  const largestFirst = Object.keys(evlog).sort((a, b) => size(b) - size(a))
  const dropped: string[] = []
  let result = serialized
  for (const key of largestFirst) {
    delete evlog[key]
    dropped.push(key)
    result = JSON.stringify({ ...log, evlog, evlogDroppedFields: dropped })
    if (utf8ByteLength(result) <= DATADOG_MAX_LOG_BYTES) break
  }
  console.warn(`[evlog/datadog] A ${bytes}-byte log exceeds Datadog's 1 MB per-log limit, so it was sent without: ${dropped.join(', ')}.`)
  return result
}

function encodeDatadogRequest(logs: string[], config: DatadogConfig): HttpDrainRequest {
  return {
    url: resolveDatadogIntakeUrl(config),
    headers: {
      'Content-Type': 'application/json',
      'DD-API-KEY': config.apiKey,
    },
    body: `[${logs.join(',')}]`,
    compression: 'gzip',
  }
}

export async function sendToDatadog(event: WideEvent, config: DatadogConfig): Promise<void> {
  await sendBatchToDatadog([event], config)
}

/**
 * Send a batch of wide events to Datadog, split into requests of at most 1000
 * entries and 5 MB uncompressed. A log above 1 MB is sent without its largest
 * wide-event fields, named in `evlogDroppedFields`.
 */
export async function sendBatchToDatadog(events: WideEvent[], config: DatadogConfig): Promise<void> {
  if (events.length === 0) return
  const options = { label: 'Datadog', source: 'datadog', timeout: config.timeout, retries: config.retries, retryStatuses: DATADOG_RETRY_STATUSES }
  for (let start = 0; start < events.length; start += DATADOG_MAX_ENTRIES_PER_REQUEST) {
    const logs = events.slice(start, start + DATADOG_MAX_ENTRIES_PER_REQUEST).map(event => serializeDatadogLog(event, config))
    for (const chunk of chunkSerialized(logs, DATADOG_MAX_ENTRIES_PER_REQUEST, DATADOG_MAX_PAYLOAD_BYTES - 2)) {
      await sendEncodedDrainRequest(encodeDatadogRequest(chunk, config), options)
    }
  }
}
