import type { AuditableLogger } from '../../audit'
import type { FieldContext, ServerEvent } from '../../types'

/**
 * Returns the request logger attached to the given server event: an h3 event, or a Nuxt `nuxt/server` event
 * from `defineHandler`. Only `event.context` is read.
 *
 * @param service - Optional service name to override the default service.
 * @throws Error if the logger is not initialized on the event context.
 *
 * @example
 * export default defineEventHandler((event) => {
 *   const log = useLogger(event)
 *   log.set({ foo: 'bar' })
 *   // ...
 * })
 *
 * @example
 * // Override service name for specific routes
 * export default defineEventHandler((event) => {
 *   const log = useLogger(event, 'payment-service')
 *   log.set({ foo: 'bar' })
 *   // ...
 * })
 *
 * @example
 * // Typed fields — must use explicit import for type checking to work
 * import { useLogger } from 'evlog'
 *
 * interface MyFields { user: { id: string; plan: string } }
 * const log = useLogger<MyFields>(event)
 * log.set({ user: { id: '123', plan: 'pro' } }) // OK
 * log.set({ foo: 'bar' })                        // TS error
 */
export function useLogger<T extends object = Record<string, unknown>>(event: Pick<ServerEvent, 'context'>, service?: string): AuditableLogger<T> {
  const log = getLogger<T>(event)

  if (!log) {
    throw new Error(
      '[evlog] Logger not initialized. Make sure the evlog Nitro plugin is registered. '
      + 'If using Nuxt, add "evlog" to your modules.',
    )
  }

  if (service) {
    log.set({ service } as FieldContext<T>)
  }

  return log
}

/**
 * Returns the request logger attached to the given server event, or `undefined` when evlog
 * is not installed on the server. Unlike {@link useLogger} it does not throw, for code that
 * runs with or without evlog, such as a library that enriches the request's wide event when
 * one exists and creates its own logger otherwise.
 *
 * @example
 * const log = getLogger(event)
 * log?.set({ cache: { hit: true } })
 */
export function getLogger<T extends object = Record<string, unknown>>(event: Pick<ServerEvent, 'context'>): AuditableLogger<T> | undefined {
  return event.context.log as AuditableLogger<T> | undefined
}
