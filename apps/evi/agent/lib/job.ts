import type { AuditableLogger } from 'evlog'
import { createRequestLogger } from 'evlog'

interface JobLogger extends AuditableLogger {
  /** Emits the event and resolves once the drains have sent it. Await it: the invocation can end right after the handler. */
  deliver: () => Promise<void>
}

/**
 * Logger for work that runs outside a turn (channel failure handlers, cron
 * handoffs), where `useLogger()` has nothing to bind to. `job` names the work
 * so these events chart apart from turns; the global drain in
 * `agent/instrumentation/evlog.ts` delivers them.
 */
export function jobLogger(job: string, context: Record<string, unknown> = {}): JobLogger {
  const sends: Promise<unknown>[] = []
  const log = createRequestLogger({ waitUntil: send => sends.push(send) })
  log.set({ job, ...context })
  return Object.assign(log, {
    async deliver() {
      log.emit()
      await Promise.all(sends)
    },
  })
}
