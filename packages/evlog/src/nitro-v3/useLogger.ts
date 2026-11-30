import type { HTTPEvent } from 'nitro/h3'
import type { AuditableLogger } from '../audit'
import type { FieldContext } from '../types'

/**
 * Returns the request logger attached to the given Nitro v3 HTTP event.
 *
 * @param service - Optional service name to override the default service.
 * @throws Error if the logger is not initialized on the event context.
 *
 * @example
 * import { useLogger } from 'evlog/nitro/v3'
 *
 * export default defineHandler((event) => {
 *   const log = useLogger(event)
 *   log.set({ foo: 'bar' })
 * })
 */
export function useLogger<T extends object = Record<string, unknown>>(event: HTTPEvent, service?: string): AuditableLogger<T> {
  const log = getLogger<T>(event)

  if (!log) {
    throw new Error(
      '[evlog] Logger not initialized. Make sure the evlog Nitro module is registered in nitro.config.ts. '
      + 'Example: modules: [evlog({ env: { service: \'my-app\' } })]',
    )
  }

  if (service) {
    log.set({ service } as FieldContext<T>)
  }

  return log
}

/**
 * Returns the request logger attached to the given Nitro v3 HTTP event, or `undefined` when
 * the evlog Nitro module is not registered. Unlike {@link useLogger} it does not throw.
 *
 * @example
 * import { getLogger } from 'evlog/nitro/v3'
 *
 * const log = getLogger(event)
 * log?.set({ cache: { hit: true } })
 */
export function getLogger<T extends object = Record<string, unknown>>(event: HTTPEvent): AuditableLogger<T> | undefined {
  const ctx = event.req.context as Record<string, unknown> | undefined
  return ctx?.log as AuditableLogger<T> | undefined
}
