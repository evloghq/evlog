import type { DrainContext, EnrichContext, RedactConfig, RequestLogger, RouteConfig, TailSamplingContext, WideEvent } from '../types'
import type { AuditableLogger, ForkableLogger } from '../audit'
import { createAuditMethod, createRequestLogger, drainWithPlugins, getGlobalDrain, getGlobalPluginRunner, isEnabled, noopLogger, outputWideEvent, shouldKeep } from '../logger'
import type { DrainWindow } from '../logger'
import { isGloballyRedacted, redactEvent, resolveRedactConfig } from '../redact'
import { elapsedMs } from '../utils'
import { deliverBeforeFreeze, deliverPendingDrains } from './shutdown'
import { extractErrorStatus } from './errors'
import type { AuditPipeline } from './globalRegistry'
import type { EvlogPlugin, PluginRunner } from './plugin'
import { createPluginRunner, getEmptyPluginRunner } from './plugin'
import { shouldLog, getServiceForPath } from './routes'
import { extendDeferredDrain } from './deferred-drain'
import { hasWideEventPublisher, publishWideEvent } from './wideEventChannel'
import { finishWithResponse } from './finishResponse'

/**
 * Base options shared by every framework integration. Re-exported via
 * `evlog/toolkit` so custom integrations can extend it.
 */
export interface BaseEvlogOptions {
  /** Route glob patterns to include. If unset, all routes are logged. */
  include?: string[]
  /** Route glob patterns to exclude. Takes precedence over `include`. */
  exclude?: string[]
  routes?: Record<string, RouteConfig>
  /** Drain callback invoked with every emitted event. */
  drain?: (ctx: DrainContext) => void | Promise<void>
  /** Enrich callback invoked after emit, before drain. */
  enrich?: (ctx: EnrichContext) => void | Promise<void>
  /** Tail sampling callback. Set `ctx.shouldKeep = true` to force-keep. */
  keep?: (ctx: TailSamplingContext) => void | Promise<void>
  /**
   * PII auto-redaction. `true` enables built-in patterns; pass an object for
   * fine-grained control. Applied before enrich/drain.
   */
  redact?: boolean | RedactConfig
  /** Plugins for this middleware, merged with globally-registered ones. */
  plugins?: EvlogPlugin[]
  /**
   * Serverless runtime hook (Cloudflare Workers `ExecutionContext#waitUntil`,
   * Vercel Edge `@vercel/functions`, …). When set, enrich still runs before the
   * response returns but drain work is registered with `waitUntil` instead of
   * being awaited — same behavior as `evlog/workers` and the Nitro plugin.
   *
   * Pass a bound method per request, e.g. `ctx.waitUntil.bind(ctx)`.
   */
  waitUntil?: (promise: Promise<unknown>) => void
}

/**
 * Project any superset of {@link BaseEvlogOptions} onto just the middleware
 * surface, dropping caller-specific extras.
 *
 * This is the single place listing the {@link BaseEvlogOptions} fields — adding
 * an option here makes it flow through `defineEvlog()` and every integration
 * that builds middleware options from its own richer option type.
 */
export function pickBaseEvlogOptions(options: BaseEvlogOptions): BaseEvlogOptions {
  const out: BaseEvlogOptions = {}
  if (options.include) out.include = options.include
  if (options.exclude) out.exclude = options.exclude
  if (options.routes) out.routes = options.routes
  if (options.drain) out.drain = options.drain
  if (options.enrich) out.enrich = options.enrich
  if (options.keep) out.keep = options.keep
  if (options.redact !== undefined) out.redact = options.redact
  if (options.plugins) out.plugins = options.plugins
  if (options.waitUntil) out.waitUntil = options.waitUntil
  return out
}

/** Internal options accepted by `createMiddlewareLogger`. */
export interface MiddlewareLoggerOptions extends BaseEvlogOptions {
  method: string
  path: string
  requestId?: string
  /** Pre-filtered safe request headers used for enrich/drain context. */
  headers?: Record<string, string>
}

export interface MiddlewareLoggerResult {
  logger: AuditableLogger
  /**
   * Finish request logging. `durationMs` replaces the time measured since this
   * logger was created, for an integration that knows when the work started,
   * such as a resumed agent turn.
   */
  finish: (opts?: { status?: number; error?: unknown; durationMs?: number }) => Promise<WideEvent | null>
  /**
   * Finish request logging, deferring emit until a streaming response body completes.
   * Returns the original response or a wrapped copy when the body is a stream.
   */
  finishResponse: (response: Response, opts?: { status?: number }) => Promise<Response>
  skipped: boolean
}

