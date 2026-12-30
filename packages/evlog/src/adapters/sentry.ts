import type { WideEvent } from '../types'
import type { ConfigField } from '../shared/config'
import { formatPublicEnvKeys, resolveAdapterConfig } from '../shared/config'
import { chunkSerialized } from '../shared/chunk'
import type { HttpDrainRequest } from '../shared/drain'
import { defineDrain, sendEncodedDrainRequest } from '../shared/drain'
import { flattenRecord } from '../shared/event'
import { parseStackFrames } from '../shared/pretty-error'
import { OTEL_SEVERITY_NUMBER } from '../shared/severity'
import { DrainDeliveryError, EVLOG_VERSION, parseRetryAfter } from '../shared/http'
import { warnDeprecated } from '../shared/deprecate'

export interface SentryConfig {
  dsn: string
  /** Environment override (defaults to event.environment) */
  environment?: string
  /** Release version override (defaults to event.version) */
  release?: string
  /** Additional tags to attach as attributes */
  tags?: Record<string, string>
  /** Request timeout in milliseconds. Default: 5000 */
  timeout?: number
  /** Number of retry attempts on transient failures. Default: 2 */
  retries?: number
  /**
   * Also send `error` and `fatal` wide events as Sentry error events, so they open
   * issues and trigger issue alerts. The issue carries the wide event's `trace_id`.
   * Events with a 4xx status are not sent as issues.
   * Default: false (`true` in v3)
   */
  issues?: boolean
  /**
   * Also send numeric wide-event fields as Sentry trace metrics (`distribution`),
   * next to the logs. `true` sends `durationMs`; a list names the fields to send,
   * as dotted paths (`'cart.items'`). A field whose last segment ends in `Ms` gets
   * the `millisecond` unit. Sentry bills metrics separately from logs.
   * Default: off (`true` in v3)
   */
  metrics?: boolean | string[]
  /**
   * Wide-event field, as a dotted path, that holds the route template the framework
   * matched (`/users/:id`). Issues use it in their transaction in place of `path`, so
   * errors without a stack group per route. Events without the field keep `path`.
   * Default: unset, issues use `path`
   */
  routeField?: string
}

export interface SentryAttributeValue {
  value: string | number | boolean
  type: 'string' | 'integer' | 'double' | 'boolean'
}

export interface SentryLog {
  timestamp: number
  trace_id: string
  /** The active span, when the wide event has one */
  span_id?: string
  level: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
  body: string
  severity_number: number
  attributes?: Record<string, SentryAttributeValue>
}

/** Sentry trace metric, sent for each numeric field listed in `metrics` */
export interface SentryMetric {
  timestamp: number
  trace_id: string
  span_id?: string
  name: string
  type: 'distribution'
  unit?: string
  value: number
  attributes: Record<string, SentryAttributeValue>
}

/** Sentry error event payload, sent for `error` and `fatal` wide events when `issues` is set */
export interface SentryErrorEvent {
  event_id: string
  timestamp: number
  platform: 'javascript'
  level: 'error' | 'fatal'
  logger: 'evlog'
  environment?: string
  release?: string
  transaction?: string
  exception: { values: Array<{ type: string, value: string, stacktrace?: { frames: SentryStackFrame[] }, mechanism: SentryMechanism }> }
  /** Set only when the error has no stack, so grouping ignores ids in the message. */
  fingerprint?: string[]
  /** `evlog` holds the wide event's fields that the rest of the error event does not carry. */
  contexts: { trace: { trace_id: string, span_id: string, parent_span_id?: string }, evlog: Record<string, unknown> }
  tags: Record<string, string>
  user?: { id: string }
}

/**
 * How the exception was captured. evlog cannot tell an error the app caught
 * from one that reached the framework error handler, so it sends the SDK's
 * `captureException` default.
 */
export interface SentryMechanism {
  type: 'generic'
  handled: true
}

// @upstream npm:@sentry/core packages/core/src/utils/eventbuilder.ts#eventFromUnknownInput
const SENTRY_MECHANISM: SentryMechanism = { type: 'generic', handled: true }

