import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, createError as createH3Error, defineEventHandler, setResponseHeader, toNodeListener } from 'h3'
import defaultNitroErrorHandler, { defaultHandler } from 'nitropack/runtime/internal/error/prod'
import request from 'supertest'
import nitroErrorHandler from '../../src/nitro/errorHandler'

function createNitroV2TestApp() {
  const defaultHandler = vi.fn()
  const app = createApp({
    onError: (error, event) => nitroErrorHandler(error, event, { defaultHandler } as never),
  })

  app.use('/api/rate-limit', defineEventHandler(() => {
    const headers = new Headers()
    headers.set('Retry-After', '60')
    headers.set('Content-Type', 'text/plain')
    headers.set('Content-Length', '5')
    headers.set('Content-Encoding', 'gzip')
    headers.append('Set-Cookie', 'a=1; Path=/')
    headers.append('Set-Cookie', 'b=2; Path=/')

    throw Object.assign(createH3Error({
      statusCode: 429,
      statusMessage: 'Too Many Requests',
      message: 'Too many requests',
    }), { headers })
  }))

  app.use('/api/preset-body-headers', defineEventHandler((event) => {
    setResponseHeader(event, 'Content-Length', '5')
    setResponseHeader(event, 'Content-Encoding', 'gzip')
    setResponseHeader(event, 'X-Route-Header', 'kept')

    throw createH3Error({
      statusCode: 429,
      statusMessage: 'Too Many Requests',
      message: 'Rate limit exceeded for this route',
    })
  }))

  app.use('/api/unhandled', defineEventHandler(() => {
    throw Object.assign(createH3Error({
      statusCode: 500,
      message: 'Database failure',
      unhandled: true,
    }), {
      headers: { 'X-Internal-Secret': 'leak' },
    })
  }))

  return app
}

describe('nitro v2 errorHandler (real h3 runtime)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('preserves headers and multiple set-cookie values while stripping stale framing headers', async () => {
    const app = createNitroV2TestApp()
    const res = await request(toNodeListener(app)).get('/api/rate-limit')

    expect(res.status).toBe(429)
    expect(res.headers['retry-after']).toBe('60')
    expect(res.headers['content-type']).toBe('application/json')
    expect(res.headers['content-encoding']).toBeUndefined()
    expect(res.headers['set-cookie']).toEqual(['a=1; Path=/', 'b=2; Path=/'])
    expect(res.body).toMatchObject({
      statusCode: 429,
      message: 'Too many requests',
      error: true,
    })
  })

  it('clears stale content-length and content-encoding already set on the event before throwing', async () => {
    const app = createNitroV2TestApp()
    const res = await request(toNodeListener(app)).get('/api/preset-body-headers')

    expect(res.status).toBe(429)
    expect(res.headers['x-route-header']).toBe('kept')
    expect(res.headers['content-type']).toBe('application/json')
    expect(res.headers['content-encoding']).toBeUndefined()
    expect(res.body).toMatchObject({
      statusCode: 429,
      message: 'Rate limit exceeded for this route',
      error: true,
    })
  })

  it('withholds attached headers on unhandled H3Error responses', async () => {
    const app = createNitroV2TestApp()
    const res = await request(toNodeListener(app)).get('/api/unhandled')

    expect(res.status).toBe(500)
    expect(res.headers['x-internal-secret']).toBeUndefined()
    expect(res.headers['content-type']).toBe('application/json')
  })

  it.each([
    ['name', { 'bad name': '1' }],
    ['line break', { 'X-Reason': 'first\nsecond' }],
    ['character', { 'X-Reason': 'limit \u{1F6A6}' }],
  ])('leaves the response to the next handler when an error header has an invalid %s', async (_, headers) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = createApp({
      // The loop of Nitro's `#nitro-internal-virtual/error-handler`.
      onError: async (error, event) => {
        for (const handler of [nitroErrorHandler, defaultNitroErrorHandler]) {
          try {
            await handler(error, event, { defaultHandler } as never)
            if (event.handled) return
          } catch (handlerError) {
            console.error(handlerError)
          }
        }
      },
    })
    app.use('/api/invalid-header', defineEventHandler(() => {
      throw Object.assign(createH3Error({ statusCode: 429, message: 'Too many requests' }), { headers })
    }))

    const res = await request(toNodeListener(app)).get('/api/invalid-header').timeout(1000)

    expect(res.status).toBe(429)
    expect(res.body).toMatchObject({ statusCode: 429, message: 'Too many requests' })
  })
})
