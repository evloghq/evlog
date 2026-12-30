import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWithEvlog } from '../../src/next/handler'
import { evlogStorage, useLogger } from '../../src/next/storage'
import { initLogger } from '../../src/logger'
import { createError } from '../../src/error'
import type { WideEvent } from '../../src/types'
import { defined } from '../helpers/defined'
import { createDeferredStream } from '../helpers/stream'
import { AUDIT_PATH, EXCLUDED_AUDIT_PATH, describeStandardHttpMatrix, recordMatrixAudits } from '../helpers/frameworkMatrix'

// Mock next/server to prevent import errors
vi.mock('next/server', () => ({
  after: undefined,
}))

describe('withEvlog', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('wraps a handler and provides a logger via AsyncLocalStorage', async () => {
    const withEvlog = createWithEvlog({ pretty: false })
    let loggerAvailable = false

    const handler = withEvlog((request: Request) => {
      const store = evlogStorage.getStore()
      loggerAvailable = store !== undefined
      return new Response('ok')
    })

    const request = new Request('http://localhost/api/test', { method: 'POST' })
    await handler(request)

    expect(loggerAvailable).toBe(true)
  })

  it('captures request method and path from Request object', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const handler = withEvlog((_request: Request) => {
      return new Response('ok')
    })

    const request = new Request('http://localhost/api/checkout', { method: 'POST' })
    await handler(request)

    expect(consoleSpy).toHaveBeenCalled()
    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.method).toBe('POST')
    expect(parsed.path).toBe('/api/checkout')
    expect(parsed.status).toBe(200)
  })

  it('captures response status from Response object', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      return new Response('created', { status: 201 })
    })

    const request = new Request('http://localhost/api/items', { method: 'POST' })
    await handler(request)

    expect(consoleSpy).toHaveBeenCalled()
    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.status).toBe(201)
  })

  it('allows setting context via the logger', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      const logger = evlogStorage.getStore()!
      logger.set({ user: { id: '123', plan: 'enterprise' } })
      logger.set({ cart: { items: 5 } })
      return new Response('ok')
    })

    const request = new Request('http://localhost/api/checkout', { method: 'POST' })
    await handler(request)

    expect(consoleSpy).toHaveBeenCalled()
    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.user).toEqual({ id: '123', plan: 'enterprise' })
    expect(parsed.cart).toEqual({ items: 5 })
  })

  it('returns a structured JSON response for a thrown EvlogError', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      throw createError({
        message: 'Payment failed',
        status: 402,
        why: 'Card declined by issuer',
        data: { orderId: 'ord_1', retryable: true },
      })
    })

    const response = await handler(new Request('http://localhost/api/checkout', { method: 'POST' }))

    expect(response.status).toBe(402)
    expect(await response.json()).toMatchObject({
      message: 'Payment failed',
      status: 402,
      data: { why: 'Card declined by issuer', orderId: 'ord_1', retryable: true },
    })
  })

  it('answers 500 for a thrown EvlogError that has no status', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      throw createError({ message: 'Turn could not start', why: 'Agent queue is full' })
    })

    const response = await handler(new Request('http://localhost/api/turn', { method: 'POST' }))

    expect(response.status).toBe(500)
    const body = await response.json()
    expect(body).toMatchObject({ message: 'Turn could not start', data: { why: 'Agent queue is full' } })
    expect(body).not.toHaveProperty('status')
  })

  it('keeps the cause of a thrown EvlogError in the event and out of the response', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const handler = withEvlog((_: Request) => {
      throw createError({
        message: 'Could not save your photo',
        status: 503,
        cause: new Error('connect ECONNREFUSED 10.0.0.12:5432'),
      })
    })

    const response = await handler(new Request('http://localhost/api/photo', { method: 'POST' }))

    expect(await response.json()).toEqual({ name: 'EvlogError', message: 'Could not save your photo', status: 503 })
    expect(drainMock.mock.calls[0]?.[0].event.error.cause).toMatchObject({ message: 'connect ECONNREFUSED 10.0.0.12:5432' })
  })

  it('captures errors and re-throws them', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      throw new Error('Something broke')
    })

    const request = new Request('http://localhost/api/test', { method: 'GET' })

    await expect(handler(request)).rejects.toThrow('Something broke')

    expect(consoleErrorSpy).toHaveBeenCalled()
    const [[output]] = consoleErrorSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.level).toBe('error')
    expect(parsed.error.message).toBe('Something broke')
    expect(parsed.status).toBe(500)
  })

  it('extracts error status from error object', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      const error = new Error('Not found') as Error & { status: number }
      error.status = 404
      throw error
    })

    const request = new Request('http://localhost/api/test', { method: 'GET' })
    await expect(handler(request)).rejects.toThrow('Not found')

    const [[output]] = consoleErrorSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.status).toBe(404)
  })

  it('rethrows redirect() navigation signals without logging a phantom error (#436)', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const redirectError = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;replace;/foo;307;',
    })
    const handler = withEvlog((_: Request) => {
      throw redirectError
    })

    const request = new Request('http://localhost/go', { method: 'GET' })
    await expect(handler(request)).rejects.toBe(redirectError)

    expect(consoleErrorSpy).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
    expect(drainMock).not.toHaveBeenCalled()
  })

  it('rethrows notFound() navigation signals without logging a phantom error (#436)', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const notFoundError = Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK'), {
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    })
    const handler = withEvlog((_: Request) => {
      throw notFoundError
    })

    const request = new Request('http://localhost/missing', { method: 'GET' })
    await expect(handler(request)).rejects.toBe(notFoundError)

    expect(consoleErrorSpy).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
    expect(drainMock).not.toHaveBeenCalled()
  })

  it('rethrows forbidden() navigation signals without logging a phantom error (#436)', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const forbiddenError = Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK'), {
      digest: 'NEXT_HTTP_ERROR_FALLBACK;403',
    })
    const handler = withEvlog((_: Request) => {
      throw forbiddenError
    })

    const request = new Request('http://localhost/admin', { method: 'GET' })
    await expect(handler(request)).rejects.toBe(forbiddenError)

    expect(consoleErrorSpy).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
    expect(drainMock).not.toHaveBeenCalled()
  })

  it('rethrows unauthorized() navigation signals without logging a phantom error (#436)', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const unauthorizedError = Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK'), {
      digest: 'NEXT_HTTP_ERROR_FALLBACK;401',
    })
    const handler = withEvlog((_: Request) => {
      throw unauthorizedError
    })

    const request = new Request('http://localhost/account', { method: 'GET' })
    await expect(handler(request)).rejects.toBe(unauthorizedError)

    expect(consoleErrorSpy).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
    expect(drainMock).not.toHaveBeenCalled()
  })

  it('rethrows a navigation signal wrapped in error.cause without logging (#436)', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const redirectError = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;replace;/foo;307;',
    })
    // Some frameworks/middleware wrap the original error — unstable_rethrow unwraps
    // `.cause` and rethrows the inner signal, not the outer wrapper.
    const wrapper = new Error('wrapped', { cause: redirectError })
    const handler = withEvlog((_: Request) => {
      throw wrapper
    })

    const request = new Request('http://localhost/go', { method: 'GET' })
    await expect(handler(request)).rejects.toBe(redirectError)

    expect(consoleErrorSpy).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
    expect(drainMock).not.toHaveBeenCalled()
  })

  it('still logs a real error whose message happens to mention NEXT_REDIRECT (#436)', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      // No `digest` set — unstable_rethrow must not treat this as a navigation signal.
      throw new Error('something about NEXT_REDIRECT went wrong')
    })

    const request = new Request('http://localhost/api/test', { method: 'GET' })
    await expect(handler(request)).rejects.toThrow('something about NEXT_REDIRECT went wrong')

    expect(consoleErrorSpy).toHaveBeenCalled()
    const [[output]] = consoleErrorSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.level).toBe('error')
    expect(parsed.status).toBe(500)
  })

  it('calls drain callback with emitted event', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const handler = withEvlog((_: Request) => {
      return new Response('ok')
    })

    const request = new Request('http://localhost/api/test', { method: 'GET' })
    await handler(request)

    expect(drainMock).toHaveBeenCalledTimes(1)
    const [[drainCtx]] = drainMock.mock.calls
    expect(drainCtx.event).toBeDefined()
    expect(drainCtx.event.level).toBe('info')
    expect(drainCtx.request.method).toBe('GET')
    expect(drainCtx.request.path).toBe('/api/test')
  })

  it('applies createEvlog redact.paths to the main request event (#408)', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      redact: {
        builtins: false,
        paths: ['secret'],
      },
      drain: drainMock,
    })

    const handler = withEvlog((_: Request) => {
      const logger = defined(evlogStorage.getStore(), 'request logger')
      logger.set({ secret: 'must-not-leak' })
      return new Response('ok')
    })

    await handler(new Request('http://localhost/api/redaction', { method: 'POST' }))

    expect(drainMock).toHaveBeenCalledTimes(1)
    const [[drainCtx]] = drainMock.mock.calls
    expect(drainCtx.event.secret).toBe('[REDACTED]')

    expect(consoleSpy).toHaveBeenCalled()
    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.secret).toBe('[REDACTED]')
  })

  it('calls enrich callback before drain', async () => {
    const callOrder: string[] = []
    const withEvlog = createWithEvlog({
      pretty: false,
      enrich: (ctx) => {
        callOrder.push('enrich')
        ctx.event.enriched = true
      },
      drain: (ctx) => {
        callOrder.push('drain')
        expect(ctx.event.enriched).toBe(true)
      },
    })

    const handler = withEvlog((_: Request) => new Response('ok'))
    const request = new Request('http://localhost/api/test', { method: 'GET' })
    await handler(request)

    expect(callOrder).toEqual(['enrich', 'drain'])
  })

  it('skips logging for excluded routes', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      exclude: ['/_next/**', '/api/health'],
      drain: drainMock,
    })

    const handler = withEvlog((_: Request) => new Response('ok'))

    await handler(new Request('http://localhost/api/health', { method: 'GET' }))
    expect(drainMock).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
  })

  it('applies route-based service name', async () => {
    const withEvlog = createWithEvlog({
      pretty: false,
      routes: {
        '/api/auth/**': { service: 'auth-service' },
        '/api/**': { service: 'api-service' },
      },
    })

    const handler = withEvlog((_: Request) => new Response('ok'))
    await handler(new Request('http://localhost/api/auth/login', { method: 'POST' }))

    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.service).toBe('auth-service')
  })

  it('reuses x-request-id header from middleware', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => new Response('ok'))

    const request = new Request('http://localhost/api/test', {
      method: 'GET',
      headers: { 'x-request-id': 'custom-id-123' },
    })
    await handler(request)

    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.requestId).toBe('custom-id-123')
  })

  it('works with non-Request first argument (server actions) without phantom HTTP fields', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const handler = withEvlog((formData: FormData) => {
      const logger = evlogStorage.getStore()!
      logger.set({ action: 'checkout' })
      return { success: true }
    })

    const formData = new FormData()
    formData.set('item', 'widget')
    const result = await handler(formData)

    expect(result).toEqual({ success: true })
    expect(drainMock).toHaveBeenCalledOnce()
    const [[{ event }]] = drainMock.mock.calls
    expect(event.source).toBe('server-action')
    expect(event.action).toBe('checkout')
    expect(event.method).toBeUndefined()
    expect(event.path).toBeUndefined()
    expect(event.status).toBeUndefined()
  })

  it('sets operation and source on server actions via withEvlog(handler, { operation })', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const createOrder = withEvlog(
      (orderId: string) => {
        useLogger().set({ order: { id: orderId } })
        return { ok: true }
      },
      { operation: 'order.create' },
    )

    const result = await createOrder('ord_42')
    expect(result).toEqual({ ok: true })
    expect(drainMock).toHaveBeenCalledOnce()
    const [[{ event }]] = drainMock.mock.calls
    expect(event.operation).toBe('order.create')
    expect(event.source).toBe('server-action')
    expect(event.order).toEqual({ id: 'ord_42' })
    expect(event.method).toBeUndefined()
    expect(event.path).toBeUndefined()
    expect(event.status).toBeUndefined()
  })

  it('uses named handler function name as operation on server actions when no option is given', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const submitCheckout = withEvlog(function submitCheckout(total: number) {
      useLogger().set({ total })
      return { ok: true }
    })

    await submitCheckout(4900)
    expect(drainMock).toHaveBeenCalledOnce()
    const [[{ event }]] = drainMock.mock.calls
    expect(event.operation).toBe('submitCheckout')
    expect(event.source).toBe('server-action')
    expect(event.method).toBeUndefined()
    expect(event.path).toBeUndefined()
    expect(event.status).toBeUndefined()
  })

  it('does not treat a Request argument as HTTP when handler is marked as a server action via operation', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const runAction = withEvlog(
      (_payload: unknown) => {
        useLogger().set({ handled: true })
        return { ok: true }
      },
      { operation: 'custom.action', source: 'server-action' },
    )

    await runAction(new Request('http://localhost/should-not-parse'))
    expect(drainMock).toHaveBeenCalledOnce()
    const [[{ event }]] = drainMock.mock.calls
    expect(event.operation).toBe('custom.action')
    expect(event.source).toBe('server-action')
    expect(event.method).toBeUndefined()
    expect(event.path).toBeUndefined()
  })

  it('records error without phantom HTTP method/path when a server action throws', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const failingAction = withEvlog(
      () => {
        throw createError({ status: 400, code: 'INVALID_INPUT', message: 'Bad form data' })
      },
      { operation: 'form.submit' },
    )

    await expect(failingAction()).rejects.toThrow('Bad form data')
    expect(drainMock).toHaveBeenCalledOnce()
    const [[{ event }]] = drainMock.mock.calls
    expect(event.level).toBe('error')
    expect(event.operation).toBe('form.submit')
    expect(event.source).toBe('server-action')
    expect(event.method).toBeUndefined()
    expect(event.path).toBeUndefined()
  })

  it('retains a throwing server action when sampling keeps status 500 without adding status to the event', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      drain: drainMock,
      sampling: {
        rates: { error: 0 },
        keep: [{ status: 500 }],
      },
    })

    const failingAction = withEvlog(
      () => {
        throw new Error('database unavailable')
      },
      { operation: 'order.save' },
    )

    await expect(failingAction()).rejects.toThrow('database unavailable')
    expect(drainMock).toHaveBeenCalledOnce()
    const [[{ event }]] = drainMock.mock.calls
    expect(event.level).toBe('error')
    expect(event.operation).toBe('order.save')
    expect(event.source).toBe('server-action')
    expect(event.status).toBeUndefined()
  })

  it('passes through when logging is disabled and keeps useLogger() working', async () => {
    const withEvlog = createWithEvlog({ enabled: false, pretty: false })

    const handler = withEvlog((_: Request) => {
      const logger = useLogger()
      logger.set({ user: { id: 'u-1' } })
      return new Response('ok')
    })

    const request = new Request('http://localhost/api/test', { method: 'GET' })
    const result = await handler(request)

    expect(result).toBeInstanceOf(Response)
    expect(consoleSpy).not.toHaveBeenCalled()
  })

  it('still formats thrown EvlogErrors as JSON responses when logging is disabled', async () => {
    const withEvlog = createWithEvlog({ enabled: false, pretty: false })

    const handler = withEvlog((_: Request) => {
      useLogger().set({ step: 'lookup' })
      throw createError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Item not found',
        why: 'No item with that id',
      })
    })

    const request = new Request('http://localhost/api/items/1', { method: 'GET' })
    const result = await handler(request)

    expect(result.status).toBe(404)
    expect(await result.json()).toMatchObject({
      message: 'Item not found',
      status: 404,
      data: { code: 'NOT_FOUND', why: 'No item with that id' },
    })
    expect(consoleSpy).not.toHaveBeenCalled()
  })

  it('generates a requestId when none is provided', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => new Response('ok'))
    await handler(new Request('http://localhost/api/test', { method: 'GET' }))

    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.requestId).toBeDefined()
    expect(typeof parsed.requestId).toBe('string')
    expect(parsed.requestId.length).toBeGreaterThan(0)
  })

  it('includes duration in emitted event', async () => {
    const withEvlog = createWithEvlog({ pretty: false })

    const handler = withEvlog((_: Request) => {
      return new Response('ok')
    })

    await handler(new Request('http://localhost/api/test', { method: 'GET' }))

    const [[output]] = consoleSpy.mock.calls
    const parsed = JSON.parse(output)
    expect(parsed.duration).toBeDefined()
  })

  it('handles drain errors gracefully', async () => {
    const withEvlog = createWithEvlog({
      pretty: false,
      drain: () => {
        throw new Error('drain failed')
      },
    })

    const handler = withEvlog((_: Request) => new Response('ok'))
    // Should not throw even when drain fails
    await expect(handler(new Request('http://localhost/api/test'))).resolves.toBeInstanceOf(Response)
  })

  it('calls keep callback and forces log retention on success path', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      sampling: {
        rates: { info: 0 }, // Drop all info logs via head sampling
      },
      keep: (ctx) => {
        const user = ctx.context.user as { premium?: boolean } | undefined
        if (user?.premium) {
          ctx.shouldKeep = true
        }
      },
      drain: drainMock,
    })

    const handler = withEvlog((_: Request) => {
      const logger = evlogStorage.getStore()!
      logger.set({ user: { premium: true } })
      return new Response('ok')
    })

    await handler(new Request('http://localhost/api/test', { method: 'GET' }))

    // Should be drained because keep forced it
    expect(drainMock).toHaveBeenCalledTimes(1)
  })

  it('calls keep callback on error path', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      sampling: {
        rates: { error: 0 }, // Drop all error logs via head sampling
      },
      keep: (ctx) => {
        if (ctx.status && ctx.status >= 500) {
          ctx.shouldKeep = true
        }
      },
      drain: drainMock,
    })

    const handler = withEvlog((_: Request) => {
      throw new Error('Server error')
    })

    await expect(handler(new Request('http://localhost/api/test'))).rejects.toThrow('Server error')

    // Should be drained because keep forced it
    expect(drainMock).toHaveBeenCalledTimes(1)
  })

  it('filters sensitive headers from drain context', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const handler = withEvlog((_: Request) => new Response('ok'))

    const request = new Request('http://localhost/api/test', {
      method: 'GET',
      headers: {
        'authorization': 'Bearer secret',
        'cookie': 'session=abc',
        'x-custom': 'safe-value',
        'content-type': 'application/json',
      },
    })
    await handler(request)

    const [[drainCtx]] = drainMock.mock.calls
    expect(drainCtx.headers.authorization).toBeUndefined()
    expect(drainCtx.headers.cookie).toBeUndefined()
    expect(drainCtx.headers['x-custom']).toBe('safe-value')
    expect(drainCtx.headers['content-type']).toBe('application/json')
  })

  it('defers emit for streaming responses from a handler called without a Request', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    let closeStream!: () => void
    const handler = withEvlog(() => {
      const log = defined(evlogStorage.getStore(), 'request logger')
      const { stream, close } = createDeferredStream()
      closeStream = close
      queueMicrotask(() => {
        log.set({ ai: { calls: 1, totalTokens: 42 } })
      })
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      })
    })

    const response = await handler()
    expect(drainMock).not.toHaveBeenCalled()

    closeStream()
    await expect(response.text()).resolves.toBe('hello world')
    await vi.waitFor(() => {
      expect(drainMock).toHaveBeenCalledTimes(1)
    })

    const [[{ event }]] = drainMock.mock.calls
    expect(event.ai).toEqual({ calls: 1, totalTokens: 42 })
    expect(event.status).toBe(200)
  })

  it('gives stream errors precedence over response status for retention on handlers called without a Request', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      drain: drainMock,
      sampling: {
        rates: { error: 0 },
        keep: [{ status: 500 }],
      },
    })

    const handler = withEvlog(() => {
      const stream = new ReadableStream<Uint8Array>({
        pull() {
          throw new Error('stream aborted mid-response')
        },
      })
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      })
    })

    const response = await handler()
    await expect(response.text()).rejects.toThrow('stream aborted mid-response')
    await vi.waitFor(() => {
      expect(drainMock).toHaveBeenCalledTimes(1)
    })

    const [[{ event }]] = drainMock.mock.calls
    expect(event.level).toBe('error')
    expect((event.error as { message: string }).message).toBe('stream aborted mid-response')
  })

  it('elevates returned 5xx responses to level error and leaves 4xx at info for handlers called without a Request', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    const failHandler = withEvlog(() => new Response('upstream down', { status: 503 }))
    const missingHandler = withEvlog(() => new Response('not found', { status: 404 }))

    await failHandler()
    await missingHandler()

    expect(drainMock).toHaveBeenCalledTimes(2)
    expect(drainMock.mock.calls[0]?.[0].event).toMatchObject({ status: 503, level: 'error' })
    expect(drainMock.mock.calls[1]?.[0].event).toMatchObject({ status: 404, level: 'info' })
  })

  it('respects exclude filtering for handlers called without a Request while keeping audit events', async () => {
    const drainMock = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      drain: drainMock,
      exclude: ['/'],
    })

    const excludedHandler = withEvlog(() => {
      useLogger().set({ ignored: true })
      return new Response('ok')
    })
    await excludedHandler()
    expect(drainMock).not.toHaveBeenCalled()

    let drainSettled = false
    const asyncDrain = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 10))
      drainSettled = true
    })
    const withAsyncEvlog = createWithEvlog({
      pretty: false,
      drain: asyncDrain,
      exclude: ['/'],
    })

    const auditedHandler = withAsyncEvlog(() => {
      useLogger().audit({
        action: 'token.create',
        actor: { type: 'api', id: 'tok_12' },
        target: { type: 'token', id: 'tok_99' },
      })
      return new Response('ok')
    })
    await auditedHandler()
    expect(drainSettled).toBe(true)
    expect(asyncDrain).toHaveBeenCalledTimes(1)
    expect(asyncDrain.mock.calls[0]?.[0].event).toMatchObject({
      audit: { action: 'token.create', outcome: 'success' },
    })
  })

  it('drains each audit of a server action through the handler pipeline, beside the action event', async () => {
    const drained: WideEvent[] = []
    const enrich = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      drain: async ({ event }) => {
        await Promise.resolve()
        drained.push(event)
      },
      enrich,
    })
    const action = withEvlog(() => {
      void useLogger().audit({ action: 'token.create', actor: { type: 'api', id: 'tok_12' }, tenantId: 'team_1' })
      void useLogger().audit({ action: 'token.create', actor: { type: 'api', id: 'tok_12' }, tenantId: 'team_2' })
      return { ok: true }
    }, { operation: 'token.create' })

    await expect(action()).resolves.toEqual({ ok: true })

    const actionEvent = defined(drained.find(event => !event.audit), 'action event')
    expect(actionEvent).toMatchObject({ source: 'server-action', operation: 'token.create' })
    const audits = drained.filter(event => event.audit)
    expect(audits.map(event => event.audit?.tenantId)).toEqual(['team_1', 'team_2'])
    for (const event of audits) expect(event.requestId).toBe(actionEvent.requestId)
    expect(enrich).toHaveBeenCalledTimes(3)
  })

  it('applies routes service override and plugin request lifecycle hooks for handlers called without a Request', async () => {
    const drainMock = vi.fn()
    const onStart = vi.fn(({ logger }) => {
      logger.set({ lifecycle: 'started' })
    })
    const onFinish = vi.fn()
    const withEvlog = createWithEvlog({
      pretty: false,
      service: 'app',
      routes: { '/': { service: 'jobs' } },
      drain: drainMock,
      plugins: [
        {
          name: 'lifecycle-test',
          onRequestStart: onStart,
          onRequestFinish: onFinish,
        }
      ],
    })

    let closeStream!: () => void
    const streamHandler = withEvlog(() => {
      const { stream, close } = createDeferredStream()
      closeStream = close
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      })
    })

    const response = await streamHandler()
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onFinish).not.toHaveBeenCalled()

    closeStream()
    await expect(response.text()).resolves.toBe('hello world')
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1))

    expect(drainMock).toHaveBeenCalledTimes(1)
    expect(drainMock.mock.calls[0]?.[0].event).toMatchObject({
      service: 'jobs',
      lifecycle: 'started',
      status: 200,
    })
    expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({
      status: 200,
      event: expect.objectContaining({ service: 'jobs', lifecycle: 'started' }),
    }))
  })

  it('defers emit for streaming responses until the body completes (#321)', async () => {
    const drainMock = vi.fn()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const withEvlog = createWithEvlog({ pretty: false, drain: drainMock })

    let closeStream!: () => void
    const handler = withEvlog((_request: Request) => {
      const log = defined(evlogStorage.getStore(), 'request logger')
      const { stream, close } = createDeferredStream()
      closeStream = close
      queueMicrotask(() => {
        log.set({ gen_ai: { calls: 1, usage: { total_tokens: 42 } } })
      })
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      })
    })

    const response = await handler(new Request('http://localhost/api/chat', { method: 'POST' }))
    expect(drainMock).not.toHaveBeenCalled()

    closeStream()
    await expect(response.text()).resolves.toBe('hello world')
    await vi.waitFor(() => {
      expect(drainMock).toHaveBeenCalledTimes(1)
    })

    expect(warnSpy.mock.calls.some(([message]) => String(message).includes('Keys dropped: gen_ai'))).toBe(false)
    expect(drainMock.mock.calls[0]?.[0]?.event?.gen_ai).toEqual({ calls: 1, usage: { total_tokens: 42 } })
  })

  describe('shared middleware pipeline', () => {
    it('applies plugins (previously ignored in Next)', async () => {
      const pluginDrain = vi.fn()
      const pluginEnrich = vi.fn((ctx) => {
        ctx.event.viaPlugin = true
      })
      const withEvlog = createWithEvlog({
        pretty: false,
        plugins: [{ name: 'test-plugin', enrich: pluginEnrich, drain: pluginDrain }],
      })

      const handler = withEvlog((_: Request) => new Response('ok'))
      await handler(new Request('http://localhost/api/test', { method: 'GET' }))

      await vi.waitFor(() => {
        expect(pluginDrain).toHaveBeenCalledTimes(1)
      })
      expect(pluginEnrich).toHaveBeenCalledTimes(1)
      expect(pluginDrain.mock.calls[0][0].event.viaPlugin).toBe(true)
    })

    it('exposes duration to the keep callback', async () => {
      const seen: Array<number | undefined> = []
      const withEvlog = createWithEvlog({
        pretty: false,
        keep: (ctx) => {
          seen.push(ctx.duration)
        },
        drain: vi.fn(),
      })

      const handler = withEvlog((_: Request) => new Response('ok'))
      await handler(new Request('http://localhost/api/test', { method: 'GET' }))

      expect(seen).toHaveLength(1)
      expect(typeof seen[0]).toBe('number')
    })

    // `shouldKeep()` matches on `ctx.duration`, which Next's old hand-rolled
    // tail context never carried — so a duration-based keep rule could not fire.
    it('honors global sampling.keep conditions', async () => {
      const drainMock = vi.fn()
      const withEvlog = createWithEvlog({
        pretty: false,
        sampling: {
          rates: { info: 0 }, // head sampling drops everything
          keep: [{ duration: 0 }], // tail sampling keeps it back
        },
        drain: drainMock,
      })

      const handler = withEvlog((_: Request) => new Response('ok'))
      await handler(new Request('http://localhost/api/test', { method: 'GET' }))

      await vi.waitFor(() => {
        expect(drainMock).toHaveBeenCalledTimes(1)
      })
    })
  })
})

describeStandardHttpMatrix({
  name: 'next',
  mount(options) {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const handler = createWithEvlog({ ...options, pretty: false })(async (request: Request) => {
      const { pathname } = new URL(request.url)
      if (pathname === AUDIT_PATH || pathname === EXCLUDED_AUDIT_PATH) await recordMatrixAudits(useLogger())
      return Response.json({ users: [] })
    })
    return Promise.resolve({
      async fire({ method, path, headers }) {
        const response = await handler(new Request(`http://localhost${path}`, { method, headers }))
        return { status: response.status }
      },
      cleanup() {
        vi.restoreAllMocks()
        return Promise.resolve()
      },
    })
  },
})
