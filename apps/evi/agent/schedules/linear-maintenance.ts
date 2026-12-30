import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { maintainerRun } from '../lib/schedule'

export default defineSchedule({
  cron: '0 8 1 * *',
  run: maintainerRun(slack, 'Linear maintenance', 'Load the linear-maintenance skill and run the pass over the evlog team Linear backlog: apply the mechanically verifiable fixes for project, priority and label drift, close anything provably shipped, and surface the rest as decisions. Deliver one report as a Linear document with the applied fixes and the open decisions, and post one line per artifact to the thread, unless the pass is quiet: then follow the skill\'s quiet case.'),
})