const ERROR_LIKE_KEYS = ['name', 'message', 'stack', 'cause', 'code', 'status', 'statusText', 'statusCode', 'statusMessage', 'data', 'internal', 'why', 'fix', 'link'] as const

function hasErrorLikeField(value: object): boolean {
  const record = value as Record<string, unknown>
  return ERROR_LIKE_KEYS.some(key => record[key] !== undefined)
}

function formatThrownValue(thrown: unknown): string {
  if (Array.isArray(thrown)) {
    try {
      return String(thrown)
    } catch {
      // Fall through to JSON serialization.
    }
  }
  if (typeof thrown === 'object' && thrown !== null) {
    try {
      const json = JSON.stringify(thrown)
      if (json !== undefined) return json
    } catch {
      // Fall through to String() / fixed fallback.
    }
  }
  try {
    return String(thrown)
  } catch {
    return '[Unserializable error]'
  }
}

/**
 * Normalize a caught value for `logger.error()`. `Error` instances, functions,
 * and non-array objects carrying structured error fields (`message`, `status`,
 * `why`, `code`, ...) pass through untouched so their fields stay intact;
 * primitives (including falsy ones like `0`, `''`, `null`, `false`, `undefined`),
 * arrays, and plain objects with no error fields are safely wrapped in an `Error`.
 */
function toRecordedError(thrown: unknown): Error {
  if (thrown instanceof Error || typeof thrown === 'function') {
    return thrown as Error
  }
  if (typeof thrown === 'object' && thrown !== null && !Array.isArray(thrown) && hasErrorLikeField(thrown)) {
    return thrown as Error
  }
  return new Error(formatThrownValue(thrown))
}

const noopResult: MiddlewareLoggerResult = {
  logger: noopLogger,
  finish: () => Promise.resolve(null),
  finishResponse: (response) => Promise.resolve(response),
  skipped: true,
}

/**
 * Result for a request evlog does not log. `log.fork()` work still runs, so with `waitUntil`
 * it is registered there, as on a logged request. The shared `noopLogger` stays unchanged.
 */
function skippedResult(waitUntil: MiddlewareLoggerOptions['waitUntil']): MiddlewareLoggerResult {
  if (!waitUntil) return noopResult
  const fork: ForkableLogger['fork'] = (label, fn) => {
    const lifetime = noopLogger.fork(label, fn)
    waitUntil(lifetime)
    return lifetime
  }
  return { ...noopResult, logger: { ...noopLogger, fork } }
}

/** Run the integration's `enrich`, whose failure is reported, then the plugin enrichers. */
async function enrichWith(enrich: BaseEvlogOptions['enrich'], runner: PluginRunner, ctx: EnrichContext): Promise<void> {
  if (enrich) {
    try {
      await enrich(ctx)
    } catch (err) {
      console.error('[evlog] enrich failed:', err)
    }
  }
  if (runner.hasEnrich) await runner.runEnrich(ctx)
}

/**
 * Result for a route `include` / `exclude` filters out: no request event, but
 * the route still records its audits, since route filters are for request logs.
 */
function filteredRouteResult(options: MiddlewareLoggerOptions): MiddlewareLoggerResult {
  const skipped = skippedResult(options.waitUntil)
  const request = { method: options.method, path: options.path, requestId: options.requestId || crypto.randomUUID() }
  const scope = { ...request, service: getServiceForPath(options.path, options.routes) }
  const audit = createAuditMethod(scope, () => middlewareAuditPipeline(options, request, resolveMiddlewarePluginRunner(options)))
  return { ...skipped, logger: { ...skipped.logger, audit } }
}

/**
 * Where a request's `log.audit()` delivers: the same enrich, drain, plugins and
 * redaction as its request event. A delivery nobody awaited goes to `waitUntil`,
 * or to `hold` so the end of the request can wait for it.
 */
export function middlewareAuditPipeline(
  options: BaseEvlogOptions & { headers?: Record<string, string> },
  request: EnrichContext['request'],
  runner: PluginRunner,
  hold?: (delivery: Promise<void>) => void,
): AuditPipeline {
  const { enrich, waitUntil } = options
  const drain = options.drain ?? getGlobalDrain()
  return {
    request,
    headers: options.headers,
    redact: resolveRedactConfig(options.redact),
    enrich: ctx => enrichWith(enrich, runner, ctx),
    drain: ctx => drainWithPlugins(drain, runner, ctx),
    keepAlive: waitUntil ? delivery => extendDeferredDrain(delivery.then(deliverPendingDrains), waitUntil) : hold,
  }
}