/** Sentry stack frame, ordered oldest call first */
export interface SentryStackFrame {
  filename: string
  abs_path: string
  function?: string
  lineno?: number
  colno?: number
  in_app: boolean
}

interface SentryDsnParts {
  publicKey: string
  secretKey?: string
  projectId: string
  origin: string
  basePath: string
}

const SENTRY_FIELDS: ConfigField<SentryConfig>[] = [
  { key: 'dsn', env: ['NUXT_SENTRY_DSN', 'SENTRY_DSN'] },
  { key: 'environment', env: ['NUXT_SENTRY_ENVIRONMENT', 'SENTRY_ENVIRONMENT'] },
  { key: 'release', env: ['NUXT_SENTRY_RELEASE', 'SENTRY_RELEASE'] },
  { key: 'tags' },
  { key: 'timeout' },
  { key: 'retries' },
  { key: 'issues' },
  { key: 'metrics' },
  { key: 'routeField' },
]

function parseSentryDsn(dsn: string): SentryDsnParts {
  const url = new URL(dsn)
  const publicKey = url.username
  if (!publicKey) {
    throw new Error('Invalid Sentry DSN: missing public key')
  }

  const secretKey = url.password || undefined

  const pathParts = url.pathname.split('/').filter(Boolean)
  const projectId = pathParts.pop()
  if (!projectId) {
    throw new Error('Invalid Sentry DSN: missing project ID')
  }

  const basePath = pathParts.length > 0 ? `/${pathParts.join('/')}` : ''

  return {
    publicKey,
    secretKey,
    projectId,
    origin: `${url.protocol}//${url.host}`,
    basePath,
  }
}

// @upstream npm:@sentry/core packages/core/src/api.ts#getEnvelopeEndpointWithUrlEncodedAuth
function getSentryEnvelopeUrl(dsn: string): { url: string, authHeader: string } {
  const { publicKey, secretKey, projectId, origin, basePath } = parseSentryDsn(dsn)
  const url = `${origin}${basePath}/api/${projectId}/envelope/`
  let authHeader = `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=evlog`
  if (secretKey) {
    authHeader += `, sentry_secret=${secretKey}`
  }
  return { url, authHeader }
}

function createTraceId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().replace(/-/g, '')
  }

  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** SDK identity Sentry expects on every log (`sentry.sdk.*` attributes) and on envelope headers. */
const SENTRY_SDK = { name: 'evlog', version: EVLOG_VERSION } as const

// Generated ids are cached per event so a retried batch resends the same ids and Sentry drops the duplicate issue.
const tracedEvents = new WeakMap<WideEvent, WideEvent>()
const issueIds = new WeakMap<WideEvent, { eventId: string, spanId: string }>()

function cached<T>(cache: WeakMap<WideEvent, T>, event: WideEvent, create: () => T): T {
  const existing = cache.get(event)
  if (existing !== undefined) return existing
  const value = create()
  cache.set(event, value)
  return value
}

/** Give an event without a `traceId` one, so its log and its issue share it. */
function withTraceId(event: WideEvent): WideEvent {
  return nonEmptyString(event.traceId) ? event : cached(tracedEvents, event, () => ({ ...event, traceId: createTraceId() }))
}

function getErrorRecord(event: WideEvent): Record<string, unknown> {
  return (typeof event.error === 'object' && event.error !== null ? event.error : {}) as Record<string, unknown>
}

/** Client errors (a thrown 404, 401 or validation 400) are expected traffic, not issues. */
function isClientError(event: WideEvent): boolean {
  const error = getErrorRecord(event)
  const status = Number(error.status ?? error.statusCode ?? event.status)
  return status >= 400 && status < 500
}

function toSentryFrames(stack: unknown): SentryStackFrame[] {
  if (typeof stack !== 'string') return []
  return parseStackFrames(stack)
    .filter(frame => frame.file)
    .map(frame => ({
      filename: frame.file!,
      abs_path: frame.file!,
      ...(frame.fn ? { function: frame.fn } : {}),
      ...(frame.line ? { lineno: frame.line } : {}),
      ...(frame.column ? { colno: frame.column } : {}),
      in_app: frame.isApp,
    }))
    .reverse()
}

