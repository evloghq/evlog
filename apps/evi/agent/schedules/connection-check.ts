import { defineSchedule } from 'eve/schedules'
import { checkConnections } from '../lib/connection-check'

export default defineSchedule({
  // Before the 07:00 and 08:00 runs, which depend on these connections.
  cron: '0 6 * * *',
  run: ({ appAuth }) => checkConnections(appAuth),
})
