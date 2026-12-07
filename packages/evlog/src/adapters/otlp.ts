import type { WideEvent } from '../types'
import type { ConfigField } from '../shared/config'
import { formatPublicEnvKeys, resolveAdapterConfig } from '../shared/config'
import type { HttpDrainRequest } from '../shared/drain'
import { defineHttpDrain, sendEncodedDrainRequest } from '../shared/drain'
import { warnDeprecated } from '../shared/deprecate'
import type { OtlpAttributeValue } from '../shared/event'
import { formatEventSummary, isPlainObject, toOtlpAttributeValue } from '../shared/event'
import { DrainDeliveryError, EVLOG_VERSION } from '../shared/http'
import { OTEL_SEVERITY_NUMBER, OTEL_SEVERITY_TEXT } from '../shared/severity'
import type { OTLPPartialSuccess } from './otlp-response'

/**
 * Shape of the emitted log record.
 *
 * - `'json'` — body carries the serialized event; each top-level field becomes
 *   one attribute, nested objects as an OTLP key-value list.
 * - `'compact'` — body is a one-line summary; nested fields flatten to dotted
 *   attributes (`user.id`), which is what backends facet and filter on.
 *
 * `'compact'` becomes the default in the next major.
 */
export type OTLPRecordShape = 'json' | 'compact'

export type OTLPProtocol = 'http/json' | 'http/protobuf'

export interface OTLPConfig {
  /** OTLP HTTP endpoint (e.g., http://localhost:4318) */
  endpoint: string
  /**
   * Log record shape. Default: `'json'`, and `'compact'` in v3.
   * @see {@link OTLPRecordShape}
   */
  recordShape?: OTLPRecordShape
  /** Override service name (defaults to event.service) */
  serviceName?: string
  resourceAttributes?: Record<string, string | number | boolean>
  /**
   * Also emit OpenTelemetry semantic convention attributes (`http.request.method`,
   * `url.path`, `http.response.status_code`, `exception.*`, `gen_ai.*`) and the
   * `deployment.environment.name` resource attribute, next to the evlog field names.
   * Default: `false`. Becomes the default in the next major.
   */
  semanticConventions?: boolean
  /** Custom headers (e.g., for authentication) */
  headers?: Record<string, string>
  /**
   * Request body compression. Default: `'none'`. Falls back to
   * `OTEL_EXPORTER_OTLP_LOGS_COMPRESSION`, then `OTEL_EXPORTER_OTLP_COMPRESSION`.
   */
  compression?: 'gzip' | 'none'
  /**
   * Request body encoding. Default: `'http/json'`. Falls back to
   * `OTEL_EXPORTER_OTLP_LOGS_PROTOCOL`, then `OTEL_EXPORTER_OTLP_PROTOCOL`.
   * The protobuf encoder (`evlog/otlp/protobuf`) is loaded only when selected.
   */
  protocol?: OTLPProtocol
  /** Request timeout in milliseconds. Default: 5000 */
  timeout?: number
  /** Number of retry attempts on transient failures. Default: 2 */
  retries?: number
}

export interface OTLPLogRecord {
  timeUnixNano: string
  severityNumber: number
  severityText: string
  body: { stringValue: string }
  attributes: Array<{
    key: string
    value: OtlpAttributeValue
  }>
  traceId?: string
  spanId?: string
}

interface OTLPResource {
  attributes: Array<{
    key: string
    value: OtlpAttributeValue
  }>
}

interface OTLPScope {
  name: string
  version?: string
}

/** OTLP `ExportLogsServiceRequest`, in its OTLP/JSON form. */
export interface OTLPExportLogsRequest {
  resourceLogs: Array<{
    resource: OTLPResource
    scopeLogs: Array<{
      scope: OTLPScope
      logRecords: OTLPLogRecord[]
    }>
  }>
}