function getUserId(event: WideEvent): string | undefined {
  const user = typeof event.user === 'object' && event.user !== null ? event.user as Record<string, unknown> : {}
  return nonEmptyString(event.userId) ?? nonEmptyString(user.id)
}

function eventMessage(event: WideEvent): string {
  return getFirstStringValue(event, ['message', 'action', 'path']) ?? 'evlog wide event'
}

function getFirstStringValue(event: WideEvent, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = event[key]
    if (typeof value === 'string' && value.length > 0) return value
  }
  return undefined
}

function toAttributeValue(value: unknown): SentryAttributeValue {
  if (typeof value === 'string') {
    return { value, type: 'string' }
  }
  if (typeof value === 'boolean') {
    return { value, type: 'boolean' }
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return { value, type: 'integer' }
    }
    return { value, type: 'double' }
  }
  return { value: JSON.stringify(value), type: 'string' }
}

export function toSentryLog(event: WideEvent, config: SentryConfig): SentryLog {
  const { timestamp, level, service, environment, version, ...rest } = event

  const body = eventMessage(event)

  const traceId = nonEmptyString(event.traceId) ?? createTraceId()

  const attributes: Record<string, SentryAttributeValue> = {}

  attributes['service'] = { value: service, type: 'string' }

  if (config.tags) {
    for (const [key, value] of Object.entries(config.tags)) {
      attributes[key] = { value, type: 'string' }
    }
  }

  for (const [key, value] of Object.entries(flattenRecord(rest))) {
    if (key === 'traceId' || key === 'spanId') continue
    if (value === undefined || value === null) continue
    attributes[key] = toAttributeValue(value)
  }

  const env = config.environment ?? environment
  if (env) {
    attributes['sentry.environment'] = { value: env, type: 'string' }
  }

  const rel = config.release ?? version
  if (typeof rel === 'string' && rel.length > 0) {
    attributes['sentry.release'] = { value: rel, type: 'string' }
  }

  const userId = getUserId(event)
  if (userId) {
    attributes['user.id'] = { value: userId, type: 'string' }
  }

  attributes['sentry.sdk.name'] = { value: SENTRY_SDK.name, type: 'string' }
  attributes['sentry.sdk.version'] = { value: SENTRY_SDK.version, type: 'string' }

  const spanId = nonEmptyString(event.spanId)

  return {
    timestamp: new Date(timestamp).getTime() / 1000,
    trace_id: traceId,
    ...(spanId ? { span_id: spanId } : {}),
    level: level as SentryLog['level'],
    body,
    severity_number: OTEL_SEVERITY_NUMBER[level] ?? 9,
    attributes,
  }
}

const DEFAULT_METRIC_FIELDS = ['durationMs']
/** Request shape fields copied onto each metric, so a metric can be grouped like its log. */
const METRIC_EVENT_ATTRIBUTES = ['method', 'path', 'status']

function metricFields(config: SentryConfig): string[] {
  if (config.metrics === true) return DEFAULT_METRIC_FIELDS
  return Array.isArray(config.metrics) ? config.metrics : []
}

/**
 * Convert the numeric fields listed in `config.metrics` to Sentry trace metrics.
 * Fields that are missing or not a finite number are skipped. Each metric carries
 * the event's trace, `service`, `level`, `method`, `path`, `status`, your `tags`
 * and the `sentry.*` attributes, not every wide-event field.
 */
export function toSentryMetrics(event: WideEvent, config: SentryConfig): SentryMetric[] {
  const fields = metricFields(config)
  if (fields.length === 0) return []
  const flat = flattenRecord(event)
  const log = toSentryLog(event, config)
  const attributes: Record<string, SentryAttributeValue> = { level: { value: log.level, type: 'string' } }
  for (const key of ['service', ...Object.keys(config.tags ?? {}), ...METRIC_EVENT_ATTRIBUTES, 'user.id', 'sentry.environment', 'sentry.release', 'sentry.sdk.name', 'sentry.sdk.version']) {
    const attribute = log.attributes?.[key]
    if (attribute) attributes[key] = attribute
  }
  const metrics: SentryMetric[] = []
  for (const name of fields) {
    const value = flat[name]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    metrics.push({
      timestamp: log.timestamp,
      trace_id: log.trace_id,
      ...(log.span_id ? { span_id: log.span_id } : {}),
      name,
      type: 'distribution',
      ...(/Ms$/.test(name.split('.').pop() ?? '') ? { unit: 'millisecond' } : {}),
      value,
      attributes,
    })
  }
  return metrics
}

