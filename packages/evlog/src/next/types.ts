import type { EnvironmentContext, LogLevel, SamplingConfig } from '../types'
import type { BaseEvlogOptions } from '../shared/middleware'

export interface NextEvlogOptions extends BaseEvlogOptions {
  /**
   * Service name for all logged events.
   * @default auto-detected from SERVICE_NAME env or 'app'
   */
  service?: string

  env?: Partial<EnvironmentContext>

  /**
   * @default true in development, false in production
   */
  pretty?: boolean

  /**
   * Enable or disable all logging globally.
   * @default true
   */
  enabled?: boolean

  sampling?: SamplingConfig

  /**
   * Minimum severity for the global `log` API (not request wide events).
   * @default 'debug'
   */
  minLevel?: LogLevel

  /**
   * When pretty is disabled, emit JSON strings (default) or raw objects.
   * @default true
   */
  stringify?: boolean

  /**
   * Suppress built-in console output.
   * Events are still built, sampled, and passed to drains.
   * @default false
   */
  silent?: boolean
}

export interface WithEvlogHandlerOptions {
  /**
   * Operation name recorded on the wide event (e.g. `'order.create'`).
   * Useful for Next.js Server Actions, where there is no HTTP method or path.
   */
  operation?: string
  /**
   * Origin label recorded on the wide event. Defaults to `'server-action'`
   * when `withEvlog` wraps a non-HTTP handler (or when `operation` is set and
   * the first argument is not treated as an HTTP `Request`).
   */
  source?: string
}

export interface EvlogMiddlewareConfig {
  /**
   * Route patterns to include in middleware processing.
   * Supports glob patterns like '/api/**'.
   */
  include?: string[]

  /**
   * Route patterns to exclude from middleware processing.
   * Supports glob patterns like '/_next/**'.
   */
  exclude?: string[]
}
