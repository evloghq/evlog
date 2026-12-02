import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { maintainerRun } from '../lib/schedule'

export default defineSchedule({
  cron: '0 6 * * 1',
  run: maintainerRun(slack, 'Dependency PRs', 'Load the dependency-prs skill and follow it for every open Renovate pull request.'),
})