/**
 * The event as the issue's `evlog` context, without the fields the issue
 * carries elsewhere. `error` goes through its own `toJSON` when it has one, as
 * in the log, and its `stack` is left out because the issue's frames show it.
 * `type` becomes `eventType` because Sentry reserves `type` in every context,
 * or the first free key of `evlogType`, `_evlogType`, ... when the event
 * already has an `eventType` field.
 */
function issueContext(event: WideEvent): Record<string, unknown> {
  const { timestamp, level, service, environment, version, traceId, spanId, parentSpanId, type, error, ...fields } = event
  return {
    ...fields,
    ...(type === undefined ? {} : { [typeKey(fields)]: type }),
    ...(error === undefined ? {} : { error: withoutStack(error) }),
  }
}

function typeKey(fields: Record<string, unknown>): string {
  if (!('eventType' in fields)) return 'eventType'
  let key = 'evlogType'
  while (key in fields) key = `_${key}`
  return key
}

function withoutStack(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return error
  const { toJSON } = error as { toJSON?: unknown }
  const serialized: unknown = typeof toJSON === 'function' ? toJSON.call(error) : error
  if (typeof serialized !== 'object' || serialized === null || Array.isArray(serialized)) return serialized
  const { stack: _stack, ...rest } = serialized as Record<string, unknown>
  return rest
}

/**
 * Convert an `error` or `fatal` wide event to a Sentry error event. The trace
 * context comes from the event's `traceId`, `spanId` and `parentSpanId`, so the
 * issue links to the trace and its logs. The event's other fields, its `error`
 * included, ride in the `evlog` context, so the issue shows them without
 * opening the log.
 */
export function toSentryErrorEvent(event: WideEvent, config: SentryConfig): SentryErrorEvent {
  const error = getErrorRecord(event)
  const method = nonEmptyString(event.method)
  const route = config.routeField ? nonEmptyString(flattenRecord(event)[config.routeField]) : undefined
  const path = route ?? nonEmptyString(event.path)
  const transaction = method && path ? `${method} ${path}` : nonEmptyString(event.action) ?? path
  const parentSpanId = nonEmptyString(event.parentSpanId)
  const environment = config.environment ?? event.environment
  const release = config.release ?? nonEmptyString(event.version)
  const type = nonEmptyString(error.name) ?? 'Error'
  const frames = toSentryFrames(error.stack)
  const userId = getUserId(event)
  const ids = cached(issueIds, event, () => ({ eventId: createTraceId(), spanId: createTraceId().slice(0, 16) }))

  return {
    event_id: ids.eventId,
    timestamp: new Date(event.timestamp).getTime() / 1000,
    platform: 'javascript',
    level: event.level === 'fatal' ? 'fatal' : 'error',
    logger: 'evlog',
    ...(environment ? { environment } : {}),
    ...(release ? { release } : {}),
    ...(transaction ? { transaction } : {}),
    exception: {
      values: [
        {
          type,
          value: nonEmptyString(error.message) ?? eventMessage(event),
          ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
          mechanism: { ...SENTRY_MECHANISM },
        }
      ],
    },
    ...(frames.length > 0 ? {} : { fingerprint: transaction ? [type, transaction] : [type] }),
    contexts: {
      trace: {
        trace_id: nonEmptyString(event.traceId) ?? createTraceId(),
        span_id: nonEmptyString(event.spanId) ?? ids.spanId,
        ...(parentSpanId ? { parent_span_id: parentSpanId } : {}),
      },
      evlog: issueContext(event),
    },
    tags: { service: event.service, ...config.tags },
    ...(userId ? { user: { id: userId } } : {}),
  }
}

