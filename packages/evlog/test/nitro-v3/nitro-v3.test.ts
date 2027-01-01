import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  build,
  createDevServer,
  createNitro,
  prepare,
} from 'nitro/builder'
import { resolve } from 'pathe'
import { consola } from 'consola'
import { parseError } from '../../src/runtime/utils/parseError'

const rootDir = resolve(__dirname, './fixture')

describe.sequential('Nitro v3 Server with evlog', () => {
  let nitro: Awaited<ReturnType<typeof createNitro>>
  let devServer: ReturnType<typeof createDevServer>
  let server: Awaited<ReturnType<ReturnType<typeof createDevServer>['listen']>>
  let prevEvlogTestLog: string | undefined

  beforeAll(async () => {
    prevEvlogTestLog = process.env.EVLOG_TEST_LOG
    process.env.EVLOG_TEST_LOG = '1'
    nitro = await createNitro({
      dev: true,
      rootDir,
    })
    devServer = createDevServer(nitro)
    server = devServer.listen({})
    await prepare(nitro)
    const reloaded = new Promise<void>((resolve) => {
      nitro.hooks.hook('dev:reload', () => resolve())
    })
    await build(nitro)
    await reloaded
    // srvx binds asynchronously: `server.url` stays undefined until the listener is up.
    await server.ready()
  })

  afterAll(async () => {
    if (prevEvlogTestLog === undefined) delete process.env.EVLOG_TEST_LOG
    else process.env.EVLOG_TEST_LOG = prevEvlogTestLog
    await devServer?.close()
    await nitro?.close()
  })

  it('should be able to get the correct result', async () => {
    const res = await server.fetch(new Request(new URL('/works', server.url)))
    const json = await res.json()

    expect(json).toEqual({ success: true })
  })

  it.sequential('should have displayed the correct log message', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })
    
    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      await server.fetch(new Request(new URL('/works', server.url)))

      // Wait for async logs to be written
      await new Promise(resolve => setTimeout(resolve, 100))

      expect(mockFn).toHaveBeenCalled()
      const logOutput = logs.join('\n')
      
      expect(logOutput).toMatch(/INFO.*GET \/works.*200/)
      expect(logOutput).toContain('payment:')
      expect(logOutput).toContain('method=card')
      expect(logOutput).toContain('status=success')
      expect(logOutput).toContain('cart:')
      expect(logOutput).toContain('id=42')
      expect(logOutput).toContain('items=3')
      expect(logOutput).toContain('total=9999')
      expect(logOutput).toContain('user:')
      expect(logOutput).toContain('id=1')
      expect(logOutput).toContain('plan=pro')
      expect(logOutput).toContain('requestId:')
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('should pass streaming responses through and emit once the body ends', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })

    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      const res = await server.fetch(new Request(new URL('/stream', server.url)))

      expect(res.status).toBe(207)

      // The plugin must not lock, wrap, or replace the streaming body
      const text = await res.text()
      expect(text).toContain('data: one')
      expect(text).toContain('data: two')

      const streamDrains = () => [...logs.join('\n').matchAll(/\[TEST:DRAIN\] (.+)/g)]
        .map(match => JSON.parse(match[1]))
        .filter(drain => drain.requestPath === '/stream')
      await vi.waitFor(() => expect(streamDrains()).toHaveLength(1), { timeout: 1000, interval: 5 })

      expect(streamDrains()[0]).toMatchObject({ status: 207, stream: { kind: 'sse', late: true } })
      expect(logs.join('\n')).not.toContain('called after the wide event was emitted')
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('keeps h3.onDispose stream deferral for content-encoded SSE responses', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })

    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      const res = await server.fetch(new Request(new URL('/stream?encoded=1', server.url)))

      expect(res.status).toBe(207)
      const text = await res.text()
      expect(text).toContain('data: one')
      expect(text).toContain('data: two')

      const streamDrains = () => [...logs.join('\n').matchAll(/\[TEST:DRAIN\] (.+)/g)]
        .map(match => JSON.parse(match[1]))
        .filter(drain => drain.requestPath === '/stream')
      await vi.waitFor(() => expect(streamDrains()).toHaveLength(1), { timeout: 1000, interval: 5 })

      expect(streamDrains()[0]).toMatchObject({ status: 207, stream: { kind: 'sse', late: true } })
      expect(logs.join('\n')).not.toContain('called after the wide event was emitted')
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('elevates returned 5xx responses to level error and leaves 4xx at info', async () => {
    const request = async (status: number) => {
      const id = crypto.randomUUID()
      const res = await server.fetch(new Request(new URL(`/status?status=${status}`, server.url), {
        headers: { 'x-request-id': id },
      }))
      return { id, status: res.status }
    }
    const readCapture = async (id: string) => (await server.fetch(new Request(new URL(`/drain-capture?id=${id}`, server.url)))).json()

    const fail = await request(502)
    expect(fail.status).toBe(502)
    await vi.waitFor(async () => expect((await readCapture(fail.id)).events).toEqual([expect.objectContaining({ path: '/status', status: 502, level: 'error' })]))

    const missing = await request(404)
    expect(missing.status).toBe(404)
    await vi.waitFor(async () => expect((await readCapture(missing.id)).events).toEqual([expect.objectContaining({ path: '/status', status: 404, level: 'info' })]))
  })

  it.sequential('should handle structured errors correctly', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })
    
    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      const res = await server.fetch(new Request(new URL('/throws', server.url)))
      
      expect(res.status).toBe(402)
      
      const json = await res.json()
      const error = parseError(json)
      
      // Verify all error fields are accessible at top level
      expect(error.message).toBe('Payment failed')
      expect(error.status).toBe(402)
      expect(error.why).toBe('Card declined by issuer (insufficient funds)')
      expect(error.fix).toBe('Try a different payment method or contact your bank')
      expect(error.link).toBe('https://docs.example.com/payments/declined')

      // Wait for async logs to be written
      await new Promise(resolve => setTimeout(resolve, 100))

      // Verify error logs include wide context
      expect(mockFn).toHaveBeenCalled()
      const logOutput = logs.join('\n')

      expect(logOutput).toMatch(/ERROR.*GET \/throws.*402/)
      expect(logOutput).toContain('user:')
      expect(logOutput).toContain('id=42')
      expect(logOutput).toContain('plan=enterprise')
      expect(logOutput).toContain('transaction:')
      expect(logOutput).toContain('id=txn_123')
      expect(logOutput).toContain('amount=5000')
      expect(logOutput).toContain('attempt:')
      expect(logOutput).toContain('count=3')
      expect(logOutput).toContain('method=credit_card')
      expect(logOutput).toContain('error:')
      expect(logOutput).toContain('Payment failed')
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('should call evlog:drain hook with safe headers', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })
    
    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      await server.fetch(new Request(new URL('/works', server.url), {
        headers: {
          'Authorization': 'Bearer secret-token',
          'Cookie': 'session=abc123',
          'User-Agent': 'Test Browser',
          'X-Custom-Header': 'custom-value',
        },
      }))

      // Wait for async logs and hooks to be called
      await new Promise(resolve => setTimeout(resolve, 100))

      expect(mockFn).toHaveBeenCalled()
      const logOutput = logs.join('\n')
      
      // Find the drain hook log
      const drainLogMatch = logOutput.match(/\[TEST:DRAIN\] (.+)/)
      expect(drainLogMatch).toBeTruthy()
      
      const drainData = JSON.parse(drainLogMatch![1])
      
      // Verify sensitive headers are filtered out
      expect(drainData.hasAuthHeader).toBe(false)
      expect(drainData.hasCookieHeader).toBe(false)
      
      // Verify safe headers are included
      expect(drainData.hasUserAgent).toBe(true)
      expect(drainData.headerKeys).toContain('user-agent')
      expect(drainData.headerKeys).toContain('x-custom-header')
      
      // Verify sensitive headers are not in the keys
      expect(drainData.headerKeys).not.toContain('authorization')
      expect(drainData.headerKeys).not.toContain('cookie')
      
      // Verify request metadata
      expect(drainData.requestPath).toBe('/works')
      expect(drainData.requestMethod).toBe('GET')
      expect(drainData.eventLevel).toBe('info')
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('should call evlog:enrich hook with correct context', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })
    
    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      await server.fetch(new Request(new URL('/works', server.url)))

      // Wait for async logs and hooks to be called
      await new Promise(resolve => setTimeout(resolve, 100))

      expect(mockFn).toHaveBeenCalled()
      const logOutput = logs.join('\n')
      
      // Find the enrich hook log
      const enrichLogMatch = logOutput.match(/\[TEST:ENRICH\] (.+)/)
      expect(enrichLogMatch).toBeTruthy()
      
      const enrichData = JSON.parse(enrichLogMatch![1])
      
      // Verify enrich hook received the event before enrichment
      expect(enrichData.hasCustomField).toBe(false)
      expect(enrichData.requestPath).toBe('/works')
      expect(enrichData.eventLevel).toBe('info')
      
      // Verify headers were passed to enrich hook
      expect(enrichData.headerKeys).toBeTruthy()
      expect(enrichData.headerKeys.length).toBeGreaterThan(0)
      
      // Verify drain hook received the enriched event
      const drainLogMatch = logOutput.match(/\[TEST:DRAIN\] (.+)/)
      expect(drainLogMatch).toBeTruthy()
      
      const drainData = JSON.parse(drainLogMatch![1])
      
      // Enrichment should be present in drain hook (runs after enrich)
      expect(drainData.hasEnrichment).toBe(true)
      expect(drainData.enrichmentValue).toBe('enriched')
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('should call evlog:emit:keep hook for tail sampling', async () => {
    const logs: any[] = []
    const mockFn = vi.fn((context) => {
      logs.push(String(context))
    })
    
    consola.mockTypes((typeName, type) => mockFn)
    consola.wrapAll()

    try {
      await server.fetch(new Request(new URL('/works', server.url)))

      // Wait for async logs and hooks to be called
      await new Promise(resolve => setTimeout(resolve, 100))

      expect(mockFn).toHaveBeenCalled()
      const logOutput = logs.join('\n')
      
      // Find the sampling hook log
      const samplingLogMatch = logOutput.match(/\[TEST:SAMPLING\] (.+)/)
      expect(samplingLogMatch).toBeTruthy()
      
      const samplingData = JSON.parse(samplingLogMatch![1])
      
      // Verify context is available
      expect(samplingData.contextKeys).toContain('payment')
      expect(samplingData.contextKeys).toContain('cart')
      expect(samplingData.contextKeys).toContain('user')
      expect(samplingData.hasUserInContext).toBe(true)
      
      // Verify request metadata
      expect(samplingData.requestPath).toBe('/works')
      expect(samplingData.requestMethod).toBe('GET')
      expect(samplingData.status).toBe(200)
      expect(samplingData.duration).toBeGreaterThanOrEqual(0)
      
      // Verify sampling decision
      expect(samplingData.initialShouldKeep).toBe(false)
    } finally {
      consola.restoreAll()
    }
  })

  it.sequential('drains only the audit when an excluded route records one and fails', async () => {
    const request = async (path: string) => {
      const id = crypto.randomUUID()
      const res = await server.fetch(new Request(new URL(path, server.url), { headers: { 'x-request-id': id } }))
      return { id, status: res.status }
    }
    const readCapture = async (id: string) => (await server.fetch(new Request(new URL(`/drain-capture?id=${id}`, server.url)))).json()

    // Response hooks finish before the response is returned, so this route can no longer emit.
    const probe = await request('/internal/probe')
    expect(probe.status).toBe(200)
    expect(await readCapture(probe.id)).toEqual({ emits: 0, events: [], errorHooksDone: false })

    const failed = await request('/internal/audit-throws')
    expect(failed.status).toBe(500)
    const settled = await vi.waitFor(async () => {
      const snapshot = await readCapture(failed.id)
      expect(snapshot.errorHooksDone).toBe(true)
      return snapshot
    })
    expect(settled.emits).toBe(0)
    await vi.waitFor(async () => expect((await readCapture(failed.id)).events).toEqual([
      expect.objectContaining({
        level: 'info',
        path: '/internal/audit-throws',
        audit: expect.objectContaining({ action: 'token.revoke', outcome: 'success' }),
      })
    ]))
  })

  it('creates the request logger before an app plugin\'s request hook runs', async () => {
    const res = await server.fetch(new Request(new URL('/request-hook-log', server.url)))

    expect(await res.json()).toEqual({ logInAppRequestHook: true })
  })

  it('keeps a drain another plugin set with initLogger during startup', async () => {
    const res = await server.fetch(new Request(new URL('/global-drain', server.url)))

    expect(await res.json()).toEqual({ tasks: ['cleanup'] })
  })

  it('preserves data and message from a deliberate HTTPError', async () => {
    const res = await server.fetch(new Request(new URL('/throws-h3-data', server.url)))

    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body).toMatchObject({
      status: 500,
      url: '/throws-h3-data',
      error: true,
      message: 'Payment provider rejected the charge',
      data: { orderId: 'ord_1', retryable: true },
    })
    for (const key of ['statusCode', 'statusText', 'statusMessage']) expect(body).not.toHaveProperty(key)
  })

  it('preserves headers from a thrown HTTPError and event.res.errHeaders', async () => {
    const res = await server.fetch(new Request(new URL('/throws-headers', server.url)))

    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('60')
    expect(res.headers.get('access-control-allow-origin')).toBe('https://example.com')
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(await res.json()).toMatchObject({
      status: 429,
      url: '/throws-headers',
      error: true,
      message: 'Too many requests',
    })
  })

  it.each([
    { when: 'an earlier error hook is still running', header: 'x-test-delayed-error', path: '/throws', status: 402, message: 'Payment failed' },
    { when: 'a request hook failed before the handler', header: 'x-test-delayed-error', path: '/throws?earlier-error=1', status: 402, message: 'Payment failed' },
    { when: 'an older error hook resumes during sampling', header: 'x-test-delayed-error', path: '/throws?earlier-error=1&resume-during-keep=1', status: 402, message: 'Payment failed' },
    { when: 'an error is captured during sampling', header: 'x-test-error-during-keep', path: '/error-during-keep', status: 200, message: 'captured during sampling' },
  ])('keeps the error when $when', async ({ header, path, status, message }) => {
    const id = crypto.randomUUID()
    const res = await server.fetch(new Request(new URL(path, server.url), {
      headers: { [header]: id },
    }))
    expect(res.status, await res.clone().text()).toBe(status)
    if (status === 402) expect(parseError(await res.json()).message).toBe(message)

    const result = await vi.waitFor(async () => {
      const response = await server.fetch(new Request(new URL(`/delayed-error-result?id=${id}`, server.url)))
      const snapshot = await response.json()
      expect(snapshot.finished).toBe(true)
      expect(snapshot.events).toHaveLength(1)
      return snapshot
    })

    expect(result.events).toHaveLength(1)
    expect(result.events[0]).toMatchObject({
      level: 'error',
      status,
      error: { message },
    })
    expect(result.warnings.join('\n')).not.toContain('after the wide event was emitted')
  })

  it('runs the request hooks of evlog plugins on success and on error', async () => {
    await server.fetch(new Request(new URL('/works', server.url)))
    await server.fetch(new Request(new URL('/throws', server.url)))

    const finished = await vi.waitFor(async () => {
      const records = await (await server.fetch(new Request(new URL('/finished', server.url)))).json()
      expect(records.some((record: { path: string }) => record.path === '/throws')).toBe(true)
      return records
    })
    expect(finished).toContainEqual({ path: '/works', status: 200, emitted: true, startedFor: '/works' })
    expect(finished).toContainEqual({ path: '/throws', status: 402, emitted: true, error: 'Payment failed', startedFor: '/throws' })
  })
})
