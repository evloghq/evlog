import type { SlackChannel } from 'eve/channels/slack'
import type { ScheduleRunHandler } from 'eve/schedules'
import { jobLogger } from './job'
import { scheduleTarget } from './slack'

/**
 * Run handler delivering a task to the maintainer's Slack channel. Each run
 * gets its own thread and session, rooted at its first post, so runs never
 * share a session and a reply in the thread continues that run alone.
 */
export function maintainerRun(channel: SlackChannel, label: string, task: string): ScheduleRunHandler {
  return ({ to, waitUntil, appAuth }) => {
    const target = scheduleTarget()
    const log = jobLogger('schedule.send', { schedule: label })
    waitUntil(
      to(channel, target)
        // The skills and the board rule branch on scheduled versus asked directly,
        // and app auth alone does not tell the model which one this is.
        .send(`Scheduled run: ${label}. ${task}`, { auth: appAuth })
        .then(
          // A send resolves once the session accepts it, not once the turn
          // runs, so the cron invocation records the handoff either way.
          async (delivery) => {
            log.set({ accepted: true, session: delivery.sessionId })
            await log.deliver()
          },
          async (error) => {
            log.error(error as Error, { accepted: false })
            await log.deliver()
            throw error
          },
        ),
    )
  }
}