// Memoizes the merged runner per local plugins array (stable across requests
// because it lives in the middleware factory closure). Invalidated when
// `initLogger` swaps the global runner, so the merge cost is paid once.
const runnerCache = new WeakMap<EvlogPlugin[], { global: PluginRunner; merged: PluginRunner }>()

/**
 * Resolve the plugin runner for a middleware invocation by merging local
 * plugins with the globally-registered ones (deduplicated by `name`).
 */
export function resolveMiddlewarePluginRunner(options: { plugins?: EvlogPlugin[] }): PluginRunner {
  const global = getGlobalPluginRunner()
  const local = options.plugins
  if (!local || local.length === 0) return global

  const cached = runnerCache.get(local)
  if (cached && cached.global === global) return cached.merged

  const merged = new Map<string, EvlogPlugin>()
  for (const plugin of global.plugins) merged.set(plugin.name, plugin)
  for (const plugin of local) merged.set(plugin.name, plugin)
  if (merged.size === 0) return getEmptyPluginRunner()

  const runner = createPluginRunner(Array.from(merged.values()))
  runnerCache.set(local, { global, merged: runner })
  return runner
}

/** Copy redacted fields onto the emitted event without replacing its identity. */
function assignRedactedEvent(target: WideEvent, redacted: Partial<WideEvent>): void {
  for (const key of Object.keys(target) as Array<keyof WideEvent>) {
    if (!(key in redacted)) {
      delete target[key]
    }
  }
  Object.assign(target, redacted)
}

/**
 * Apply redact, enrich, and drain to an emitted wide event — the same
 * pipeline used by {@link createMiddlewareLogger}'s `finish`. `requestInfo` is
 * omitted for units of work that are not HTTP requests (jobs, alarms).
 */
// eslint-disable-next-line max-params
export async function runEnrichAndDrain(
  emittedEvent: WideEvent,
  options: BaseEvlogOptions & { headers?: Record<string, string> },
  requestInfo: EnrichContext['request'],
  responseStatus?: number,
  plugins?: PluginRunner,
  drainWindow?: DrainWindow,
): Promise<void> {
  const runner = plugins ?? resolveMiddlewarePluginRunner(options)
  const resolvedRedact = resolveRedactConfig(options.redact)
  if (resolvedRedact && !isGloballyRedacted(emittedEvent)) {
    assignRedactedEvent(emittedEvent, redactEvent(emittedEvent, resolvedRedact) as Partial<WideEvent>)
  }

  if (options.enrich || runner.hasEnrich) {
    await enrichWith(options.enrich, runner, {
      event: emittedEvent,
      request: requestInfo,
      headers: options.headers,
      response: { status: responseStatus },
    })
  }

  outputWideEvent(emittedEvent)
  publishWideEvent(emittedEvent)
  if (drainWindow) drainWindow.started = true

  const drain = options.drain ?? getGlobalDrain()
  if (drain || runner.hasDrain) {
    const drainPromise = drainWithPlugins(drain, runner, { event: emittedEvent, request: requestInfo, headers: options.headers })
    if (options.waitUntil) {
      // A pipeline drain only buffers: keep the runtime alive until the request-end flush delivers it.
      extendDeferredDrain(drainPromise.then(deliverPendingDrains), options.waitUntil)
      return
    }
    await drainPromise
    await deliverBeforeFreeze()
  }
}

/**
 * Create a request logger with the full middleware pipeline: route filtering,
 * service overrides, duration tracking, tail sampling, emit, enrich, drain.
 *
 * Framework adapters extract method/path/requestId/headers, call this once
 * per request, and call `finish({ status | error })` when the response ends.
 * If `skipped` is `true`, the route was filtered out — bypass logging.
 */
