import { describe, expect, it, vi } from 'vitest'
import { createApp, createError as createH3Error, defineEventHandler, setResponseHeader, toNodeListener } from 'h3'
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
})
