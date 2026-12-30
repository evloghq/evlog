/**
 * evlog Toolkit — building blocks for custom adapters, enrichers, plugins,
 * and framework integrations.
 *
 * @see https://evlog.dev/extend/custom-framework
 */

export {
  isStreamingResponse,
  shouldDeferEmitForResponse,
  bindStreamingResponseLifecycle,
  type StreamCompleteMeta,
} from './streamResponse'
export * from './chunk'
export * from './compose'
export * from './config'
export * from './define'
export * from './drain'
export * from './enricher'
export { onErrorCreated } from './error-created'
export { getRedactConfig, isLoggerInitialized, isLoggerLocked } from '../logger'
export { redactEvent, resolveRedactConfig } from '../redact'
export * from './errors'
export * from './event'
export * from './fork'
export * from './headers'
export * from './http'
export * from './integration'
export { createMiddlewareLogger, pickBaseEvlogOptions, resolveMiddlewarePluginRunner, runEnrichAndDrain, type BaseEvlogOptions, type MiddlewareLoggerOptions, type MiddlewareLoggerResult } from './middleware'
export { bindNodeResponseLifecycle } from './nodeResponse'
export * from './plugin'
export * from './program-status'
export * from './routes'
export * from './severity'
export { deliverPendingDrains, detectServerlessPlatform, flushPendingDrains } from './shutdown'
export * from './trace-context'
