import { extractTraceparent, getLogger } from '@iii-dev/helpers/observability'
import type { IIIClient } from 'iii-sdk'
import type { LogLevel, WideEvent } from '../types'
import type { DrainFn } from '../shared/drain'
import { defineDrain } from '../shared/drain'
import { formatEventSummary } from '../shared/event'
import { OTEL_SEVERITY_NUMBER, OTEL_SEVERITY_TEXT } from '../shared/severity'
import { SPAN_ID_PATTERN, TRACE_ID_PATTERN, toTraceContextId } from '../shared/trace-context'

/** How {@link createIIIDrain} reaches the engine. */
export interface EvlogIIIDrainOptions {
  /**
   * How events reach the engine. `engine` (the default) calls the engine's
   * `engine::log::*` functions through the client. `opentelemetry` emits
   * through the logger the SDK sets up for its own OpenTelemetry export, which
   * keeps the event's timestamp and `fatal` level on the record, but sends
   * nothing when the worker runs with OpenTelemetry off or loads a different
   * copy of `@iii-dev/helpers` from the one `iii-sdk` started.
   *
   * @default 'engine'
   */
  mode?: 'engine' | 'opentelemetry'
}

type IIILogger = NonNullable<ReturnType<typeof getLogger>>
type OtelAttributes = Parameters<IIILogger['emit']>[0]['attributes']

/** The engine has no `fatal` log function: the event's own `level` stays in the record's data. */
const ENGINE_LOG_FUNCTION: Record<LogLevel, string> = {
  trace: 'engine::log::trace',
  debug: 'engine::log::debug',
  info: 'engine::log::info',
  warn: 'engine::log::warn',
  error: 'engine::log::error',
  fatal: 'engine::log::error',
}

/** The event's top-level fields as JSON values: parsed back from its JSON, so they hold exactly what serializing keeps. */
function jsonFields(event: WideEvent): Record<string, unknown> {
  return JSON.parse(JSON.stringify(event))
}

/** The engine pairs a span id sent alone with the caller's trace, so the span id goes only with a valid trace id. */
function callEngineLog(iii: Pick<IIIClient, 'call'>, event: WideEvent): Promise<unknown> {
  // The SDK serializes the payload, so a shallow copy is enough to take the ids out.
  const data: Record<string, unknown> = { ...event }
  const traceId = toTraceContextId(event.traceId, TRACE_ID_PATTERN)
  const spanId = toTraceContextId(event.spanId, SPAN_ID_PATTERN)
  const traceSpanId = traceId ? spanId : undefined
  if (traceId) delete data.traceId
  if (traceSpanId) delete data.spanId
  return iii.call({
    function_id: ENGINE_LOG_FUNCTION[event.level],
    payload: {
      message: formatEventSummary(event) || event.service,
      data,
      service_name: event.service,
      ...(traceId ? { trace_id: traceId } : {}),
      ...(traceSpanId ? { span_id: traceSpanId } : {}),
    },
    action: { type: 'void' },
  })
}

/**
 * The OpenTelemetry record needs both ids for its trace context. Without a valid pair, both stay
 * ordinary attributes and the record joins the trace active where the drain runs.
 */
function emitOtelRecord(logger: IIILogger, event: WideEvent): void {
  const { level: _level, timestamp: _timestamp, ...attributes } = jsonFields(event)
  const traceId = toTraceContextId(event.traceId, TRACE_ID_PATTERN)
  const spanId = toTraceContextId(event.spanId, SPAN_ID_PATTERN)
  const inTrace = traceId !== undefined && spanId !== undefined
  if (inTrace) {
    delete attributes.traceId
    delete attributes.spanId
  }
  logger.emit({
    timestamp: new Date(event.timestamp),
    severityNumber: OTEL_SEVERITY_NUMBER[event.level],
    severityText: OTEL_SEVERITY_TEXT[event.level],
    body: JSON.stringify(event),
    // A wide event holds JSON values, which are all OpenTelemetry attribute values.
    attributes: attributes as OtelAttributes,
    // The SDK registers the W3C propagator, so this context carries the event's own trace and span ids.
    ...(inTrace ? { context: extractTraceparent(`00-${traceId}-${spanId}-01`) } : {}),
  })
}

function createOtelDrain(): DrainFn {
  let warned = false
  return defineDrain<IIILogger>({
    name: 'iii',
    resolve: () => {
      const logger = getLogger()
      if (!logger && !warned) {
        warned = true
        console.warn('[evlog/iii] No OpenTelemetry logger from @iii-dev/helpers, so events are not sent to the engine. The worker runs with OpenTelemetry off, has not started or has shut down, or loads iii-sdk through CommonJS require or with a different @iii-dev/helpers version. The default `mode: \'engine\'` does not use this logger.')
      }
      return logger
    },
    send: (events, logger) => {
      for (const event of events) emitOtelRecord(logger, event)
      return Promise.resolve()
    },
  })
}

/**
 * Create a drain that sends each wide event to the iii engine as a log record
 * in the event's trace (`traceId` / `spanId`), so `engine::logs::list` returns
 * it for that trace id.
 *
 * By default it calls the engine's `engine::log::*` function for the event's
 * level through `iii`, without waiting for an answer. The record's message is a
 * one-line summary (`III orders::create`), and its data holds the event's
 * top-level fields, including the event's own `timestamp` and `level`: the
 * engine stamps the record with the time it receives it, and records `fatal`
 * as `error`. An event without a valid trace id joins the trace of the context
 * the drain runs in.
 *
 * Pass `{ mode: 'opentelemetry' }` to emit through the SDK's OpenTelemetry
 * logger instead (see {@link EvlogIIIDrainOptions}).
 *
 * @example
 * ```ts
 * import { registerWorker } from 'iii-sdk'
 * import { createIIIDrain, withEvlog } from 'evlog/iii'
 *
 * const worker = registerWorker(process.env.III_URL, { workerName: 'orders' })
 * const iii = withEvlog(worker, {
 *   workerName: 'orders',
 *   drain: createIIIDrain(worker),
 * })
 * ```
 */
export function createIIIDrain(iii: Pick<IIIClient, 'call'>, options: EvlogIIIDrainOptions = {}): DrainFn {
  if (options.mode === 'opentelemetry') return createOtelDrain()
  return defineDrain<Pick<IIIClient, 'call'>>({
    name: 'iii',
    resolve: () => iii,
    send: async (events, client) => {
      await Promise.all(events.map(event => callEngineLog(client, event)))
    },
  })
}
