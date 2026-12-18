import { H3 } from 'nitro/h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { initLogger } from '../../src/logger'

const callHook = vi.fn().mockResolvedValue(undefined)

vi.mock('nitro/app', () => ({
  useNitroHooks: () => ({ callHook }),
}))

const { default: ingest } = await import('../../src/runtime/server/routes/_evlog/ingest.post')
const { default: streamInfo } = await import('../../src/runtime/server/routes/_evlog/stream-info.get')

const app = new H3()
  .post('/api/_evlog/ingest', ingest)
  .get('/api/_evlog/stream-info', streamInfo)

function send(headers: Record<string, string>, body: unknown) {
  return app.fetch(new Request('http://localhost/api/_evlog/ingest?x=1', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }))
}

describe('nuxt routes on Nitro v3', () => {
  beforeEach(() => {
    callHook.mockReset().mockResolvedValue(undefined)
    vi.spyOn(console, 'info').mockImplementation(() => {})
    initLogger({ pretty: false })
  })

  it('ingests a same-origin client event through the Nitro hooks', async () => {
    const res = await send(
      { origin: 'http://localhost', authorization: 'Bearer secret' },
      { timestamp: '2026-12-18T10:00:00.000Z', level: 'warn', message: 'hi', service: 'spoofed' },
    )

    expect(res.status).toBe(204)
    expect(callHook.mock.calls.map(([name]) => name)).toEqual(['evlog:enrich', 'evlog:drain'])
    const [, [, drainCtx]] = callHook.mock.calls
    expect(drainCtx.request).toEqual({ method: 'POST', path: '/api/_evlog/ingest?x=1' })
    expect(drainCtx.event).toMatchObject({ level: 'warn', message: 'hi', source: 'client' })
    expect(drainCtx.event.service).not.toBe('spoofed')
    expect(drainCtx.headers).not.toHaveProperty('authorization')
  })

  it('awaits the drain before answering when the runtime has no waitUntil', async () => {
    let drained = false
    callHook.mockImplementation(async (name: string) => {
      if (name !== 'evlog:drain') return
      await new Promise(resolve => setTimeout(resolve, 20))
      drained = true
    })

    const res = await send({ origin: 'http://localhost' }, { timestamp: '2026-12-18T10:00:00.000Z', level: 'info' })

    expect(res.status).toBe(204)
    expect(drained).toBe(true)
  })

  it('answers the status the payload check fails with', async () => {
    const valid = { timestamp: '2026-12-18T10:00:00.000Z', level: 'info' }
    expect((await send({ origin: 'https://evil.com' }, valid)).status).toBe(403)
    expect((await send({ origin: 'http://localhost' }, { ...valid, level: 'loud' })).status).toBe(400)
    expect((await send({ origin: 'http://localhost' }, { ...valid, pad: 'x'.repeat(40_000) })).status).toBe(413)
    expect(callHook).not.toHaveBeenCalled()
  })

  it('lets only loopback origins read the stream URL', async () => {
    const get = (origin: string) => app.fetch(new Request('http://localhost:3000/api/_evlog/stream-info', { headers: { origin } }))

    const local = await get('http://localhost:3001')
    expect(local.headers.get('access-control-allow-origin')).toBe('http://localhost:3001')
    expect(local.headers.get('cache-control')).toBe('no-store')
    expect(await local.json()).toHaveProperty('url')

    expect((await get('https://evil.com')).headers.get('access-control-allow-origin')).toBeNull()
  })
})
