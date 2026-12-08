import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { maintainerRun } from '../lib/schedule'

export default defineSchedule({
  // The first of the month keeps the report aligned to complete calendar months.
  cron: '0 8 1 * *',
  run: maintainerRun(slack, 'Cost watchdog', 'Load the cost-watchdog skill and run the monthly cost and model review for the last full month: pull the gateway spend by surface and model, flag drift against the previous month, check the current model landscape, and propose per-surface model adjustments (or state clearly there is nothing to improve). Write the report as a Linear document and post the top finding with the link here, unless the skill\'s quiet case applies.'),
})
