import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { maintainerRun } from '../lib/schedule'

export default defineSchedule({
  cron: '0 8 1,15 * *',
  run: maintainerRun(slack, 'Adapter alignment', 'Load the adapter-alignment skill, pick two adapters the way its first step says, starting from pnpm upstream --json, and compare each against its provider\'s official client at the current published version, both the request it sends and every feature of the provider\'s product that evlog does not use yet. Open ready PRs for mechanical mismatches that clear the full readiness gate, file philosophy mismatches and capability gaps in Linear, move the pins, then request the code owners as reviewers.'),
})