const ENDPOINT_ENV = ['NUXT_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'OTLP_ENDPOINT']

const OTLP_FIELDS: ConfigField<OTLPConfig>[] = [
  { key: 'endpoint', env: ['NUXT_OTLP_ENDPOINT'] },
  { key: 'recordShape' },
  { key: 'serviceName', env: ['NUXT_OTLP_SERVICE_NAME', 'OTEL_SERVICE_NAME'] },
  { key: 'headers' },
  { key: 'resourceAttributes' },
  { key: 'semanticConventions' },
  { key: 'compression', env: ['OTEL_EXPORTER_OTLP_LOGS_COMPRESSION', 'OTEL_EXPORTER_OTLP_COMPRESSION'] },
  { key: 'protocol', env: ['OTEL_EXPORTER_OTLP_LOGS_PROTOCOL', 'OTEL_EXPORTER_OTLP_PROTOCOL'] },
  { key: 'timeout' },
  { key: 'retries' },
]

/** Config after {@link createOTLPDrain} has read the `OTEL_*` environment. */
interface ResolvedOTLPConfig extends OTLPConfig {
  /** Complete logs URL from `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`, posted to without appending `/v1/logs`. */
  logsUrl?: string
  /** Parsed `OTEL_RESOURCE_ATTRIBUTES`. Attributes evlog derives and `resourceAttributes` take precedence. */
  envResourceAttributes?: Record<string, string>
  /** Loaded when `protocol` is `'http/protobuf'`. */
  encodeProtobuf?: (request: OTLPExportLogsRequest) => Uint8Array<ArrayBuffer>
}

async function withProtobufEncoder(config: ResolvedOTLPConfig): Promise<ResolvedOTLPConfig> {
  if (config.protocol !== 'http/protobuf') return config
  const { encodeOTLPLogsRequest } = await import('./otlp-protobuf')
  return { ...config, encodeProtobuf: encodeOTLPLogsRequest }
}

const TRACE_ID_PATTERN = /^[\da-f]{32}$/i
const SPAN_ID_PATTERN = /^[\da-f]{16}$/i

/** A W3C trace context id in OTLP's lowercase hex form, or `undefined` when malformed or all zeros. */
function toTraceContextId(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value !== 'string' || !pattern.test(value) || /^0+$/.test(value)) return undefined
  return value.toLowerCase()
}

const toAttributeValue = toOtlpAttributeValue

/**
 * Flatten nested plain objects into dotted attribute keys — `ai.costUsd`,
 * `error.message`. Arrays and non-plain objects are serialized as a single
 * value; indexing an array into `tools.0.name` would turn a list into
 * unbounded distinct attribute keys.
 */
function collectAttributes(
  value: Record<string, unknown>,
  prefix: string,
  out: OTLPLogRecord['attributes'],
): void {
  for (const [key, child] of Object.entries(value)) {
    if (child === undefined || child === null) continue
    const path = prefix ? `${prefix}.${key}` : key
    // An empty object flattens to no attribute at all, which would drop the
    // field, so it is serialized like any other leaf.
    if (isPlainObject(child) && Object.keys(child).length > 0) {
      collectAttributes(child, path, out)
      continue
    }
    out.push({ key: path, value: toAttributeValue(child) })
  }
}

function toNestedAttributeValue(value: unknown): OtlpAttributeValue {
  if (!isPlainObject(value) || Object.keys(value).length === 0) return toAttributeValue(value)
  const values: Array<{ key: string, value: OtlpAttributeValue }> = []
  for (const [key, child] of Object.entries(value)) {
    if (child === undefined || child === null) continue
    values.push({ key, value: toNestedAttributeValue(child) })
  }
  return { kvlistValue: { values } }
}

/** `url-path` is a string with the query and fragment removed, which OTel keeps in `url.query` and `url.fragment`. */
type SemanticConventionValue = 'string' | 'url-path' | 'integer' | 'string[]'

