import { defineInstrumentation } from 'eve/instrumentation'
import { initLogger } from 'evlog'
import { eventDrain } from '../lib/drains'
import { environment } from '../lib/environment'

/**
 * The global logger, for out-of-turn work (`agent/lib/job.ts`). A cron
 * invocation runs no session, so the evlog hook never initialises it there:
 * eve runs `setup` when the process starts, whatever it goes on to handle.
 */
export default defineInstrumentation({
  setup() {
    initLogger({
      env: { service: 'evi', environment: environment() },
      drain: eventDrain('evi_job'),
    })
  },
})
