import type { AuditableLogger } from './audit'
import type { EnvironmentContext, LogLevel, RedactConfig, RouteConfig, SamplingConfig, TransportConfig } from './types'
import type { DevTerminalInput, DevTerminalResolveInput } from './shared/dev-terminal'
import { extractErrorStatus } from './shared/errors'
import { resolveDevTerminal, shouldShowFrameworkOverlay } from './shared/dev-terminal'
import { readEvlogConfigSync } from './shared/nitroConfigBridge'

export type { DevTerminalInput, DevTerminalPreset, DevPrettyErrorConfig, DevTerminalConfigObject, ResolvedPrettyError } from './shared/dev-terminal'
export { resolveDevTerminal, shouldShowFrameworkOverlay } from './shared/dev-terminal'

export { shouldLog, getServiceForPath } from './shared/routes'

/** The request logger `useLogger()` returns in Nitro and Nuxt. */
export type NitroRequestLogger<T extends object = Record<string, unknown>> = AuditableLogger<T> & {
  /**
   * Run background work under a forked logger that emits its own wide event,
   * with `operation` set to `label` and `_parentRequestId` to this request's id.
   * `fn` receives the forked logger: a zero-argument `useLogger()` inside `fn`
   * still returns the parent. Resolves once the child has drained, never rejects,
   * and is registered with `waitUntil` when the runtime provides one.
   *
   * @example
   * ```ts
   * log.fork('send_receipt', async (child) => {
   *   child.set({ receipt: { orderId } })
   *   await sendReceipt(orderId)
   * })
   * ```
   */
  fork: (label: string, fn: (log: AuditableLogger) => void | Promise<void>) => Promise<void>
}

export interface NitroModuleOptions {
  /**
   * Enable or disable all logging globally.
   * @default true
   */
  enabled?: boolean

  env?: Partial<EnvironmentContext>

  /**
   * Enable pretty printing.
   * @default true in development, false in production
   */
  pretty?: boolean

  /**
   * Dev terminal output: preset or explicit overlay + pretty-error settings.
   * @default 'evlog' when pretty in development
   */
  dev?: DevTerminalInput

  /**
   * Suppress built-in console output.
   * When true, events are still built, sampled, and passed to drains,
   * but nothing is written to console. Use when drains own the output
   * channel (e.g., stdout-based platforms like GCP Cloud Run, AWS Lambda).
   * @default false
   */
  silent?: boolean

  /**
   * Route patterns to include in logging.
   * Supports glob patterns like '/api/**'.
   * If not set, all routes are logged.
   */
  include?: string[]

  /**
   * Route patterns to exclude from logging.
   * Supports glob patterns like '/_nitro/**'.
   * Exclusions take precedence over inclusions.
   */
  exclude?: string[]

  /**
   * Route-specific service configuration.
   */
  routes?: Record<string, RouteConfig>

  sampling?: SamplingConfig

  /**
   * Minimum severity for the global `log` API (not request wide events).
   * Order: debug < info < warn < error.
   * @default 'debug'
   */
  minLevel?: LogLevel

  /**
   * Auto-redaction configuration for PII protection.
   * `true` enables all built-in PII patterns. Pass an object for fine-grained control.
   */
  redact?: boolean | RedactConfig

  /**
   * Register evlog's Nitro error handler, which answers errors with JSON and
   * includes `why`, `fix` and `link` from an `EvlogError`. Set to false when the
   * app owns its error responses: the next Nitro error handler (yours, or the
   * framework's) answers instead. Errors still reach the wide event.
   * @default true
   */
  errorHandler?: boolean
}

/**
 * JSON-friendly subset of evlog Nitro plugin options consumed by the Nitro/Nuxt
 * runtime (read from `runtimeConfig.evlog` or the `__EVLOG_CONFIG` env bridge).
 *
 * @internal Internal Nitro contract — do not use from application code. Use
 * {@link import('./shared/define').EvlogConfig} for the canonical user-facing
 * config shape.
 */
export interface NitroPluginEvlogConfig extends DevTerminalResolveInput {
  enabled?: boolean
  env?: Record<string, unknown>
  silent?: boolean
  include?: string[]
  exclude?: string[]
  routes?: Record<string, RouteConfig>
  sampling?: SamplingConfig
  minLevel?: LogLevel
  redact?: boolean | RedactConfig | Record<string, unknown>
  transport?: TransportConfig
}

/**
 * Resolve an EvlogError from an error or its cause chain.
 * Both Nitro v2 (h3) and v3 wrap thrown errors — this unwraps them.
 */