export function createMiddlewareLogger(options: MiddlewareLoggerOptions): MiddlewareLoggerResult {
  if (!isEnabled()) return skippedResult(options.waitUntil)

  const { method, path, requestId, include, exclude, routes, keep } = options

  if (!shouldLog(path, include, exclude)) {
    return filteredRouteResult(options)
  }

  const resolvedRequestId = requestId || crypto.randomUUID()
  const drainWindow: DrainWindow = { started: false }
  const requestInfo = { method, path, requestId: resolvedRequestId }
  const pluginRunner = resolveMiddlewarePluginRunner(options)
  let heldAudits: Array<Promise<void>> | undefined

  const logger = createRequestLogger({
    method,
    path,
    requestId: resolvedRequestId,
  }, {
    _deferDrain: true,
    _drainWindow: drainWindow,
    _audit: () => middlewareAuditPipeline(options, requestInfo, pluginRunner, (delivery) => {
      (heldAudits ??= []).push(delivery)
    }),
  })

  const routeService = getServiceForPath(path, routes)
  if (routeService) {
    logger.set({ service: routeService })
  }

  if (pluginRunner.hasExtendLogger) {
    pluginRunner.applyExtendLogger(logger)
  }

  const startTime = Date.now()

  if (pluginRunner.hasRequestLifecycle) {
    pluginRunner.runOnRequestStart({
      logger,
      request: requestInfo,
      headers: options.headers,
    })
  }

  const finish = (opts?: { status?: number; error?: unknown; durationMs?: number }): Promise<WideEvent | null> => {
    return performFinish(logger, opts)
  }

  const finishResponse = (response: Response, opts?: { status?: number }): Promise<Response> => {
    return finishWithResponse(response, opts?.status ?? response.status, options.waitUntil, (finishOpts, drainWaitUntil) =>
      performFinish(logger, finishOpts, drainWaitUntil ? { ...options, waitUntil: drainWaitUntil } : options))
  }

  async function performFinish(
    requestLogger: RequestLogger,
    opts?: { status?: number; error?: unknown; durationMs?: number },
    drainOptions: MiddlewareLoggerOptions = options,
  ): Promise<WideEvent | null> {
    const status = opts?.status
    const hasError = opts !== undefined && Object.hasOwn(opts, 'error')
      && (opts.error !== undefined || status === undefined)
    const recordedError = hasError ? toRecordedError(opts.error) : undefined

    if (recordedError) {
      requestLogger.error(recordedError)
      const errorStatus = extractErrorStatus(recordedError)
      requestLogger.set({ status: errorStatus })
    } else if (status !== undefined) {
      requestLogger.set({ status })
    }

    const durationMs = opts?.durationMs ?? elapsedMs(startTime)

    const resolvedStatus = recordedError
      ? extractErrorStatus(recordedError)
      : status ?? (requestLogger.getContext().status as number | undefined)

    let forceKeep: boolean
    // Only keep hooks read `context`, so the copy is made for them alone.
    if (keep || pluginRunner.hasKeep) {
      const tailCtx: TailSamplingContext = {
        status: resolvedStatus,
        duration: durationMs,
        path,
        method,
        context: requestLogger.getContext(),
        shouldKeep: false,
      }
      if (keep) {
        await keep(tailCtx)
      }
      if (pluginRunner.hasKeep) {
        await pluginRunner.runKeep(tailCtx)
      }
      forceKeep = tailCtx.shouldKeep || shouldKeep(tailCtx)
    } else {
      forceKeep = shouldKeep({ status: resolvedStatus, duration: durationMs, path })
    }
    const defaultLevel = resolvedStatus !== undefined && resolvedStatus >= 500 ? 'error' as const : undefined
    const emittedEvent = requestLogger.emit({
      _forceKeep: forceKeep,
      _durationMs: durationMs,
      ...(defaultLevel ? { _defaultLevel: defaultLevel } : {}),
    })

    if (emittedEvent) {
      if (options.enrich || options.drain || pluginRunner.hasEnrich || pluginRunner.hasDrain || getGlobalDrain() || hasWideEventPublisher()) {
        await runEnrichAndDrain(emittedEvent, drainOptions, requestInfo, resolvedStatus, pluginRunner, drainWindow)
      } else {
        outputWideEvent(emittedEvent)
      }
    }
    if (heldAudits) await Promise.all(heldAudits)

    if (pluginRunner.hasRequestLifecycle) {
      pluginRunner.runOnRequestFinish({
        logger: requestLogger,
        request: requestInfo,
        headers: options.headers,
        event: emittedEvent,
        status: resolvedStatus,
        durationMs,
        error: recordedError,
      })
    }

    return emittedEvent
  }

  return { logger, finish, finishResponse, skipped: false }
}