// @upstream npm:@sentry/core packages/core/src/logs/envelope.ts#createLogEnvelope
// @upstream npm:@sentry/core packages/core/src/logs/envelope.ts#createLogContainerEnvelopeItem
const SENTRY_LOG_ITEM_PREFIX = '{"version":2,"items":['
const SENTRY_LOG_ITEM_SUFFIX = ']}'

/**
 * Build the Sentry Envelope body for a list of serialized logs.
 *
 * Envelope format (line-delimited):
 * - Line 1: Envelope headers (dsn, sdk, sent_at)
 * - Line 2: Item header (type: log, item_count, content_type)
 * - Line 3: Item payload ({"version": 2, "items": [...]})
 */
function buildEnvelopeBody(logs: string[], dsn: string): string {
  const envelopeHeader = JSON.stringify({
    dsn,
    sdk: SENTRY_SDK,
    sent_at: new Date().toISOString(),
  })

  const itemHeader = JSON.stringify({
    type: 'log',
    item_count: logs.length,
    content_type: 'application/vnd.sentry.items.log+json',
  })

  const itemPayload = `${SENTRY_LOG_ITEM_PREFIX}${logs.join(',')}${SENTRY_LOG_ITEM_SUFFIX}`

  return `${envelopeHeader}\n${itemHeader}\n${itemPayload}\n`
}

// @upstream npm:@sentry/core packages/core/src/metrics/envelope.ts#createMetricContainerEnvelopeItem
const SENTRY_METRIC_ITEM_PREFIX = '{"version":2,"items":['

/** Same layout as the log envelope, with one `trace_metric` item. */
function buildMetricEnvelopeBody(metrics: string[], dsn: string): string {
  const envelopeHeader = JSON.stringify({ dsn, sdk: SENTRY_SDK, sent_at: new Date().toISOString() })
  const itemHeader = JSON.stringify({
    type: 'trace_metric',
    item_count: metrics.length,
    content_type: 'application/vnd.sentry.items.trace-metric+json',
  })
  return `${envelopeHeader}\n${itemHeader}\n${SENTRY_METRIC_ITEM_PREFIX}${metrics.join(',')}${SENTRY_LOG_ITEM_SUFFIX}\n`
}

/**
 * Create a drain function for sending logs to Sentry.
 *
 * Sends wide events as Sentry Structured Logs, visible in Explore > Logs
 * in the Sentry dashboard.
 *
 * Configuration priority (highest to lowest):
 * 1. Overrides passed to createSentryDrain()
 * 2. runtimeConfig.evlog.sentry
 * 3. runtimeConfig.sentry
 * 4. Environment variables: SENTRY_*
 *
 * @example
 * ```ts
 * // Zero config - just set SENTRY_DSN env var
 * nitroApp.hooks.hook('evlog:drain', createSentryDrain())
 *
 * // With overrides
 * nitroApp.hooks.hook('evlog:drain', createSentryDrain({
 *   dsn: 'https://public@o0.ingest.sentry.io/123',
 * }))
 * ```
 */
export function createSentryDrain(overrides?: Partial<SentryConfig>) {
  return defineDrain<SentryConfig>({
    name: 'sentry',
    resolve: async () => {
      const config = await resolveAdapterConfig<SentryConfig>('sentry', SENTRY_FIELDS, overrides)
      if (!config.dsn) {
        console.error(`[evlog/sentry] Missing DSN. Set ${formatPublicEnvKeys(['NUXT_SENTRY_DSN', 'SENTRY_DSN'])} env var or pass to createSentryDrain()`)
        return null
      }
      warnUnsetV3Defaults(config)
      return config as SentryConfig
    },
    send: sendBatchToSentry,
    // Raw callers (the pipeline) own retries: single attempt unless the config sets retries explicitly.
    rawSend: (events, config) => sendBatchToSentry(events, { ...config, retries: config.retries ?? 0 }),
  })
}

const V3_DEFAULT_CHANGES = {
  issues: { current: 'false', v3: 'true' },
  metrics: { current: 'false', v3: 'true (durationMs)' },
} as const

