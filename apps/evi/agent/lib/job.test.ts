import { initLogger, type WideEvent } from 'evlog'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jobLogger } from './job'

const drain = vi.fn<(ctx: { event: WideEvent }) => void>()

beforeEach(() => {
  drain.mockClear()
  initLogger({ silent: true, drain })
})

describe('jobLogger', () => {
  it('names the job and carries the given context into the emitted event', () => {
    const log = jobLogger('schedule.send', { schedule: 'nightly' })

    log.set({ accepted: true })
    log.emit()

    expect(drain).toHaveBeenCalledTimes(1)
    expect(drain.mock.calls[0]![0].event).toMatchObject({
      job: 'schedule.send',
      schedule: 'nightly',
      accepted: true,
    })
  })

  it('emits a job event with only the job name when no context is given', () => {
    const log = jobLogger('github.escalate')

    log.emit()

    const [[{ event }]] = drain.mock.calls as [[{ event: WideEvent }]]
    expect(event).toMatchObject({ job: 'github.escalate' })
    expect(event).not.toHaveProperty('schedule')
  })

  it('keeps the context of each logger separate', () => {
    const first = jobLogger('schedule.send', { schedule: 'nightly' })
    const second = jobLogger('schedule.send', { schedule: 'weekly' })

    first.emit()
    second.emit()

    expect(drain.mock.calls.map(([ctx]) => ctx.event.schedule)).toEqual(['nightly', 'weekly'])
  })
})

describe('a job in a process that has run no turn', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('reaches PostHog before the invocation ends', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('POSTHOG_API_KEY', 'phc_test')
    const sent: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      await new Promise(resolve => setTimeout(resolve, 20))
      sent.push(String(init.body))
      return new Response('{}')
    })
    const { default: instrumentation } = await import('../instrumentation/evlog')
    await instrumentation.setup!({ agentName: 'evi', environment: 'production', frameworkVersion: '1.33.0' })

    await jobLogger('schedule.send', { schedule: 'nightly' }).deliver()

    expect(sent).toHaveLength(1)
    expect(JSON.parse(sent[0]!).batch).toMatchObject([{ event: 'evi_job', properties: { job: 'schedule.send', schedule: 'nightly', service: 'evi', environment: 'production' } },])
  })
})
