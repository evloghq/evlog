import { afterEach, beforeEach, describe, expect, it, vi, onTestFinished } from 'vitest'
import type { DrainContext } from '../../src/types'
import { EvlogError } from '../../src/error'
import { initLogger } from '../../src/logger'
import { createDrainPipeline } from '../../src/pipeline'
import { globallyRedacted } from '../../src/redact'
import { createMiddlewareLogger } from '../../src/shared/middleware'
import { defined } from '../helpers/defined'
import { createPipelineSpies, waitForDrainCalls } from '../helpers/framework'
import { createDeferredStream } from '../helpers/stream'
import { withFakeTimers } from '../helpers/timers'

describe('createMiddlewareLogger', () => {
  beforeEach(() => {
    initLogger({
      env: { service: 'test-app' },
      pretty: false,
    })
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates a logger with method, path, and requestId', () => {
    const { logger, skipped } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/users',
      requestId: 'req-123',
    })

    expect(skipped).toBe(false)
    const ctx = logger.getContext()
    expect(ctx.method).toBe('GET')
    expect(ctx.path).toBe('/api/users')
    expect(ctx.requestId).toBe('req-123')
  })

  it('generates a requestId when not provided', () => {
    const { logger } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/users',
    })

    const ctx = logger.getContext()
    expect(ctx.requestId).toBeDefined()
    expect(typeof ctx.requestId).toBe('string')
  })

  it('skips when path does not match include patterns', () => {
    const { skipped, logger } = createMiddlewareLogger({
      method: 'GET',
      path: '/health',
      include: ['/api/**'],
    })

    expect(skipped).toBe(true)
    expect(logger.getContext()).toEqual({})
  })

  it('skips when path matches exclude patterns', () => {
    const { skipped } = createMiddlewareLogger({
      method: 'GET',
      path: '/_internal/probe',
      exclude: ['/_internal/**'],
    })

    expect(skipped).toBe(true)
  })

  it('accepts audit calls without emitting when logging is disabled', async () => {
    const { drain } = createPipelineSpies()
    initLogger({ enabled: false, drain, silent: true })
    const { logger, finish, skipped } = createMiddlewareLogger({ method: 'GET', path: '/health' })

    expect(skipped).toBe(true)
    await expect(logger.audit({ action: 'health.read', actor: { type: 'user', id: 'u1' } })).resolves.toBeUndefined()
    await expect(logger.audit.deny('denied', { action: 'health.read', actor: { type: 'user', id: 'u1' } })).resolves.toBeUndefined()
    expect(await finish({ status: 200 })).toBeNull()
    expect(drain).not.toHaveBeenCalled()
  })

  it.each(['excluded', 'not-included'])(
    'records audits but no request event when the route is %s', async (mode) => {
      const { drain, enrich } = createPipelineSpies()
      initLogger({ drain, silent: true })
      const { logger, finish, skipped } = createMiddlewareLogger({
        method: 'POST', path: '/internal/rotate', requestId: 'req_filtered',
        headers: { 'user-agent': 'cron/1' },
        exclude: mode === 'excluded' ? ['/internal/**'] : undefined,
        include: mode === 'not-included' ? ['/api/**'] : undefined,
        routes: { '/internal/**': { service: 'keys' } },
        enrich,
      })

      expect(skipped).toBe(true)
      await logger.audit({ action: 'key.rotate', actor: { type: 'system', id: 'cron' }, tenantId: 'team_1' })
      await logger.audit.deny('expired', { action: 'key.rotate', actor: { type: 'system', id: 'cron' }, tenantId: 'team_2' })
      expect(logger.getContext()).toEqual({})
      expect(await finish({ status: 200 })).toBeNull()

      expect(drain.mock.calls.map(([ctx]) => ctx.event)).toEqual([
        expect.objectContaining({ method: 'POST', path: '/internal/rotate', requestId: 'req_filtered', service: 'keys', audit: expect.objectContaining({ outcome: 'success', tenantId: 'team_1', context: { requestId: 'req_filtered', userAgent: 'cron/1' } }) }),
        expect.objectContaining({ requestId: 'req_filtered', service: 'keys', audit: expect.objectContaining({ outcome: 'denied', reason: 'expired', tenantId: 'team_2' }) }),
      ])
      expect(enrich.mock.calls.map(([ctx]) => ctx.headers?.['user-agent'])).toEqual(['cron/1', 'cron/1'])
    },
  )

  it('records the address and user agent the app passes instead of those in the request headers', async () => {
    const { drain } = createPipelineSpies()
    initLogger({ drain, silent: true, redact: false })
    const { logger } = createMiddlewareLogger({
      method: 'POST', path: '/api/tokens', requestId: 'req_ip',
      headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'cli/1' },
    })

    await logger.audit({ action: 'token.create', actor: { type: 'user', id: 'u1' }, context: { ip: '198.51.100.4' } })
    await logger.audit({ action: 'token.create', actor: { type: 'user', id: 'u1' }, context: { ip: undefined, userAgent: 'cli/2' } })

    expect(drain.mock.calls.map(([ctx]) => ctx.event.audit?.context)).toStrictEqual([
      { requestId: 'req_ip', ip: '198.51.100.4', userAgent: 'cli/1' },
      { requestId: 'req_ip', userAgent: 'cli/2' },
    ])
  })

  it('gives the audits of a filtered request without a request id one shared id', async () => {
    const { drain } = createPipelineSpies()
    initLogger({ drain, silent: true })
    const { logger } = createMiddlewareLogger({ method: 'POST', path: '/internal/rotate', exclude: ['/internal/**'] })

    await logger.audit({ action: 'key.rotate', actor: { type: 'system', id: 'cron' }, tenantId: 'team_1' })
    await logger.audit({ action: 'key.rotate', actor: { type: 'system', id: 'cron' }, tenantId: 'team_2' })

    const [first, second] = drain.mock.calls.map(([ctx]) => ctx.event)
    expect(first?.requestId).toMatch(/^[\da-f]{8}-[\da-f]{4}-/)
    expect(second?.requestId).toBe(first?.requestId)
    expect(second?.audit?.context?.requestId).toBe(first?.requestId)
  })

  it('registers the audit of a filtered route with waitUntil before an async enrich settles', async () => {
    const { drain } = createPipelineSpies()
    initLogger({ drain, silent: true })
    const enrichGate = Promise.withResolvers<void>()
    const waitUntil = vi.fn()
    const { logger } = createMiddlewareLogger({
      method: 'POST', path: '/internal/tokens', exclude: ['/internal/**'],
      enrich: () => enrichGate.promise,
      waitUntil,
    })

    logger.audit({ action: 'token.create', actor: { type: 'user', id: 'u1' } })
    expect(waitUntil).toHaveBeenCalledOnce()
    expect(drain).not.toHaveBeenCalled()

    enrichGate.resolve()
    await defined(waitUntil.mock.calls[0], 'waitUntil registration')[0]
    expect(drain).toHaveBeenCalledOnce()
  })

  it('does not skip when path matches include patterns', () => {
    const { skipped } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/users',
      include: ['/api/**'],
    })

    expect(skipped).toBe(false)
  })

  it('applies route-based service override', () => {
    const { logger } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/auth/login',
      routes: {
        '/api/auth/**': { service: 'auth-service' },
      },
    })

    const ctx = logger.getContext()
    expect(ctx.service).toBe('auth-service')
  })

  it('finish() emits event with status', async () => {
    const { logger, finish } = createMiddlewareLogger({
      method: 'POST',
      path: '/api/checkout',
      requestId: 'req-456',
    })

    logger.set({ cart: { items: 3 } })
    const event = defined(await finish({ status: 200 }), 'finish event')

    expect(event.status).toBe(200)
    expect(event.method).toBe('POST')
    expect(event.path).toBe('/api/checkout')
    expect(event.duration).toBeDefined()
    expect(event.level).toBe('info')
  })

  it('finish() elevates returned 5xx status to error level while leaving 4xx at info', async () => {
    const serverFail = createMiddlewareLogger({ method: 'GET', path: '/api/upstream' })
    const event502 = defined(await serverFail.finish({ status: 502 }), '502 event')
    expect(event502.status).toBe(502)
    expect(event502.level).toBe('error')

    const clientRefusal = createMiddlewareLogger({ method: 'GET', path: '/api/missing' })
    const event404 = defined(await clientRefusal.finish({ status: 404 }), '404 event')
    expect(event404.status).toBe(404)
    expect(event404.level).toBe('info')
  })

  it('finish() respects an explicit log.setLevel() override on returned 5xx responses', async () => {
    const { logger, finish } = createMiddlewareLogger({ method: 'GET', path: '/api/degraded' })
    logger.setLevel('warn')
    const event = defined(await finish({ status: 503 }), '503 event')
    expect(event.status).toBe(503)
    expect(event.level).toBe('warn')
  })

  it('finish() preserves recorded errors after discard() even when setLevel downgrades the level', async () => {
    const { logger, finish } = createMiddlewareLogger({ method: 'GET', path: '/api/discarded-error' })
    logger.discard()
    logger.error(new Error('failure'))
    logger.setLevel('info')

    const event = defined(await finish({ status: 500 }), 'discarded error event')
    expect(event.status).toBe(500)
    expect(event.level).toBe('info')
    expect((event.error as { message: string }).message).toBe('failure')
  })

  it('finish() retains bare returned 5xx responses after discard()', async () => {
    const { logger, finish } = createMiddlewareLogger({ method: 'GET', path: '/api/discarded-5xx' })
    logger.discard()

    const event = defined(await finish({ status: 503 }), 'discarded 5xx event')
    expect(event.status).toBe(503)
    expect(event.level).toBe('error')
  })

  it('finish() with error captures error and sets error status', async () => {
    const { finish } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/fail',
      requestId: 'req-789',
    })

    const error = Object.assign(new Error('Payment failed'), { status: 402 })
    const event = defined(await finish({ error }), 'finish event')

    expect(event.status).toBe(402)
    expect(event.level).toBe('error')
    expect(event.error).toBeDefined()
    expect((event.error as Record<string, unknown>).message).toBe('Payment failed')
  })

  it('finish() with error defaults to status 500', async () => {
    const { finish } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/fail',
    })

    const event = defined(await finish({ error: new Error('crash') }), 'finish event')

    expect(event.status).toBe(500)
  })

  it('finish() calls keep callback for tail sampling', async () => {
    const keep = vi.fn((ctx: { shouldKeep?: boolean }) => {
      ctx.shouldKeep = true
    })

    const { finish } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/important',
      keep,
    })

    await finish({ status: 200 })

    expect(keep).toHaveBeenCalledOnce()
    expect(keep).toHaveBeenCalledWith(expect.objectContaining({
      status: 200,
      path: '/api/important',
      method: 'GET',
      duration: expect.any(Number),
    }))
  })

  describe('tail sampling on error status', () => {
    beforeEach(() => {
      // Head sampling drops every error, so only a tail keep rule can emit one.
      initLogger({
        env: { service: 'test-app' },
        pretty: false,
        sampling: { rates: { error: 0 }, keep: [{ status: 500 }] },
      })
    })

    it('keeps an error with no status the same way as a 500', async () => {
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/job' })

      const event = defined(await finish({ error: new EvlogError({ message: 'Turn could not start' }) }), 'finish event')

      expect(event.status).toBe(500)
      expect(event.error).not.toHaveProperty('status')
    })

    it('keeps a plain Error the same way as a 500', async () => {
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/job' })

      const event = defined(await finish({ error: new Error('boom') }), 'finish event')

      expect(event.status).toBe(500)
    })

    it('drops an error whose explicit status is below the keep threshold', async () => {
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/job' })

      const event = await finish({ error: new EvlogError({ message: 'Not found', status: 404 }) })

      expect(event).toBeNull()
    })
  })

  it('returns noop when logging is disabled', () => {
    initLogger({ enabled: false })

    const { skipped, logger } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/users',
    })

    expect(skipped).toBe(true)
    expect(logger.getContext()).toEqual({})
  })

  it('finish() on skipped logger returns null', async () => {
    const { finish, skipped } = createMiddlewareLogger({
      method: 'GET',
      path: '/health',
      include: ['/api/**'],
    })

    expect(skipped).toBe(true)
    const event = await finish({ status: 200 })
    expect(event).toBeNull()
  })

  it('accumulates context before finish', async () => {
    const { logger, finish } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/users',
    })

    logger.set({ user: { id: 'u-1' } })
    logger.set({ db: { queries: 3 } })

    const event = defined(await finish({ status: 200 }), 'finish event')

    expect((event.user as Record<string, unknown>).id).toBe('u-1')
    expect((event.db as Record<string, unknown>).queries).toBe(3)
  })

  it('finish() includes duration', async () => {
    const { finish } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/slow',
    })

    const event = defined(await finish({ status: 200 }), 'finish event')

    expect(event.duration).toBeDefined()
    expect(typeof event.duration).toBe('string')
    expect(typeof event.durationMs).toBe('number')
  })

  it('finish() with warn level when logger has warnings', async () => {
    const { logger, finish } = createMiddlewareLogger({
      method: 'GET',
      path: '/api/warn',
    })

    logger.warn('Deprecated endpoint')
    const event = defined(await finish({ status: 200 }), 'finish event')

    expect(event.level).toBe('warn')
  })

  describe('built-in drain/enrich pipeline', () => {
    it('calls drain with emitted event and request info', async () => {
      const drain = vi.fn()

      const { logger, finish } = createMiddlewareLogger({
        method: 'POST',
        path: '/api/checkout',
        requestId: 'req-d1',
        headers: { 'user-agent': 'test-bot' },
        drain,
      })

      logger.set({ cart: { total: 99 } })
      await finish({ status: 200 })

      expect(drain).toHaveBeenCalledOnce()
      const [[ctx]] = drain.mock.calls
      expect(ctx.event.path).toBe('/api/checkout')
      expect(ctx.event.cart.total).toBe(99)
      expect(ctx.request).toEqual({ method: 'POST', path: '/api/checkout', requestId: 'req-d1' })
      expect(ctx.headers['user-agent']).toBe('test-bot')
    })

    it('calls enrich before drain and allows event mutation', async () => {
      const callOrder: string[] = []
      const enrich = vi.fn((ctx) => {
        callOrder.push('enrich')
        ctx.event.enriched = true
      })
      const drain = vi.fn((ctx) => {
        callOrder.push('drain')
        expect(ctx.event.enriched).toBe(true)
      })

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        enrich,
        drain,
      })

      await finish({ status: 200 })

      expect(callOrder).toEqual(['enrich', 'drain'])
    })

    it('enrich receives response status and headers', async () => {
      const enrich = vi.fn()

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        headers: { 'x-custom': 'value' },
        enrich,
      })

      await finish({ status: 201 })

      expect(enrich).toHaveBeenCalledOnce()
      const [[ctx]] = enrich.mock.calls
      expect(ctx.response.status).toBe(201)
      expect(ctx.headers['x-custom']).toBe('value')
    })

    it('drain error does not throw', async () => {
      const drain = vi.fn(() => {
        throw new Error('drain exploded')
      })

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        drain,
      })

      await expect(finish({ status: 200 })).resolves.not.toBeNull()
    })

    it('enrich error does not prevent drain', async () => {
      const drain = vi.fn()
      const enrich = vi.fn(() => {
        throw new Error('enrich exploded')
      })

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        enrich,
        drain,
      })

      await finish({ status: 200 })

      expect(drain).toHaveBeenCalledOnce()
    })

    it('falls back to global drain when no middleware drain is set', async () => {
      const globalDrain = vi.fn()
      initLogger({ pretty: false, drain: globalDrain })

      const { logger, finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        requestId: 'req-global',
      })

      logger.set({ action: 'global-drain-test' })
      await finish({ status: 200 })

      expect(globalDrain).toHaveBeenCalledOnce()
      const [[ctx]] = globalDrain.mock.calls
      expect(ctx.event.action).toBe('global-drain-test')
      expect(ctx.request).toEqual({ method: 'GET', path: '/api/test', requestId: 'req-global' })
    })

    it('middleware drain takes precedence over global drain', async () => {
      const globalDrain = vi.fn()
      const middlewareDrain = vi.fn()
      initLogger({ pretty: false, drain: globalDrain })

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        drain: middlewareDrain,
      })

      await finish({ status: 200 })

      expect(middlewareDrain).toHaveBeenCalledOnce()
      expect(globalDrain).not.toHaveBeenCalled()
    })

    it('does not double-drain when both global and middleware drain are set', async () => {
      const globalDrain = vi.fn()
      const middlewareDrain = vi.fn()
      initLogger({ pretty: false, drain: globalDrain })

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        drain: middlewareDrain,
      })

      await finish({ status: 200 })

      expect(middlewareDrain).toHaveBeenCalledOnce()
      expect(globalDrain).not.toHaveBeenCalled()
    })

    it('does not call drain/enrich when route is skipped', async () => {
      const drain = vi.fn()
      const enrich = vi.fn()

      const { finish, skipped } = createMiddlewareLogger({
        method: 'GET',
        path: '/health',
        include: ['/api/**'],
        drain,
        enrich,
      })

      expect(skipped).toBe(true)
      await finish({ status: 200 })

      expect(drain).not.toHaveBeenCalled()
      expect(enrich).not.toHaveBeenCalled()
    })

    it('calls drain on error with correct status', async () => {
      const drain = vi.fn()

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/fail',
        drain,
      })

      const error = Object.assign(new Error('fail'), { status: 422 })
      await finish({ error })

      expect(drain).toHaveBeenCalledOnce()
      const [[ctx]] = drain.mock.calls
      expect(ctx.event.status).toBe(422)
      expect(ctx.event.level).toBe('error')
    })

    it('works with keep + drain + enrich together', async () => {
      const keep = vi.fn((ctx) => {
        ctx.shouldKeep = true
      })
      const enrich = vi.fn((ctx) => {
        ctx.event.region = 'eu'
      })
      const drain = vi.fn()

      const { logger, finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/important',
        keep,
        enrich,
        drain,
      })

      logger.set({ important: true })
      const event = await finish({ status: 200 })

      expect(keep).toHaveBeenCalledOnce()
      expect(enrich).toHaveBeenCalledOnce()
      expect(drain).toHaveBeenCalledOnce()
      expect(event).not.toBeNull()
      expect(drain.mock.calls[0][0].event.region).toBe('eu')
    })
  })

  describe('waitUntil', () => {
    it('registers drain with waitUntil without awaiting drain completion', async () => {
      let drainSettled = false
      const drain = vi.fn(async () => {
        await new Promise(resolve => setTimeout(resolve, 20))
        drainSettled = true
      })
      const waitUntil = vi.fn()

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        drain,
        waitUntil,
      })

      await finish({ status: 200 })

      expect(waitUntil).toHaveBeenCalledOnce()
      expect(drainSettled).toBe(false)

      const [[scheduled]] = waitUntil.mock.calls
      await scheduled
      expect(drain).toHaveBeenCalledOnce()
      expect(drainSettled).toBe(true)
    })

    it('sends a pipeline batch at request end and keeps waitUntil open until it is delivered', async () => {
      vi.stubEnv('VERCEL', '1')

      onTestFinished(() => vi.unstubAllEnvs())
      await withFakeTimers(async () => {
        let accept!: () => void
        const send = vi.fn(() => new Promise<void>((resolve) => {
          accept = resolve
        }))
        const drain = createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 1000 } })(send)
        const waitUntil = vi.fn()

        const { finish } = createMiddlewareLogger({
          method: 'GET',
          path: '/api/test',
          drain,
          waitUntil,
        })

        await finish({ status: 200 })

        expect(waitUntil).toHaveBeenCalledOnce()
        let delivered = false
        void (defined(waitUntil.mock.calls[0], 'waitUntil registration')[0] as Promise<void>).then(() => {
          delivered = true
        })

        await vi.advanceTimersByTimeAsync(0)
        expect(send).toHaveBeenCalledOnce()
        expect(delivered).toBe(false)

        accept()
        await vi.advanceTimersByTimeAsync(0)
        expect(delivered).toBe(true)
        expect(drain.pending).toBe(0)
      })
    })

    it('leaves a pipeline batch to batch.intervalMs on a long-lived server that exposes waitUntil', async () => {
      for (const name of ['VERCEL', 'NETLIFY', 'AWS_LAMBDA_FUNCTION_NAME']) vi.stubEnv(name, '')
      onTestFinished(() => vi.unstubAllEnvs())
      await withFakeTimers(async () => {
        const send = vi.fn().mockResolvedValue(undefined)
        const drain = createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 1000 } })(send)
        const waitUntil = vi.fn()

        const { finish } = createMiddlewareLogger({ method: 'GET', path: '/api/test', drain, waitUntil })
        await finish({ status: 200 })

        let settled = false
        void (defined(waitUntil.mock.calls[0], 'waitUntil registration')[0] as Promise<void>).then(() => {
          settled = true
        })
        await vi.advanceTimersByTimeAsync(999)
        expect(send).not.toHaveBeenCalled()
        expect(settled).toBe(false)

        await vi.advanceTimersByTimeAsync(1)
        expect(send).toHaveBeenCalledOnce()
        expect(settled).toBe(true)
      })
    })

    it('delivers a pipeline batch before finish() resolves on AWS Lambda without waitUntil', async () => {
      for (const name of ['VERCEL', 'NETLIFY']) vi.stubEnv(name, '')
      vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'orders')
      onTestFinished(() => vi.unstubAllEnvs())
      await withFakeTimers(async () => {
        let accept!: () => void
        const send = vi.fn(() => new Promise<void>((resolve) => {
          accept = resolve
        }))
        const drain = createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 5000 } })(send)
        const { finish } = createMiddlewareLogger({ method: 'GET', path: '/api/test', drain })

        let finished = false
        const done = finish({ status: 200 }).then(() => {
          finished = true
        })
        await vi.advanceTimersByTimeAsync(0)
        expect(send).toHaveBeenCalledOnce()
        expect(finished).toBe(false)

        accept()
        await done
        expect(drain.pending).toBe(0)
      })
    })

    it('does not wait for a pipeline batch without waitUntil on a long-lived server', async () => {
      for (const name of ['VERCEL', 'NETLIFY', 'AWS_LAMBDA_FUNCTION_NAME']) vi.stubEnv(name, '')
      onTestFinished(() => vi.unstubAllEnvs())
      await withFakeTimers(async () => {
        const send = vi.fn().mockResolvedValue(undefined)
        const drain = createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 5000 } })(send)
        const { finish } = createMiddlewareLogger({ method: 'GET', path: '/api/test', drain })

        await finish({ status: 200 })
        expect(send).not.toHaveBeenCalled()
        expect(drain.pending).toBe(1)
        await drain.flush()
      })
    })

    it('still awaits enrich before registering waitUntil drain', async () => {
      let enrichDone = false
      const enrich = vi.fn(async () => {
        await new Promise(resolve => setTimeout(resolve, 5))
        enrichDone = true
      })
      const drain = vi.fn()
      const waitUntil = vi.fn()

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        enrich,
        drain,
        waitUntil,
      })

      await finish({ status: 200 })

      expect(enrichDone).toBe(true)
      expect(waitUntil).toHaveBeenCalledOnce()
      const [[scheduled]] = waitUntil.mock.calls
      await scheduled
      expect(drain).toHaveBeenCalledOnce()
    })

    it('awaits drain when waitUntil is not provided', async () => {
      let drainSettled = false
      const drain = vi.fn(async () => {
        await new Promise(resolve => setTimeout(resolve, 5))
        drainSettled = true
      })

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        drain,
      })

      await finish({ status: 200 })

      expect(drainSettled).toBe(true)
      expect(drain).toHaveBeenCalledOnce()
    })

    it('registers a streamed response with waitUntil before the body completes', async () => {
      const drain = vi.fn()
      const waitUntil = vi.fn()

      const { finishResponse } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/stream',
        drain,
        waitUntil,
      })

      const { stream, close } = createDeferredStream()
      const response = await finishResponse(
        new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
      )

      expect(waitUntil).toHaveBeenCalledOnce()
      expect(drain).not.toHaveBeenCalled()

      close()
      await response.text()
      const [[scheduled]] = waitUntil.mock.calls
      await scheduled

      expect(waitUntil).toHaveBeenCalledOnce()
      expect(drain).toHaveBeenCalledOnce()
    })

    it('preserves this binding when calling waitUntil', async () => {
      const host = {
        waitUntil(promise: Promise<unknown>) {
          void promise
        },
      }
      const waitUntilSpy = vi.spyOn(host, 'waitUntil')
      const drain = vi.fn()

      const { finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/test',
        drain,
        waitUntil: host.waitUntil.bind(host),
      })

      await expect(finish({ status: 200 })).resolves.not.toThrow()
      expect(waitUntilSpy).toHaveBeenCalledOnce()
    })
  })

  describe('redact', () => {
    it('skips middleware redaction when initLogger already redacted the event', async () => {
      const { drain } = createPipelineSpies()
      initLogger({
        env: { service: 'test-app' },
        pretty: false,
        silent: true,
        redact: { builtins: ['email'] },
        drain,
      })

      const { logger, finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/users',
        redact: { builtins: ['email'] },
      })
      logger.set({ contact: 'alice@example.com' })
      const event = defined(await finish({ status: 200 }), 'emitted event')

      expect(event.contact).toBe('a***@***.com')
      expect(Reflect.has(event, globallyRedacted)).toBe(true)
      await waitForDrainCalls(drain)
      expect(drain.mock.calls[0]![0].event.contact).toBe('a***@***.com')
    })
  })

  describe('tail sampling hooks', () => {
    it('measures durationMs before keep hooks run', async () => {
      await withFakeTimers(async () => {
        const { logger, finish } = createMiddlewareLogger({
          method: 'GET',
          path: '/api/users',
          plugins: [
            {
              name: 'slow-keep',
              async keep(ctx) {
                await new Promise(resolve => setTimeout(resolve, 250))
                ctx.shouldKeep = true
              },
            }
          ],
        })
        logger.set({ user: { id: 'u1' } })
        vi.advanceTimersByTime(40)

        const pending = finish({ status: 200 })
        await vi.advanceTimersByTimeAsync(250)
        const event = defined(await pending, 'emitted event')

        expect(event.durationMs).toBe(40)
      })
    })

    it('hands keep hooks the duration the caller passes to finish()', async () => {
      const keep = vi.fn()
      const { finish } = createMiddlewareLogger({ method: 'EVE', path: '/turns', keep })

      const event = defined(await finish({ status: 200, durationMs: 1500 }), 'emitted event')

      expect(event.durationMs).toBe(1500)
      expect(event.duration).toBe('1.50s')
      expect(keep.mock.calls[0]![0].duration).toBe(1500)
    })
  })

  describe('console output', () => {
    it('writes the event to stdout after enrichers ran', async () => {
      const { logger, finish } = createMiddlewareLogger({
        method: 'GET',
        path: '/api/users',
        plugins: [
          {
            name: 'geo',
            enrich({ event }) {
              event.geo = { country: 'FR' }
            },
          },
        ],
      })
      logger.set({ user: { id: 'u1' } })

      await finish({ status: 200 })

      const printed = vi.mocked(console.info).mock.calls.map(call => String(call[0]))
      const line = printed.find(text => text.includes('"path":"/api/users"'))
      expect(line).toBeDefined()
      expect(JSON.parse(defined(line, 'stdout line'))).toMatchObject({ geo: { country: 'FR' } })
    })

    it('still writes the event when nothing enriches or drains it', async () => {
      const { finish } = createMiddlewareLogger({ method: 'GET', path: '/api/plain' })

      await finish({ status: 200 })

      const printed = vi.mocked(console.info).mock.calls.map(call => String(call[0]))
      expect(printed.some(text => text.includes('"path":"/api/plain"'))).toBe(true)
    })
  })

  describe('error normalization in finish()', () => {
    it.each([
      ['0', 0, '0'],
      ['empty string', '', ''],
      ['null', null, 'null'],
      ['false', false, 'false'],
      ['undefined with error key present', undefined, 'undefined'],
    ])('records a falsy thrown value (%s) as an error event', async (_label, thrown, expectedMessage) => {
      const { drain } = createPipelineSpies()
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/falsy', drain })

      const event = defined(await finish({ error: thrown }), 'emitted event')

      expect(event.level).toBe('error')
      expect(event.status).toBe(500)
      expect(event.error).toMatchObject({ message: expectedMessage })
    })

    it('preserves status and structured fields on a thrown error-like object', async () => {
      const { drain } = createPipelineSpies()
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/error-like', drain })

      const event = defined(
        await finish({ error: { message: 'Out of stock', status: 409, why: 'No units left' } }),
        'emitted event',
      )

      expect(event.level).toBe('error')
      expect(event.status).toBe(409)
      expect(event.error).toMatchObject({ message: 'Out of stock', why: 'No units left' })
    })

    it('handles a null-prototype object and a function with throwing Symbol.toPrimitive', async () => {
      const { drain } = createPipelineSpies()
      const bare = Object.assign(Object.create(null), { status: 410 })
      const bareFinish = createMiddlewareLogger({ method: 'POST', path: '/api/bare', drain }).finish
      const bareEvent = defined(await bareFinish({ error: bare }), 'bare event')
      expect(bareEvent).toMatchObject({ level: 'error', status: 410 })

      const throwingFn = Object.assign(() => {}, {
        [Symbol.toPrimitive]() {
          throw new Error('no primitive')
        },
      })
      const fnFinish = createMiddlewareLogger({ method: 'POST', path: '/api/fn', drain }).finish
      const fnEvent = defined(await fnFinish({ error: throwingFn }), 'fn event')
      expect(fnEvent).toMatchObject({ level: 'error', status: 500 })
      expect(fnEvent.error).toBeDefined()
    })

    it('does not throw in development when a thrown error-like object has a non-string stack', async () => {
      const { drain } = createPipelineSpies()
      initLogger({ env: { service: 'test-app', environment: 'development' }, pretty: false, drain })
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/bad-stack', drain })

      const event = defined(await finish({ error: { message: 'failed', stack: [] } }), 'emitted event')

      expect(event.level).toBe('error')
      expect(event.status).toBe(500)
      expect(event.error).toMatchObject({ message: 'failed' })
      expect((event.error as Record<string, unknown>).stack).toBeUndefined()
    })

    it('preserves diagnostics for thrown arrays and non-error objects without error fields', async () => {
      const { drain } = createPipelineSpies()
      const arrayFinish = createMiddlewareLogger({ method: 'POST', path: '/api/array', drain }).finish
      const arrayEvent = defined(await arrayFinish({ error: ['database offline'] }), 'array event')
      expect(arrayEvent).toMatchObject({ level: 'error', status: 500, error: { message: 'database offline' } })

      const plainFinish = createMiddlewareLogger({ method: 'POST', path: '/api/plain-obj', drain }).finish
      const plainEvent = defined(await plainFinish({ error: { reason: 'upstream timeout' } }), 'plain event')
      expect(plainEvent).toMatchObject({ level: 'error', status: 500, error: { message: '{"reason":"upstream timeout"}' } })

      const circular: Record<string, unknown> = Object.create(null)
      circular.self = circular
      const circularFinish = createMiddlewareLogger({ method: 'POST', path: '/api/circular', drain }).finish
      const circularEvent = defined(await circularFinish({ error: circular }), 'circular event')
      expect(circularEvent).toMatchObject({ level: 'error', status: 500, error: { message: '[Unserializable error]' } })
    })

    it('tolerate a thrown error-like object with a Symbol status without throwing', async () => {
      const { drain } = createPipelineSpies()
      const { finish } = createMiddlewareLogger({ method: 'POST', path: '/api/symbol-status', drain })

      const event = defined(await finish({ error: { message: 'bad', status: Symbol('bad') } }), 'symbol event')

      expect(event).toMatchObject({ level: 'error', status: 500, error: { message: 'bad' } })
    })

    it('does not record an error when finish() is called without an error key', async () => {
      const { finish } = createMiddlewareLogger({ method: 'GET', path: '/api/ok' })

      const event = defined(await finish({ status: 200 }), 'emitted event')

      expect(event.level).toBe('info')
      expect(event.status).toBe(200)
      expect(event.error).toBeUndefined()
    })
  })
})
