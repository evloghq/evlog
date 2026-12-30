import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Elysia } from 'elysia'
import { createError } from '../../src/error'
import { initLogger } from '../../src/logger'
import { evlog, getLogger, useLogger } from '../../src/elysia/index'
import {
  assertDrainCalledWith,
  assertEnrichBeforeDrain,
  assertHttpEventEmitted,
  assertSensitiveHeadersFiltered,
  createPipelineSpies,
  findEventViaDrain,
  waitForDrainCalls,
} from '../helpers/framework'
import { defined, getDrainCallArg } from '../helpers/defined'
import { AUDIT_PATH, EXCLUDED_AUDIT_PATH, describeStandardHttpMatrix, recordMatrixAudits } from '../helpers/frameworkMatrix'
import { createDeferredStream } from '../helpers/stream'

describeStandardHttpMatrix({
  name: 'elysia',
  mount(options) {
    const app = new Elysia()
    app.use(evlog(options))
    app.get('/api/users', () => ({ users: [] }))
    for (const path of [AUDIT_PATH, EXCLUDED_AUDIT_PATH]) {
      app.get(path, async () => {
        await recordMatrixAudits(useLogger())
        return { ok: true }
      })
    }
    return Promise.resolve({
      async fire(req) {
        const res = await app.handle(new Request(`http://localhost${req.path}`, {
          method: req.method || 'GET',
          headers: req.headers,
        }))
        return { status: res.status }
      },
    })
  },
})

function delay(ms = 1) {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}

function request(app: { handle: (req: Request) => Promise<Response> }, path: string, init?: RequestInit) {
  return app.handle(new Request(`http://localhost${path}`, init)).then(async (response) => {
    // using Elysia.afterResponse is scheduled to run
    // after response is sent but not immediately
    await delay()

    return response
  })
}