function warnUnsetV3Defaults(config: Partial<SentryConfig>): void {
  const unset = (['issues', 'metrics'] as const).filter(key => config[key] === undefined)
  if (unset.length === 0) return
  const changes = unset.map(key => `${key} to ${V3_DEFAULT_CHANGES[key].v3}`).join(' and ')
  const keep = unset.map(key => `${key}: ${V3_DEFAULT_CHANGES[key].current}`).join(', ')
  warnDeprecated(
    `sentry:v3-defaults:${unset.join(',')}`,
    `[evlog/sentry] v3 changes the default of ${changes}. Set ${keep} to keep this output.`,
    'sentry-issues-and-metrics-on-by-default',
  )
}

function getSentryEnvelopeRequest(config: SentryConfig, body: string): HttpDrainRequest {
  const { url, authHeader } = getSentryEnvelopeUrl(config.dsn)
  return {
    url,
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': authHeader,
    },
    body,
  }
}

function encodeSentryRequest(logs: string[], config: SentryConfig): HttpDrainRequest {
  return getSentryEnvelopeRequest(config, buildEnvelopeBody(logs, config.dsn))
}

/**
 * Sentry caps a log envelope at 100 logs, and Relay rejects a log item whose
 * payload exceeds 1 MiB: larger batches are split into several envelopes.
 * @upstream npm:@sentry/core packages/core/src/logs/internal.ts#MAX_LOG_BUFFER_SIZE
 */
const SENTRY_MAX_LOGS_PER_ENVELOPE = 100
const SENTRY_MAX_LOG_ITEM_BYTES = 1024 * 1024
/** @upstream npm:@sentry/core packages/core/src/metrics/internal.ts#MAX_METRIC_BUFFER_SIZE */
const SENTRY_MAX_METRICS_PER_ENVELOPE = 1000

/**
 * Rate limits Sentry announced, per DSN: epoch ms until which each data category
 * (`log_item`, `error`, or `all`) is limited. Mirrors `updateRateLimits` in
 * `@sentry/core` (`packages/core/src/utils/ratelimit.ts`): an envelope for a
 * limited category is not sent, because Sentry would drop it.
 * @see https://develop.sentry.dev/sdk/expected-features/rate-limiting/
 * @upstream npm:@sentry/core packages/core/src/utils/ratelimit.ts#updateRateLimits
 * @upstream https://develop.sentry.dev/sdk/expected-features/rate-limiting/ "may appear in any response, regardless of status code"
 */
const rateLimits = new Map<string, Record<string, number>>()
const warnedIssueLimitUntil = new Map<string, number>()
const warnedMetricLimitUntil = new Map<string, number>()
const DEFAULT_RATE_LIMIT_MS = 60_000
type SentryCategory = 'log_item' | 'error' | 'trace_metric'
const CATEGORY_LABEL: Record<SentryCategory, string> = { log_item: 'logs', error: 'error events', trace_metric: 'metrics' }

function updateRateLimits(dsn: string, headers: Headers, status: number | undefined): void {
  const now = Date.now()
  const limits = rateLimits.get(dsn) ?? {}
  const extend = (category: string, delayMs: number): void => {
    limits[category] = Math.max(limits[category] ?? 0, now + delayMs)
  }
  const header = headers.get('x-sentry-rate-limits')
  const retryAfterMs = parseRetryAfter(headers.get('retry-after'), now)
  if (header) {
    // <retry_after>:<category>;<category>:<scope>:<reason_code>, ... An empty category list limits every category.
    for (const limit of header.trim().split(',')) {
      const [seconds = '', categories = ''] = limit.split(':')
      // Sentry documents the delay as seconds and allows fractions, such as `0.5`.
      const parsed = Number.parseFloat(seconds)
      const delayMs = Number.isFinite(parsed) ? parsed * 1000 : DEFAULT_RATE_LIMIT_MS
      if (categories) {
        for (const category of categories.split(';')) extend(category, delayMs)
      } else {
        extend('all', delayMs)
      }
    }
  } else if (retryAfterMs !== undefined) {
    extend('all', retryAfterMs)
  } else if (status === 429) {
    extend('all', DEFAULT_RATE_LIMIT_MS)
  } else {
    return
  }
  rateLimits.set(dsn, limits)
}

