import { describe, expect, it } from 'vitest'
import { createRequestLogger } from '../../src'
import { getLogger, useLogger } from '../../src/runtime/server/useLogger'

// The event a Nuxt 4.7+ `nuxt/server` handler (`defineHandler`) receives, without depending on that Nuxt version:
// a web request and response, and a context, but no h3 `method` or `path`.
interface RequestEvent {
  readonly req: Request
  url: URL
  readonly res: { status?: number, statusText?: string, readonly headers: Headers }
  readonly context: Record<string, unknown> & { params?: Record<string, string | undefined> }
}

describe('useLogger', () => {
  it('returns the logger of a nuxt/server event', () => {
    const log = createRequestLogger({ method: 'GET', path: '/api/chats' })
    const req = new Request('https://example.com/api/chats')
    const event: RequestEvent = { req, url: new URL(req.url), res: { headers: new Headers() }, context: { log } }

    expect(useLogger(event, 'chats')).toBe(log)
    expect(log.getContext()).toMatchObject({ service: 'chats' })
  })

  it('getLogger returns the attached logger, and undefined where useLogger throws', () => {
    const log = createRequestLogger({ method: 'GET', path: '/mcp' })

    expect(getLogger({ context: { log } })).toBe(log)
    expect(getLogger({ context: {} })).toBeUndefined()
    expect(() => useLogger({ context: {} })).toThrow('Logger not initialized')
  })
})