/** OTel semantic convention attribute, the evlog field path it reads, and the value type it requires. */
const SEMANTIC_CONVENTIONS: ReadonlyArray<readonly [string, readonly string[], SemanticConventionValue]> = [
  ['http.request.method', ['method'], 'string'],
  ['url.path', ['path'], 'url-path'],
  ['http.response.status_code', ['status'], 'integer'],
  ['user_agent.original', ['userAgent', 'raw'], 'string'],
  ['exception.type', ['error', 'name'], 'string'],
  ['exception.message', ['error', 'message'], 'string'],
  ['exception.stacktrace', ['error', 'stack'], 'string'],
  ['gen_ai.request.model', ['ai', 'model'], 'string'],
  ['gen_ai.provider.name', ['ai', 'provider'], 'string'],
  ['gen_ai.response.id', ['ai', 'responseId'], 'string'],
  ['gen_ai.usage.input_tokens', ['ai', 'inputTokens'], 'integer'],
  ['gen_ai.usage.output_tokens', ['ai', 'outputTokens'], 'integer'],
  ['gen_ai.usage.cache_read.input_tokens', ['ai', 'cacheReadTokens'], 'integer'],
  ['gen_ai.usage.cache_creation.input_tokens', ['ai', 'cacheWriteTokens'], 'integer'],
  ['gen_ai.response.finish_reasons', ['ai', 'finishReason'], 'string[]'],
  ['gen_ai.operation.name', ['gen_ai', 'operation', 'name'], 'string'],
  ['gen_ai.tool.name', ['gen_ai', 'tool', 'name'], 'string'],
  ['gen_ai.prompt.name', ['gen_ai', 'prompt', 'name'], 'string'],
  ['mcp.method.name', ['mcp', 'method', 'name'], 'string'],
  ['mcp.session.id', ['mcp', 'session', 'id'], 'string'],
  ['mcp.protocol.version', ['mcp', 'protocol', 'version'], 'string'],
  ['mcp.resource.uri', ['mcp', 'resource', 'uri'], 'string'],
  ['jsonrpc.request.id', ['jsonrpc', 'request', 'id'], 'string'],
  ['rpc.status_code', ['rpc', 'status_code'], 'string'],
  ['error.type', ['error', 'type'], 'string'],
]

function readPath(event: Record<string, unknown>, path: readonly string[]): unknown {
  let current: unknown = event
  for (const segment of path) {
    if (!isPlainObject(current)) return undefined
    current = current[segment]
  }
  return current
}

function pushSemanticConventionAttributes(event: Record<string, unknown>, attributes: OTLPLogRecord['attributes']): void {
  const present = new Set(attributes.map(attribute => attribute.key))
  for (const [key, path, type] of SEMANTIC_CONVENTIONS) {
    if (present.has(key)) continue
    const value = readPath(event, path)
    if (type === 'integer' ? !Number.isInteger(value) : typeof value !== 'string') continue
    const normalized = type === 'url-path' && typeof value === 'string' ? value.split(/[?#]/, 1)[0] : value
    attributes.push({ key, value: toAttributeValue(type === 'string[]' ? [normalized] : normalized) })
  }
}

export interface OTLPLogRecordOptions {
  /** @see {@link OTLPConfig.semanticConventions} */
  semanticConventions?: boolean
}

/**
 * @param shape See {@link OTLPRecordShape}. Defaults to `'json'`.
 * @upstream npm:@opentelemetry/exporter-logs-otlp-http experimental/packages/otlp-transformer/src/logs/internal.ts#toLogRecord
 */
export function toOTLPLogRecord(event: WideEvent, shape: OTLPRecordShape = 'json', options: OTLPLogRecordOptions = {}): OTLPLogRecord {
  const timestamp = new Date(event.timestamp).getTime() * 1_000_000 // Convert to nanoseconds

  const { level, ...rest } = event
  // A malformed id would be rejected in the record's trace fields, so it stays an ordinary attribute.
  const traceId = toTraceContextId(rest.traceId, TRACE_ID_PATTERN)
  const spanId = toTraceContextId(rest.spanId, SPAN_ID_PATTERN)
  if (traceId) delete (rest as Record<string, unknown>).traceId
  if (spanId) delete (rest as Record<string, unknown>).spanId
  // Remove base fields from rest (they're handled as resource attributes)
  delete (rest as Record<string, unknown>).timestamp
  delete (rest as Record<string, unknown>).service
  delete (rest as Record<string, unknown>).environment
  delete (rest as Record<string, unknown>).version
  delete (rest as Record<string, unknown>).commitHash
  delete (rest as Record<string, unknown>).region

  const attributes: OTLPLogRecord['attributes'] = []
  if (shape === 'compact') {
    collectAttributes(rest, '', attributes)
  } else {
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined && value !== null) {
        attributes.push({ key, value: toNestedAttributeValue(value) })
      }
    }
  }
  if (options.semanticConventions) pushSemanticConventionAttributes(event, attributes)

  const record: OTLPLogRecord = {
    timeUnixNano: String(timestamp),
    severityNumber: OTEL_SEVERITY_NUMBER[level] ?? 9,
    severityText: OTEL_SEVERITY_TEXT[level] ?? 'INFO',
    body: {
      stringValue: shape === 'compact'
        ? formatEventSummary(event) || event.service
        : JSON.stringify(event),
    },
    attributes,
  }

  if (traceId) record.traceId = traceId
  if (spanId) record.spanId = spanId

  return record
}