export function resolveEvlogError(error: Error): Error | null {
  if (error.name === 'EvlogError') return error
  if ((error.cause as Error)?.name === 'EvlogError') return error.cause as Error
  return null
}

export { extractErrorStatus } from './shared/errors'

/**
 * Whether an error is an EvlogError with a 4xx status: an expected outcome that
 * the wide event already records, so Nitro's default logging is skipped for it.
 * @internal
 */
export function isExpectedEvlogError(evlogError: Error | null): boolean {
  return evlogError !== null && extractErrorStatus(evlogError) < 500
}

/**
 * Whether the evlog plugin records this request's error in its wide event, so
 * Nitro's default `[request error]` log would print it a second time. False when
 * evlog is disabled, the route is excluded, or the plugin is not registered.
 * @internal
 */
export function isRecordedByEvlog(context: object | undefined): boolean {
  return (context as { _evlogShouldEmit?: unknown } | undefined)?._evlogShouldEmit === true
}

/** Request metadata used to decide JSON vs framework error-page rendering. */
export interface NitroErrorRequestContext {
  pathname: string
  getHeader(name: string): string | undefined
}

function acceptIncludes(accept: string | undefined, mediaType: string): boolean {
  return accept?.toLowerCase().includes(mediaType) ?? false
}

function isNitroApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/')
}

/**
 * Whether evlog's Nitro error handler should flush a JSON body itself.
 *
 * Returns `false` for document/page requests so Nitro can delegate to the next
 * handler in the chain (e.g. Nuxt's `error.vue` renderer). EvlogError and API
 * routes always serialize as JSON.
 *
 * @internal
 */
export function shouldSerializeNitroErrorAsJson(
  request: NitroErrorRequestContext,
  evlogError: Error | null,
): boolean {
  if (evlogError) return true

  const { pathname, getHeader } = request

  if (isNitroApiPath(pathname)) return true

  const secFetchDest = getHeader('sec-fetch-dest')
  if (secFetchDest === 'document') return false

  const secFetchMode = getHeader('sec-fetch-mode')
  if (secFetchMode === 'navigate') return false

  const accept = getHeader('accept')

  if (getHeader('x-requested-with')?.toLowerCase() === 'xmlhttprequest') return true

  if (acceptIncludes(accept, 'application/json') && !acceptIncludes(accept, 'text/html')) {
    return true
  }

  if (acceptIncludes(accept, 'text/html')) return false

  // fetch/curl without HTML signals — preserve standalone Nitro JSON behavior
  return true
}

/**
 * Mark an h3 event handled synchronously.
 * Nitro chains a built-in dev handler after custom handlers; `send()` defers
 * `res.end`, so without this the Youch overlay still runs.
 * @internal
 */
export function markH3ErrorHandled(event: object): void {
  (event as { _handled?: boolean })._handled = true
}

/**
 * Prepend evlog's Nitro error handler so it runs before framework handlers (e.g. Nuxt).
 * @internal
 */
export function prependNitroErrorHandler(
  errorHandler: string | string[] | undefined,
  handlerPath: string,
): string | string[] {
  if (!errorHandler) return handlerPath
  if (Array.isArray(errorHandler)) {
    const rest = errorHandler.filter(h => h !== handlerPath)
    return [handlerPath, ...rest]
  }
  if (errorHandler === handlerPath) return handlerPath
  return [handlerPath, errorHandler]
}

/**
 * Serialize module options into the config literal the Nitro and Nuxt modules
 * bake into the bundle. The logger initializes from it on import, before any
 * drain hook is registered, so the silent-without-drain warning is suppressed
 * as it is in the plugin.
 * @internal
 */
export function serializeBundledEvlogConfig(options: object | undefined): string {
  return JSON.stringify({ ...options, _suppressDrainWarning: true })
}

let cachedConfigKey: string | undefined
let cachedSuppressOverlay: boolean | undefined

/**
 * Whether the Nitro dev Youch overlay should be suppressed for this process.
 * @internal
 */
export function shouldSuppressNitroDevOverlay(): boolean {
  const config = readEvlogConfigSync()
  const key = config ? JSON.stringify(config) : ''
  if (cachedSuppressOverlay !== undefined && cachedConfigKey === key) {
    return cachedSuppressOverlay
  }

  cachedConfigKey = key
  cachedSuppressOverlay = !resolveDevTerminal(config ?? {}).frameworkOverlay
  return cachedSuppressOverlay
}

/** @internal Reset overlay decision cache — tests only. */
export function resetNitroDevOverlayCache(): void {
  cachedConfigKey = undefined
  cachedSuppressOverlay = undefined
}

/**
 * Clear Nitro/h3 unhandled flags so the dev Youch logger skips this error.
 * @internal
 */
