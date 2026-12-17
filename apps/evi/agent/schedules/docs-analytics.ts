import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { environment } from '../lib/environment'
import { maintainerRun } from '../lib/schedule'

const review = maintainerRun(slack, 'Docs analytics', 'Load the reviewing-docs-analytics skill and run the weekly strategy review.')

export default defineSchedule({
  cron: '0 9 * * 1',
  timezone: 'UTC',
  run(args) {
    if (environment() === 'production' && process.env.EVI_DOCS_REVIEW_ENABLED === '1') return review(args)
  },
})