/**
 * Build OTLP resource attributes. Later sources replace earlier ones by key:
 * `OTEL_RESOURCE_ATTRIBUTES`, then the fields evlog derives from the event,
 * then `config.resourceAttributes`.
 */
function buildResourceAttributes(
  event: WideEvent,
  config: ResolvedOTLPConfig,
): OTLPResource['attributes'] {
  const attributes = new Map<string, string | number | boolean>(Object.entries(config.envResourceAttributes ?? {}))

  attributes.set('service.name', config.serviceName ?? event.service)
  if (event.environment) {
    attributes.set('deployment.environment', event.environment)
    if (config.semanticConventions) attributes.set('deployment.environment.name', event.environment)
  }
  if (event.version) attributes.set('service.version', event.version)
  if (event.region) attributes.set('cloud.region', event.region)
  if (event.commitHash) attributes.set('vcs.commit.id', event.commitHash)

  for (const [key, value] of Object.entries(config.resourceAttributes ?? {})) {
    attributes.set(key, value)
  }

  return Array.from(attributes, ([key, value]) => ({ key, value: toAttributeValue(value) }))
}

/**
 * Parse the `key=value,key=value` list format of `OTEL_EXPORTER_OTLP_HEADERS`
 * and `OTEL_RESOURCE_ATTRIBUTES`. Values are percent-decoded after splitting,
 * so an encoded `%2C` stays inside its value.
 */
function parseOtelKeyValueList(list: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!list) return out
  for (const pair of list.split(',')) {
    const eqIndex = pair.indexOf('=')
    if (eqIndex <= 0) continue
    const key = pair.slice(0, eqIndex).trim()
    const value = decodePercentEncoded(pair.slice(eqIndex + 1).trim())
    if (key && value) out[key] = value
  }
  return out
}

