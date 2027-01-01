import { defineEvlogHook } from 'evlog/eve'
import { eventDrain } from '../lib/drains'

/** `agent/instrumentation/evlog.ts` initialises the global logger these events take their service and environment from. */
export default defineEvlogHook({
  drain: eventDrain('evi_turn'),
  sessionEvent: true,
  subagentEvents: false,
})