describe('evlog/elysia', () => {
  beforeEach(() => {
    initLogger({
      env: { service: 'elysia-test' },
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

  it('creates a logger accessible via context', async () => {
    let hasLogger = false

    const app = new Elysia()
      .use(evlog())
      .get('/api/test', ({ log }) => {
        hasLogger = log !== undefined && typeof log.set === 'function'
        return { ok: true }
      })

    await request(app, '/api/test')
    expect(hasLogger).toBe(true)
  })

  it('emits event with correct status when using Elysia.status', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .get('/api/users', ({ status }) => status(422, ({ users: [] })))

    await request(app, '/api/users')
    await waitForDrainCalls(drain)

    const event = assertHttpEventEmitted(drain, {
      path: '/api/users',
      method: 'GET',
      status: 422,
      level: 'info',
    })
    expect(event.duration).toBeDefined()
  })

  it('emits event with the status of a returned Response object', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .post('/api/chat', () => new Response(JSON.stringify({ error: 'rate limited' }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      }))

    const res = await request(app, '/api/chat', { method: 'POST' })
    expect(res.status).toBe(429)
    await waitForDrainCalls(drain)

    assertHttpEventEmitted(drain, {
      path: '/api/chat',
      method: 'POST',
      status: 429,
      level: 'info',
    })
  })

  it('preserves set.status override when returning a status-200 Response', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .post('/api/items', ({ set }) => {
        set.status = 201
        return new Response('created')
      })

    const res = await request(app, '/api/items', { method: 'POST' })
    expect(res.status).toBe(201)
    await waitForDrainCalls(drain)

    assertHttpEventEmitted(drain, {
      path: '/api/items',
      method: 'POST',
      status: 201,
      level: 'info',
    })
  })

  it('accumulates context set by route handler', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .get('/api/users', () => {
        useLogger().set({ user: { id: 'u-1' }, db: { queries: 3 } })
        return { users: [] }
      })

    await request(app, '/api/users')
    await waitForDrainCalls(drain)

    const event = defined(
      findEventViaDrain(drain, e => e.path === '/api/users'),
      'accumulated context event',
    )
    expect(event.user).toEqual({ id: 'u-1' })
    expect(event.db).toEqual({ queries: 3 })
  })

  it('answers 500 for a thrown EvlogError without a status', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .get('/api/turn', () => {
        throw createError({ message: 'Turn could not start', why: 'Agent queue is full' })
      })

    const res = await request(app, '/api/turn')
    await waitForDrainCalls(drain)

    expect(res.status).toBe(500)
    assertHttpEventEmitted(drain, { path: '/api/turn', level: 'error', status: 500 })
  })

  it('logs error context when handler throws', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .get('/api/fail', () => {
        throw new Error('Something broke')
      })

    await request(app, '/api/fail')
    await waitForDrainCalls(drain)

    assertHttpEventEmitted(drain, {
      path: '/api/fail',
      level: 'error',
    })
  })

  it('emits errors with readonly nested context once', async () => {
    const { drain } = createPipelineSpies()
    const internal = Object.defineProperty({}, 'code', {
      value: 'UPSTREAM_TIMEOUT',
      enumerable: true,
      writable: false,
    })
    const app = new Elysia()
      .use(evlog({ drain }))
      .get('/api/fail-readonly', () => {
        throw createError({
          message: 'Upstream request failed',
          internal,
        })
      })

    await request(app, '/api/fail-readonly')
    await waitForDrainCalls(drain)

    const event = assertHttpEventEmitted(drain, {
      path: '/api/fail-readonly',
      level: 'error',
    })
    expect(event.error).toMatchObject({
      internal: { code: 'UPSTREAM_TIMEOUT' },
    })
    expect(drain).toHaveBeenCalledOnce()
  })

  it('captures 404s for unmatched routes', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .get('/api/exists', () => ({ ok: true }))

    await request(app, '/api/does-not-exist')
    await waitForDrainCalls(drain)

    assertHttpEventEmitted(drain, {
      path: '/api/does-not-exist',
      status: 404,
      level: 'error',
    })
  })

  it('skips routes not matching include patterns', async () => {
    const { drain } = createPipelineSpies()

    const app = new Elysia()
      .use(evlog({ include: ['/api/**'], drain }))
      .get('/health', () => ({ ok: true }))

    await request(app, '/health')
    expect(drain).not.toHaveBeenCalled()
  })

  it('logs routes matching include patterns', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ include: ['/api/**'], drain }))
      .get('/api/data', () => {
        useLogger().set({ data: true })
        return { ok: true }
      })

    await request(app, '/api/data')
    await waitForDrainCalls(drain)

    expect(findEventViaDrain(drain, e => e.path === '/api/data')).toBeDefined()
  })

  it('handles POST requests with correct method', async () => {
    const { drain } = createPipelineSpies()
    const app = new Elysia()
      .use(evlog({ drain }))
      .post('/api/checkout', () => ({ ok: true }))

    await request(app, '/api/checkout', { method: 'POST' })
    await waitForDrainCalls(drain)

    assertHttpEventEmitted(drain, { path: '/api/checkout', method: 'POST' })
  })

  it('excludes routes matching exclude patterns', async () => {
    const { drain } = createPipelineSpies()

    const app = new Elysia()
      .use(evlog({ exclude: ['/_internal/**'], drain }))
      .get('/_internal/probe', () => ({ ok: true }))

    await request(app, '/_internal/probe')
    expect(drain).not.toHaveBeenCalled()
  })

  it('runs log.fork() work on excluded routes', async () => {
    let ran = false
    const app = new Elysia()
      .use(evlog({ exclude: ['/_internal/**'] }))
      .get('/_internal/probe', async ({ log }) => {
        await log.fork('probe', () => {
          ran = true
        })
        return { ok: true }
      })

    const response = await request(app, '/_internal/probe')
    expect(response.status).toBe(200)
    expect(ran).toBe(true)
  })

  it('registers unawaited log.fork() work with waitUntil on excluded routes', async () => {
    const waitUntil = vi.fn<(promise: Promise<unknown>) => void>()
    let finished = false
    const app = new Elysia()
      .use(evlog({ exclude: ['/_internal/**'], waitUntil }))
      .get('/_internal/probe', ({ log }) => {
        void log.fork('probe', async () => {
          await delay()
          finished = true
        })
        return { ok: true }
      })

    const response = await request(app, '/_internal/probe')
    expect(response.status).toBe(200)
    expect(waitUntil).toHaveBeenCalledOnce()
    await waitUntil.mock.calls[0]![0]
    expect(finished).toBe(true)
  })

  it('reports log.fork() work that fails on excluded routes', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const app = new Elysia()
        .use(evlog({ exclude: ['/_internal/**'] }))
        .get('/_internal/probe', async ({ log }) => {
          await log.fork('probe', () => {
            throw new Error('probe failed')
          })
          return { ok: true }
        })

      const response = await request(app, '/_internal/probe')
      expect(response.status).toBe(200)
      expect(consoleError).toHaveBeenCalledWith(
        '[evlog] log.fork() work "probe" failed:',
        expect.objectContaining({ message: 'probe failed' }),
      )
    } finally {
      consoleError.mockRestore()
    }
  })

  describe('drain / enrich / keep', () => {
    it('calls drain with emitted event (shared helpers)', async () => {
      const { drain } = createPipelineSpies()

      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/test', () => {
          useLogger().set({ user: { id: 'u-1' } })
          return { ok: true }
        })

      await request(app, '/api/test')

      assertDrainCalledWith(drain, { path: '/api/test', method: 'GET', level: 'info', status: 200 })
      const [[ctx]] = drain.mock.calls
      expect(ctx.headers).toBeDefined()
    })

    it('calls enrich before drain (shared helpers)', async () => {
      const { drain, enrich } = createPipelineSpies()
      enrich.mockImplementation((ctx) => {
        ctx.event.enriched = true
      })

      const app = new Elysia()
        .use(evlog({ enrich, drain }))
        .get('/api/test', () => ({ ok: true }))

      await request(app, '/api/test')

      assertEnrichBeforeDrain(enrich, drain)
      expect(drain.mock.calls[0][0].event.enriched).toBe(true)
    })

    it('enrich receives response status and safe headers', async () => {
      const { enrich } = createPipelineSpies()

      const app = new Elysia()
        .use(evlog({ enrich }))
        .get('/api/test', () => ({ ok: true }))

      await request(app, '/api/test', {
        headers: { 'user-agent': 'test-bot/1.0', 'x-custom': 'value' },
      })

      expect(enrich).toHaveBeenCalledOnce()
      const ctx = defined(enrich.mock.calls[0]?.[0], 'enrich context')
      expect(ctx.response?.status).toBe(200)
      expect(ctx.headers?.['user-agent']).toBe('test-bot/1.0')
      expect(ctx.headers?.['x-custom']).toBe('value')
    })

    it('filters sensitive headers (shared helpers)', async () => {
      const { drain } = createPipelineSpies()

      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/test', () => ({ ok: true }))

      await request(app, '/api/test', {
        headers: {
          'authorization': 'Bearer secret-token',
          'cookie': 'session=abc',
          'x-safe': 'visible',
        },
      })

      const ctx = getDrainCallArg(defined(drain.mock.calls[0], 'drain call'))
      assertSensitiveHeadersFiltered(ctx)
      expect(ctx.headers?.['x-safe']).toBe('visible')
    })

    it('calls keep callback for tail sampling', async () => {
      const { keep, drain } = createPipelineSpies()
      keep.mockImplementation((ctx) => {
        if (ctx.context.important) ctx.shouldKeep = true
      })

      const app = new Elysia()
        .use(evlog({ keep, drain }))
        .get('/api/test', () => {
          useLogger().set({ important: true })
          return { ok: true }
        })

      await request(app, '/api/test')

      expect(keep).toHaveBeenCalledOnce()
      expect(keep.mock.calls[0][0].path).toBe('/api/test')
      expect(drain).toHaveBeenCalledOnce()
    })

    it('calls drain on error responses', async () => {
      const { drain } = createPipelineSpies()

      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/fail', () => {
          throw new Error('something broke')
        })

      await request(app, '/api/fail')

      assertDrainCalledWith(drain, { path: '/api/fail', level: 'error' })
    })

    it('drain error does not break request', async () => {
      const drain = vi.fn(() => {
        throw new Error('drain exploded')
      })

      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/test', () => ({ ok: true }))

      const res = await request(app, '/api/test')
      expect(res.status).toBe(200)
      expect(drain).toHaveBeenCalledOnce()
    })

    it('enrich error does not prevent drain', async () => {
      const { drain } = createPipelineSpies()
      const enrich = vi.fn(() => {
        throw new Error('enrich exploded')
      })

      const app = new Elysia()
        .use(evlog({ enrich, drain }))
        .get('/api/test', () => ({ ok: true }))

      const res = await request(app, '/api/test')
      expect(res.status).toBe(200)
      expect(enrich).toHaveBeenCalledOnce()
      expect(drain).toHaveBeenCalledOnce()
    })

    it('does not call drain/enrich when route is skipped', async () => {
      const { drain, enrich } = createPipelineSpies()

      const app = new Elysia()
        .use(evlog({ include: ['/api/**'], drain, enrich }))
        .get('/health', () => ({ ok: true }))

      await request(app, '/health')

      expect(drain).not.toHaveBeenCalled()
      expect(enrich).not.toHaveBeenCalled()
    })
  })

  describe('useLogger()', () => {
    it('throws outside middleware context', () => {
      expect(() => useLogger()).toThrow('[evlog] useLogger()')
    })

    it('getLogger() returns undefined outside context and the active logger inside', async () => {
      expect(getLogger()).toBeUndefined()
      let inside: unknown
      const app = new Elysia()
        .use(evlog())
        .get('/api/get-logger', ({ log }) => {
          inside = getLogger() === log
          return { ok: true }
        })

      await request(app, '/api/get-logger')
      expect(inside).toBe(true)
      expect(getLogger()).toBeUndefined()
    })

    it('keeps working with logging disabled while a concurrent request ends', async () => {
      initLogger({ enabled: false })
      const gate = Promise.withResolvers<void>()
      const app = new Elysia()
        .use(evlog())
        .get('/slow', async () => {
          await gate.promise
          useLogger().set({ late: true })
          return { ok: true }
        })
        .get('/fast', () => ({ ok: true }))

      const slow = request(app, '/slow')
      await request(app, '/fast')
      gate.resolve()

      expect((await slow).status).toBe(200)
    })

    it('returns same logger as context log', async () => {
      let same = false

      const app = new Elysia()
        .use(evlog())
        .get('/api/test', ({ log }) => {
          const fromUseLogger = useLogger()
          same = fromUseLogger === log
          return { ok: true }
        })

      await request(app, '/api/test')
      expect(same).toBe(true)
    })

    it('works across async boundaries', async () => {
      const { drain } = createPipelineSpies()

      function serviceFunction() {
        useLogger().set({ fromService: true })
      }

      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/test', async () => {
          await serviceFunction()
          return { ok: true }
        })

      await request(app, '/api/test')
      await waitForDrainCalls(drain)

      expect(findEventViaDrain(drain, e => e.fromService === true)).toBeDefined()
    })
  })

  describe('streaming responses', () => {
    it('defers emit until the SSE stream closes and captures mid-stream context (#321)', async () => {
      const { drain } = createPipelineSpies()
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      let closeStream!: () => void
      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/chat', ({ log }) => {
          const { stream, close } = createDeferredStream()
          closeStream = close
          queueMicrotask(() => {
            log.set({ gen_ai: { calls: 1, usage: { total_tokens: 42 } } })
          })
          return new Response(stream, {
            headers: { 'content-type': 'text/event-stream' },
          })
        })

      const res = await app.handle(new Request('http://localhost/api/chat'))
      await delay()
      expect(drain).not.toHaveBeenCalled()

      closeStream()
      await expect(res.text()).resolves.toBe('hello world')
      await vi.waitFor(() => {
        expect(drain).toHaveBeenCalledTimes(1)
      })

      expect(warnSpy.mock.calls.some(([m]) => String(m).includes('Keys dropped: gen_ai'))).toBe(false)
      expect(drain.mock.calls[0]?.[0]?.event?.gen_ai).toEqual({ calls: 1, usage: { total_tokens: 42 } })
    })

    it('still emits immediately for non-streaming responses', async () => {
      const { drain } = createPipelineSpies()
      const app = new Elysia()
        .use(evlog({ drain }))
        .get('/api/plain', () => ({ ok: true }))

      await request(app, '/api/plain')
      await waitForDrainCalls(drain)

      assertHttpEventEmitted(drain, { path: '/api/plain', status: 200 })
    })
  })
})
