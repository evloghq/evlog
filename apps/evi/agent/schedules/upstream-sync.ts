import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { maintainerRun } from '../lib/schedule'

export default defineSchedule({
  cron: '0 7 * * 4',
  run: maintainerRun(slack, 'Upstream sync', 'Load the upstream-sync skill and check the eve and Vercel Connect ecosystem for features and fixes worth adopting. Renovate opens the version bumps; fix a failing one on its branch, and open ready PRs only for adoptions that clear the full readiness gate, then request the code owners as reviewers.'),
})