/** A `%` outside a valid escape is kept as written, as OTel SDKs do, so one value cannot disable the drain. */
function decodePercentEncoded(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Headers from the environment. `OTEL_EXPORTER_OTLP_LOGS_HEADERS` replaces the generic headers by key. */
// @upstream npm:@opentelemetry/exporter-logs-otlp-http experimental/packages/otlp-exporter-base/src/platform/node/configuration/otlp-node-http-env-configuration.ts#getNodeHttpConfigurationFromEnvironment
function getHeadersFromEnv(): Record<string, string> | undefined {
  const headers = {
    ...parseOtelKeyValueList(process.env.OTEL_EXPORTER_OTLP_HEADERS || process.env.OTLP_HEADERS || process.env.NUXT_OTLP_HEADERS),
    ...parseOtelKeyValueList(process.env.OTEL_EXPORTER_OTLP_LOGS_HEADERS),
  }
  if (Object.keys(headers).length > 0) return headers

  const auth = process.env.NUXT_OTLP_AUTH
  if (auth) {
    return { Authorization: auth }
  }

  return undefined
}

/**
 * Create a drain function for sending logs to an OTLP endpoint.
 *
 * Configuration priority (highest to lowest):
 * 1. Overrides passed to createOTLPDrain()
 * 2. runtimeConfig.evlog.otlp
 * 3. runtimeConfig.otlp
 * 4. Environment variables: OTEL_EXPORTER_OTLP_LOGS_ENDPOINT (used as the full
 *    logs URL), OTEL_EXPORTER_OTLP_ENDPOINT (or OTLP_ENDPOINT), OTEL_SERVICE_NAME,
 *    OTEL_EXPORTER_OTLP_[LOGS_]HEADERS, OTEL_EXPORTER_OTLP_[LOGS_]COMPRESSION,
 *    OTEL_EXPORTER_OTLP_[LOGS_]PROTOCOL, OTEL_RESOURCE_ATTRIBUTES
 *
 * @example
 * ```ts
 * // Zero config - reads from runtimeConfig or env vars
 * nitroApp.hooks.hook('evlog:drain', createOTLPDrain())
 *
 * // With overrides
 * nitroApp.hooks.hook('evlog:drain', createOTLPDrain({
 *   endpoint: 'http://localhost:4318',
 * }))
 * ```
 */
export function createOTLPDrain(overrides?: Partial<OTLPConfig>) {
  return defineHttpDrain<ResolvedOTLPConfig>({
    name: 'otlp',
    resolve: async () => {
      const config: Partial<ResolvedOTLPConfig> = await resolveAdapterConfig<OTLPConfig>('otlp', OTLP_FIELDS, overrides)

      if (!config.headers) {
        config.headers = getHeadersFromEnv()
      }

      if (!config.endpoint) {
        config.logsUrl = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT || undefined
        config.endpoint = config.logsUrl || process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.OTLP_ENDPOINT
      }
      if (!config.endpoint) {
        console.error(`[evlog/otlp] Missing endpoint. Set ${formatPublicEnvKeys(ENDPOINT_ENV)} env var, or pass to createOTLPDrain()`)
        return null
      }
      if (config.compression !== undefined && config.compression !== 'gzip' && config.compression !== 'none') {
        console.error(`[evlog/otlp] Unsupported compression "${config.compression}". Use "gzip" or "none".`)
        return null
      }
      if (config.protocol !== undefined && config.protocol !== 'http/json' && config.protocol !== 'http/protobuf') {
        console.error(`[evlog/otlp] Unsupported protocol "${config.protocol}". Use "http/json" or "http/protobuf".`)
        return null
      }
      warnUnsetV3Defaults(config)
      config.envResourceAttributes = parseOtelKeyValueList(process.env.OTEL_RESOURCE_ATTRIBUTES)
      return withProtobufEncoder(config as ResolvedOTLPConfig)
    },
    label: 'OTLP',
    encode: (events, config) => (events.length === 0 ? null : encodeOTLPRequest(events, config)),
    onResponse: readPartialSuccess,
  })
}

// @upstream npm:@opentelemetry/exporter-logs-otlp-http experimental/packages/otlp-transformer/src/logs/protobuf/response-deserializer.ts#deserializeExportLogsServiceResponse
async function decodePartialSuccess(response: Response): Promise<OTLPPartialSuccess | undefined> {
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('protobuf')) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length === 0) return undefined
    const { decodeOTLPPartialSuccess } = await import('./otlp-response')
    return decodeOTLPPartialSuccess(bytes)
  }
  if (!contentType.includes('json')) return undefined
  const text = await response.text()
  if (!text) return undefined
  const body = JSON.parse(text) as { partialSuccess?: { rejectedLogRecords?: number | string, errorMessage?: string } }
  if (!body.partialSuccess) return undefined
  // proto3 JSON writes int64 as a string.
  return { rejectedLogRecords: Number(body.partialSuccess.rejectedLogRecords ?? 0), errorMessage: body.partialSuccess.errorMessage ?? '' }
}

/**
 * Turn the `partialSuccess` of a 2xx export response into a non-retryable
 * failure carrying the rejected count; an `errorMessage` alone is a warning.
 */