export function suppressNitroDevOverlay(error: Error): void {
  const err = error as Error & { unhandled?: boolean; fatal?: boolean }
  err.unhandled = false
  err.fatal = false
}

/**
 * Whether an error's own message and `data` are unsafe to return to the client.
 *
 * Mirrors Nitro: an error the developer shaped into an HTTP response is theirs
 * to expose, an error that merely escaped a handler is not. h3 flags the latter
 * as `unhandled`/`fatal`; errors carrying no status at all are treated the same
 * way, since Nitro v3 derives `unhandled` from the error not being an HTTPError.
 *
 * @internal
 * @upstream npm:nitro src/runtime/internal/error/prod.ts#defaultHandler
 */
export function isSensitiveNitroError(error: Error): boolean {
  const err = error as Error & {
    unhandled?: boolean
    fatal?: boolean
    status?: unknown
    statusCode?: unknown
  }
  if (err.unhandled || err.fatal) return true
  return err.status === undefined && err.statusCode === undefined
}

/** @internal */
export interface PlainNitroErrorBodyOptions {
  /** Nitro's dev handler never sanitizes — it returns the message and `data` as thrown. */
  isDev?: boolean
  /**
   * Whether to withhold the error's message and `data`. Defaults to
   * {@link isSensitiveNitroError}; pass it explicitly when the flags it reads
   * have already been cleared (see `suppressNitroDevOverlay`).
   */
  sensitive?: boolean
}

/**
 * Build Nitro-compatible JSON for non-EvlogError throws.
 *
 * Preserves `data` from `createError({ data })` the way Nitro's own handler
 * does, and withholds the message and `data` of sensitive errors in production.
 */
export function buildPlainNitroErrorBody(
  error: Error,
  url: string,
  options: PlainNitroErrorBodyOptions = {},
): Record<string, unknown> {
  const {
    isDev = process.env.NODE_ENV === 'development',
    sensitive = isSensitiveNitroError(error),
  } = options
  const hide = sensitive && !isDev

  const status = extractErrorStatus(error)
  const shortStatus = (error as { statusText?: string }).statusText
    ?? (error as { statusMessage?: string }).statusMessage
  const message = hide ? 'Internal Server Error' : error.message || shortStatus || 'Internal Server Error'
  const { data } = error as { data?: unknown }

  return {
    url,
    status,
    message,
    error: true,
    ...(!hide && data !== undefined && { data }),
  }
}

/** @internal */
export interface NitroErrorHeadersOptions {
  /**
   * Whether to withhold `error.headers`. Defaults to
   * {@link isSensitiveNitroError}; pass it explicitly when the flags it reads
   * have already been cleared (see `suppressNitroDevOverlay`).
   */
  sensitive?: boolean
  /**
   * Error-scoped response headers set by h3/Nitro middleware (such as CORS or
   * Server-Timing) on `event.res.errHeaders`. Always copied, even on sensitive
   * errors.
   */
  errHeaders?: Headers
}

/**
 * Build response headers for a Nitro JSON error response.
 *
 * Mirrors Nitro v3's `createErrorHeaders`: copies `error.headers` only for
 * non-sensitive errors, layers `errHeaders` on top (appending `set-cookie`),
 * removes stale `content-length` and `content-encoding` headers that belong
 * to a different body, and sets `Content-Type: application/json` last.
 *
 * @internal
 * @upstream npm:nitro src/runtime/internal/error/utils.ts#createErrorHeaders
 */
export function buildNitroErrorHeaders(
  error: Error,
  options: NitroErrorHeadersOptions = {},
): Headers {
  const {
    sensitive = isSensitiveNitroError(error),
    errHeaders,
  } = options
  const errorHeaders = sensitive
    ? undefined
    : (error as Error & { headers?: HeadersInit }).headers
  const headers = new Headers(errorHeaders)

  if (errHeaders) {
    for (const [name, value] of errHeaders) {
      if (name === 'set-cookie') {
        headers.append(name, value)
      } else {
        headers.set(name, value)
      }
    }
  }

  headers.delete('content-length')
  headers.delete('content-encoding')
  headers.set('Content-Type', 'application/json')
  return headers
}

/**
 * Build a standard evlog error JSON response body.
 * Used by both v2 and v3 error handlers to ensure consistent shape.
 */
export function serializeEvlogErrorResponse(error: Error, url: string): Record<string, unknown> {
  const status = extractErrorStatus(error)
  const { data } = error as { data?: unknown }
  return {
    url,
    status,
    message: error.message,
    error: true,
    ...(data !== undefined && { data }),
  }
}