/** Milliseconds until Sentry accepts `category` again for this DSN, 0 when it is not limited. */
function rateLimitRemaining(dsn: string, category: SentryCategory): number {
  const limits = rateLimits.get(dsn)
  if (!limits) return 0
  return Math.max(0, (limits[category] ?? 0) - Date.now(), (limits.all ?? 0) - Date.now())
}

async function sendEnvelope(request: HttpDrainRequest, config: SentryConfig, category: SentryCategory): Promise<void> {
  await sendEncodedDrainRequest(request, {
    label: 'Sentry',
    source: 'sentry',
    timeout: config.timeout,
    retries: config.retries,
    onResponse: response => updateRateLimits(config.dsn, response.headers, response.status),
    // Read the limit before httpPost decides to retry, so it never retries into it. A rejection stays a rejection.
    onErrorResponse: (error) => {
      if (error.headers) updateRateLimits(config.dsn, error.headers, error.status)
      const remaining = rateLimitRemaining(config.dsn, category)
      if (remaining === 0 || !error.retryable) return error
      return new DrainDeliveryError(error.message, { status: error.status, retryable: true, retryAfterMs: remaining, headers: error.headers, cause: error })
    },
    // A concurrent request may have announced a limit while this one waited to retry.
    beforeRetry: () => {
      const remaining = rateLimitRemaining(config.dsn, category)
      if (remaining === 0) return undefined
      return new DrainDeliveryError(`Sentry rate-limits ${CATEGORY_LABEL[category]} for another ${Math.ceil(remaining / 1000)}s`, { retryable: true, retryAfterMs: remaining })
    },
  })
}

function warnIssuesRateLimited(dsn: string, skipped: number): void {
  const until = Date.now() + rateLimitRemaining(dsn, 'error')
  if ((warnedIssueLimitUntil.get(dsn) ?? 0) >= until) return
  warnedIssueLimitUntil.set(dsn, until)
  const seconds = Math.ceil((until - Date.now()) / 1000)
  console.warn(`[evlog/sentry] Sentry rate-limits error events for ${seconds}s: skipped ${skipped} issue(s) without sending them, and skips new ones until then. Their wide events were still sent as logs.`)
}

/**
 * Send the metrics of a batch, best-effort like issues: a failure is logged and
 * never fails the batch, so a retry does not resend logs that went through.
 */
async function sendMetrics(events: WideEvent[], config: SentryConfig): Promise<void> {
  const metrics = events.flatMap(event => toSentryMetrics(event, config)).map(metric => JSON.stringify(metric))
  if (metrics.length === 0) return
  const maxMetricBytes = SENTRY_MAX_LOG_ITEM_BYTES - SENTRY_METRIC_ITEM_PREFIX.length - SENTRY_LOG_ITEM_SUFFIX.length
  for (const chunk of chunkSerialized(metrics, SENTRY_MAX_METRICS_PER_ENVELOPE, maxMetricBytes)) {
    const remaining = rateLimitRemaining(config.dsn, 'trace_metric')
    if (remaining > 0) {
      const until = Date.now() + remaining
      if ((warnedMetricLimitUntil.get(config.dsn) ?? 0) < until) {
        warnedMetricLimitUntil.set(config.dsn, until)
        console.warn(`[evlog/sentry] Sentry rate-limits metrics for ${Math.ceil(remaining / 1000)}s: skipped metrics without sending them. Their wide events were still sent as logs.`)
      }
      return
    }
    try {
      await sendEnvelope(getSentryEnvelopeRequest(config, buildMetricEnvelopeBody(chunk, config.dsn)), config, 'trace_metric')
    } catch (error) {
      console.error('[evlog/sentry] Failed to send metrics:', error)
      return
    }
  }
}

