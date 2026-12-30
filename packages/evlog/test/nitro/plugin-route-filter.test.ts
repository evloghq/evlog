import { describe, expect, it, vi } from 'vitest'
import type { RequestLogger, WideEvent } from '../../src/types'

vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>()
  return { ...actual, getHeaders: vi.fn(() => ({})) }
})

vi.mock('../../src/shared/nitroConfigBridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/shared/nitroConfigBridge')>()
  return {
    ...actual,
    setActiveNitroRuntime: vi.fn(),
    resolveEvlogConfigForNitroPlugin: vi.fn(() => Promise.resolve({ silent: true, exclude: ['/internal/**'] })),
  }
})

import plugin from '../../src/nitro/plugin'

type Handler = (...args: any[]) => unknown

async function boot() {
  const handlers: Record<string, Handler[]> = {}
  const drained: WideEvent[] = []
  await (plugin as unknown as (app: unknown) => Promise<void>)({
    hooks: {
      hook: (name: string, fn: Handler) => (handlers[name] ??= []).push(fn),
      callHook: (name: string, ctx: { event: WideEvent }) => {
        if (name === 'evlog:drain') drained.push(ctx.event)
        return Promise.resolve()
      },
    },
  })
  async function request(path: string, handle: (log: RequestLogger) => void, error?: Error, status?: number) {
    const event = { method: 'POST', path, context: {} as Record<string, unknown>, response: { status: status ?? (error ? 500 : 200) } }
    for (const fn of handlers.request ?? []) await fn(event)
    handle(event.context.log as RequestLogger)
    if (error) {
      for (const fn of handlers.error ?? []) await fn(error, { event })
    }
    for (const fn of handlers.afterResponse ?? []) await fn(event)
  }
  return { request, drained }
}

const audit = { action: 'token.create', actor: { type: 'api' as const, id: 'tok_12' }, target: { type: 'token', id: 'tok_99' } }

describe('nitro plugin route filters', () => {
  it('drains the audit of an excluded route without its request event', async () => {
    const { request, drained } = await boot()
    await request('/internal/tokens', log => log.audit(audit))

    expect(drained).toHaveLength(1)
    expect(drained[0]).toMatchObject({ path: '/internal/tokens', audit: { action: 'token.create', outcome: 'success' } })
    expect(drained[0]).not.toHaveProperty('status')
  })

  it('drains only the audit when an excluded route that recorded one fails', async () => {
    const { request, drained } = await boot()
    await request('/internal/tokens', log => log.audit(audit), new Error('boom'))

    expect(drained).toHaveLength(1)
    expect(drained[0]).toMatchObject({ path: '/internal/tokens', level: 'info', audit: { action: 'token.create' } })
    expect(drained[0]).not.toHaveProperty('error')
  })

  it('emits nothing for an excluded route without an audit', async () => {
    const { request, drained } = await boot()
    await request('/internal/health', log => log.set({ probe: true }))
    await request('/internal/health', () => {}, new Error('boom'))

    expect(drained).toHaveLength(0)
  })

  it('elevates returned 5xx responses to level error and leaves 4xx at info', async () => {
    const { request, drained } = await boot()
    await request('/api/fail', () => {}, undefined, 503)
    await request('/api/missing', () => {}, undefined, 404)

    expect(drained).toHaveLength(2)
    expect(drained[0]).toMatchObject({ path: '/api/fail', status: 503, level: 'error' })
    expect(drained[1]).toMatchObject({ path: '/api/missing', status: 404, level: 'info' })
  })
})
