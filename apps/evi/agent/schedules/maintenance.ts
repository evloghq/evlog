import { defineSchedule } from 'eve/schedules'
import slack from '../channels/slack'
import { maintenancePass } from '../lib/maintenance'
import { maintainerRun } from '../lib/schedule'

export default defineSchedule({
  cron: '0 8 * * 2',
  run: (args) => {
    const { label, task } = maintenancePass(new Date())
    return maintainerRun(slack, label, task)(args)
  },
})