/** An envelope holds at most one error event, so each issue gets its own request. */
function encodeSentryErrorEventRequest(event: SentryErrorEvent, config: SentryConfig): HttpDrainRequest {
  const envelopeHeader = JSON.stringify({ event_id: event.event_id, dsn: config.dsn, sdk: SENTRY_SDK, sent_at: new Date().toISOString() })
  const itemHeader = JSON.stringify({ type: 'event', content_type: 'application/json' })
  return getSentryEnvelopeRequest(config, `${envelopeHeader}\n${itemHeader}\n${JSON.stringify(event)}\n`)
}

/**
 * Send a single event to Sentry as a structured log.
 *
 * @example
 * ```ts
 * await sendToSentry(event, {
 *   dsn: process.env.SENTRY_DSN!,
 * })
 * ```
 */
export async function sendToSentry(event: WideEvent, config: SentryConfig): Promise<void> {
  await sendBatchToSentry([event], config)
}

/**
 * Send a batch of events to Sentry as structured logs via the Envelope endpoint.
 * With `issues`, `error` and `fatal` events without a 4xx status are also sent
 * as error events, one request at a time after the logs. With `metrics`, the
 * listed numeric fields are sent as trace metrics between the two, best-effort.
 * Only a failed log request rejects: issues are best-effort. An issue that
 * cannot be serialized, or that Sentry rejects (such as a `400`), is skipped; a
 * transient failure stops the remaining issues of the batch.
 *
 * Honours `X-Sentry-Rate-Limits` and `Retry-After` per data category, like the
 * official SDKs. While logs are limited, it rejects with a `DrainDeliveryError`
 * carrying `retryAfterMs`, without sending, so `createDrainPipeline` holds the
 * batch until then. While error events are limited, issues are skipped without
 * a request and the logs still go out.
 *
 * @example
 * ```ts
 * await sendBatchToSentry(events, {
 *   dsn: process.env.SENTRY_DSN!,
 * })
 * ```
 */
export async function sendBatchToSentry(events: WideEvent[], config: SentryConfig): Promise<void> {
  if (events.length === 0) return
  const logLimitMs = rateLimitRemaining(config.dsn, 'log_item')
  if (logLimitMs > 0) {
    throw new DrainDeliveryError(`Sentry rate-limits logs for another ${Math.ceil(logLimitMs / 1000)}s`, { retryable: true, retryAfterMs: logLimitMs })
  }
  const traced = events.map(withTraceId)
  const maxLogBytes = SENTRY_MAX_LOG_ITEM_BYTES - SENTRY_LOG_ITEM_PREFIX.length - SENTRY_LOG_ITEM_SUFFIX.length
  for (let start = 0; start < traced.length; start += SENTRY_MAX_LOGS_PER_ENVELOPE) {
    const logs = traced.slice(start, start + SENTRY_MAX_LOGS_PER_ENVELOPE).map(event => JSON.stringify(toSentryLog(event, config)))
    for (const chunk of chunkSerialized(logs, SENTRY_MAX_LOGS_PER_ENVELOPE, maxLogBytes)) {
      await sendEnvelope(encodeSentryRequest(chunk, config), config, 'log_item')
    }
  }
  await sendMetrics(traced, config)
  if (!config.issues) return

  const issues = traced.filter(event => (event.level === 'error' || event.level === 'fatal') && !isClientError(event))
  for (const [index, event] of issues.entries()) {
    if (rateLimitRemaining(config.dsn, 'error') > 0) {
      warnIssuesRateLimited(config.dsn, issues.length - index)
      return
    }
    let request: HttpDrainRequest
    try {
      request = encodeSentryErrorEventRequest(toSentryErrorEvent(event, config), config)
    } catch (error) {
      console.error('[evlog/sentry] Could not serialize an issue, skipped it:', error)
      continue
    }
    try {
      await sendEnvelope(request, config, 'error')
    } catch (error) {
      if (rateLimitRemaining(config.dsn, 'error') > 0) continue
      if (error instanceof DrainDeliveryError && !error.retryable) {
        console.error('[evlog/sentry] Sentry rejected an issue:', error)
        continue
      }
      console.error(`[evlog/sentry] Failed to send issue, skipped ${issues.length - index - 1} more in this batch:`, error)
      return
    }
  }
}