async function readPartialSuccess(response: Response): Promise<void> {
  let partialSuccess: OTLPPartialSuccess | undefined
  try {
    partialSuccess = await decodePartialSuccess(response)
  } catch (error) {
    // The collector accepted the request, so an unreadable body must not fail or resend it.
    console.warn('[evlog/otlp] Could not read the collector response:', error)
    return
  }
  if (!partialSuccess) return
  const { rejectedLogRecords, errorMessage } = partialSuccess
  if (rejectedLogRecords > 0) {
    throw new DrainDeliveryError(`OTLP collector rejected ${rejectedLogRecords} log record(s)${errorMessage ? `: ${errorMessage}` : ''}`, {
      status: response.status,
      retryable: false,
      rejected: rejectedLogRecords,
      headers: response.headers,
    })
  }
  if (errorMessage) console.warn(`[evlog/otlp] ${errorMessage}`)
}

const V3_DEFAULT_CHANGES = {
  recordShape: { current: '\'json\'', v3: '\'compact\'' },
  semanticConventions: { current: 'false', v3: 'true' },
} as const

function warnUnsetV3Defaults(config: Partial<OTLPConfig>): void {
  const unset = (['recordShape', 'semanticConventions'] as const).filter(key => config[key] === undefined)
  if (unset.length === 0) return
  const changes = unset.map(key => `${key} to ${V3_DEFAULT_CHANGES[key].v3}`).join(' and ')
  const keep = unset.map(key => `${key}: ${V3_DEFAULT_CHANGES[key].current}`).join(', ')
  warnDeprecated(
    `otlp:v3-defaults:${unset.join(',')}`,
    `[evlog/otlp] v3 changes the default of ${changes}. Set ${keep} to keep this output.`,
    'compact-output-by-default',
  )
}

function encodeOTLPRequest(events: WideEvent[], config: ResolvedOTLPConfig): HttpDrainRequest {
  const payload = buildOTLPPayload(events, config)
  return {
    url: config.logsUrl ?? `${config.endpoint.replace(/\/$/, '')}/v1/logs`,
    headers: {
      'Content-Type': config.encodeProtobuf ? 'application/x-protobuf' : 'application/json',
      ...config.headers,
    },
    body: config.encodeProtobuf ? config.encodeProtobuf(payload) : JSON.stringify(payload),
    compression: config.compression === 'gzip' ? 'gzip' : undefined,
  }
}

function buildOTLPPayload(events: WideEvent[], config: ResolvedOTLPConfig): OTLPExportLogsRequest {
  const grouped = new Map<string, WideEvent[]>()
  for (const event of events) {
    // Every field the resource is built from, so no event borrows another's resource.
    const key = JSON.stringify([event.service, event.environment, event.version, event.region, event.commitHash])
    const group = grouped.get(key)
    if (group) group.push(event)
    else grouped.set(key, [event])
  }
  return {
    resourceLogs: Array.from(grouped.values()).map(groupEvents => ({
      resource: { attributes: buildResourceAttributes(groupEvents[0]!, config) },
      scopeLogs: [
        {
          scope: { name: 'evlog', version: EVLOG_VERSION },
          logRecords: groupEvents.map(event => toOTLPLogRecord(event, config.recordShape, { semanticConventions: config.semanticConventions })),
        },
      ],
    })),
  }
}

/**
 * @example
 * ```ts
 * await sendToOTLP(event, {
 *   endpoint: 'http://localhost:4318',
 * })
 * ```
 */
export async function sendToOTLP(event: WideEvent, config: OTLPConfig): Promise<void> {
  await sendBatchToOTLP([event], config)
}

/**
 * @example
 * ```ts
 * await sendBatchToOTLP(events, {
 *   endpoint: 'http://localhost:4318',
 * })
 * ```
 */
export async function sendBatchToOTLP(events: WideEvent[], config: OTLPConfig): Promise<void> {
  if (events.length === 0) return
  await sendEncodedDrainRequest(encodeOTLPRequest(events, await withProtobufEncoder(config)), {
    label: 'OTLP',
    source: 'otlp',
    timeout: config.timeout,
    retries: config.retries,
    onResponse: readPartialSuccess,
  })
}
