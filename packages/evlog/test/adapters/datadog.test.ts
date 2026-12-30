import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WideEvent } from '../../src/types'
import {
  formatDatadogMessageLine,
  resolveDatadogError,
  resolveDatadogGitTags,
  resolveDatadogIntakeUrl,
  resolveDatadogLogStatus,
  resolveDatadogTraceContext,
  sanitizeWideEventForDatadog,
  sendBatchToDatadog,
  sendToDatadog,
  toDatadogLog,
  createDatadogDrain,
  detectDatadogRepositoryUrl,
} from '../../src/adapters/datadog'
import { getFetchCall } from '../helpers/fetch'

describe('datadog adapter', () => {
  /** Request bodies are gzipped: inflate before parsing. */
  const readBody = (options: RequestInit) =>
    JSON.parse(gunzipSync(options.body as Uint8Array).toString('utf8'))

  let fetchSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 200 }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const createTestEvent = (overrides?: Partial<WideEvent>): WideEvent => ({
    timestamp: '2024-01-01T12:00:00.000Z',
    level: 'info',
    service: 'test-service',
    environment: 'test',
    ...overrides,
  })

  describe('resolveDatadogIntakeUrl', () => {
    it('uses default US1 site when not configured', () => {
      expect(resolveDatadogIntakeUrl({})).toBe('https://http-intake.logs.datadoghq.com/api/v2/logs')
    })

    it('respects custom site', () => {
      expect(resolveDatadogIntakeUrl({ site: 'datadoghq.eu' })).toBe(
        'https://http-intake.logs.datadoghq.eu/api/v2/logs',
      )
    })

    it('uses intakeUrl when set', () => {
      expect(
        resolveDatadogIntakeUrl({
          intakeUrl: 'https://custom.example.com/api/v2/logs/',
        }),
      ).toBe('https://custom.example.com/api/v2/logs')
    })
  })

  describe('resolveDatadogLogStatus', () => {
    it('uses wide event level when set', () => {
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'error' }))).toBe('error')
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'warn' }))).toBe('warn')
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'debug' }))).toBe('debug')
    })

    it('maps fatal to error and trace to debug', () => {
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'fatal' }))).toBe('error')
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'trace' }))).toBe('debug')
    })

    it('maps HTTP 5xx to error when level is still info', () => {
      expect(resolveDatadogLogStatus(createTestEvent({ status: 503 }))).toBe('error')
    })

    it('maps HTTP 4xx to warn when level is still info', () => {
      expect(resolveDatadogLogStatus(createTestEvent({ status: 402 }))).toBe('warn')
    })

    it('keeps explicit error level even when HTTP status is 2xx', () => {
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'error', status: 200 }))).toBe('error')
    })

    it('keeps warn level over HTTP 5xx', () => {
      expect(resolveDatadogLogStatus(createTestEvent({ level: 'warn', status: 503 }))).toBe('warn')
    })
  })

  describe('sanitizeWideEventForDatadog', () => {
    it('renames top-level numeric status so Datadog attributes do not clobber log severity', () => {
      const event = createTestEvent({ status: 400, level: 'error', path: '/api/pay' })
      const parsed = sanitizeWideEventForDatadog(event)

      expect(parsed.status).toBeUndefined()
      expect(parsed.httpStatusCode).toBe(400)
      expect(parsed.level).toBe('error')
    })

    it('renames nested error.status (e.g. EvlogError) the same way', () => {
      const event = createTestEvent({
        level: 'error',
        status: 400,
        error: {
          name: 'EvlogError',
          message: 'Payment processing failed',
          status: 400,
          data: { why: 'Card declined' },
        },
      })
      const parsed = sanitizeWideEventForDatadog(event)

      expect(parsed.status).toBeUndefined()
      expect(parsed.httpStatusCode).toBe(400)
      const err = parsed.error as Record<string, unknown>
      expect(err.status).toBeUndefined()
      expect(err.httpStatusCode).toBe(400)
    })

    it('omits httpStatusCode when HTTP status is absent', () => {
      const event = createTestEvent({ path: '/ok' })
      const parsed = sanitizeWideEventForDatadog(event)

      expect(parsed.httpStatusCode).toBeUndefined()
      expect(parsed.path).toBe('/ok')
    })

    it('does not mutate the original wide event', () => {
      const event = createTestEvent({
        status: 418,
        error: { name: 'E', message: 'm', status: 418 },
      })
      sanitizeWideEventForDatadog(event)
      expect(event.status).toBe(418)
      expect((event.error as Record<string, unknown>).status).toBe(418)
    })
  })

  describe('resolveDatadogTraceContext', () => {
    it('maps traceId and spanId to Datadog reserved names', () => {
      expect(resolveDatadogTraceContext(createTestEvent({
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
      }))).toEqual({
        trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
        span_id: '67667974448284343',
      })
    })

    it('sends a W3C hex span id as its decimal 64-bit value, the form Datadog correlates on', () => {
      expect(resolveDatadogTraceContext(createTestEvent({ spanId: 'ffffffffffffffff' }))).toEqual({ span_id: '18446744073709551615' })
      expect(resolveDatadogTraceContext(createTestEvent({ spanId: '0000000000000001' }))).toEqual({ span_id: '1' })
    })

    it('passes a span id that is already decimal through unchanged', () => {
      expect(resolveDatadogTraceContext(createTestEvent({ spanId: '67667974448284343' }))).toEqual({ span_id: '67667974448284343' })
    })

    it('keeps whichever id is present on its own', () => {
      expect(resolveDatadogTraceContext(createTestEvent({ traceId: 'abc' }))).toEqual({ trace_id: 'abc' })
      expect(resolveDatadogTraceContext(createTestEvent({ spanId: 'def' }))).toEqual({ span_id: 'def' })
    })

    it('returns undefined without trace context', () => {
      expect(resolveDatadogTraceContext(createTestEvent())).toBeUndefined()
    })

    it('ignores empty and non-string ids', () => {
      expect(resolveDatadogTraceContext(createTestEvent({ traceId: '', spanId: '' }))).toBeUndefined()
      expect(resolveDatadogTraceContext(createTestEvent({ traceId: 123, spanId: null }))).toBeUndefined()
    })
  })

  describe('formatDatadogMessageLine', () => {
    it('includes level, method, path, and status code', () => {
      const line = formatDatadogMessageLine(
        createTestEvent({ method: 'GET', path: '/api/x', status: 400, level: 'warn' }),
      )
      expect(line).toBe('WARN GET /api/x (400)')
    })

    it('falls back to service when method and path are missing', () => {
      expect(formatDatadogMessageLine(createTestEvent())).toBe('INFO test-service')
    })

    it('falls back to the level alone when there is no service either', () => {
      expect(formatDatadogMessageLine(createTestEvent({ service: '' }))).toBe('INFO')
    })
  })

  describe('toDatadogLog', () => {
    it('maps wide event fields for Datadog Logs v2', () => {
      const event = createTestEvent({ path: '/api/hello', userId: 'u1', method: 'POST' })
      const row = toDatadogLog(event)

      expect(row.service).toBe('test-service')
      expect(row.status).toBe('info')
      expect(row.ddsource).toBe('evlog')
      expect(row.ddtags).toBe('env:test')
      expect(row.timestamp).toBe(Date.parse('2024-01-01T12:00:00.000Z'))
      expect(row.message).toBe('INFO POST /api/hello')
      expect(row.evlog).toMatchObject({
        timestamp: '2024-01-01T12:00:00.000Z',
        level: 'info',
        service: 'test-service',
        environment: 'test',
        path: '/api/hello',
        userId: 'u1',
      })
    })

    it('lifts trace context to a root dd block while keeping the nested copy', () => {
      const event = createTestEvent({
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
      })
      const row = toDatadogLog(event)

      expect(row.dd).toEqual({
        trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
        span_id: '67667974448284343',
      })
      expect(row.evlog).toMatchObject({
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
      })
    })

    it('omits dd when the event carries no trace context', () => {
      const row = toDatadogLog(createTestEvent({ path: '/api/hello' }))
      expect(row).not.toHaveProperty('dd')
    })

    it('sets root error.kind, error.message and error.stack on an error event for Error Tracking', () => {
      const event = createTestEvent({
        level: 'error',
        error: { name: 'PaymentError', message: 'Card declined', stack: 'PaymentError: Card declined\n    at charge (pay.ts:12:5)', status: 502 },
      })
      const row = toDatadogLog(event)

      expect(row.status).toBe('error')
      expect(row.error).toEqual({
        kind: 'PaymentError',
        message: 'Card declined',
        stack: 'PaymentError: Card declined\n    at charge (pay.ts:12:5)',
      })
      const nested = (row.evlog as Record<string, unknown>).error as Record<string, unknown>
      expect(nested).toMatchObject({ name: 'PaymentError', message: 'Card declined', httpStatusCode: 502 })
    })

    it('sets root error attributes on a fatal event from a real Error', () => {
      const err = new TypeError('boom')
      const row = toDatadogLog(createTestEvent({ level: 'fatal', error: { name: err.name, message: err.message, stack: err.stack } }))
      expect(row.error).toEqual({ kind: 'TypeError', message: 'boom', stack: err.stack })
    })

    it('omits root error on an info event, even when it carries an error field', () => {
      expect(toDatadogLog(createTestEvent({ path: '/api/hello' }))).not.toHaveProperty('error')
      expect(toDatadogLog(createTestEvent({ level: 'info', error: { name: 'E', message: 'm' } }))).not.toHaveProperty('error')
      expect(toDatadogLog(createTestEvent({ level: 'warn', error: { name: 'E', message: 'm' } }))).not.toHaveProperty('error')
    })

    it('omits root error when the error has no name, message or stack', () => {
      expect(toDatadogLog(createTestEvent({ level: 'error' }))).not.toHaveProperty('error')
      expect(toDatadogLog(createTestEvent({ level: 'error', error: { code: 'INVALID_INPUT' } }))).not.toHaveProperty('error')
      expect(resolveDatadogError(createTestEvent({ level: 'error', error: { name: '', message: '' } }))).toBeUndefined()
    })

    it('omits root error for client errors at error level, so thrown 4xx do not open issues', () => {
      const error = { name: 'EvlogError', message: 'Not found', stack: 'EvlogError: Not found\n    at handler (api.ts:3:9)' }
      const notFound = toDatadogLog(createTestEvent({ level: 'error', status: 404, error: { ...error, status: 404 } }))
      expect(notFound).not.toHaveProperty('error')
      expect(notFound.status).toBe('error')
      expect((notFound.evlog as Record<string, unknown>).error).toMatchObject({ name: 'EvlogError', httpStatusCode: 404 })

      expect(resolveDatadogError(createTestEvent({ level: 'error', error: { ...error, statusCode: 401 } }))).toBeUndefined()
      expect(resolveDatadogError(createTestEvent({ level: 'error', status: 400, error }))).toBeUndefined()
    })

    it('reads a string status and ignores a status that is not a number or string', async () => {
      const error = { name: 'Error', message: 'boom', stack: 'Error: boom\n    at x (a.ts:1:1)' }
      expect(resolveDatadogError(createTestEvent({ level: 'error', error: { ...error, status: '404' } }))).toBeUndefined()
      const odd = createTestEvent({ level: 'error', error: { ...error, status: { toString: 'unexpected' } } })
      expect(resolveDatadogError(odd)).toMatchObject({ kind: 'Error' })

      await sendBatchToDatadog([odd, createTestEvent()], { apiKey: 'k' })
      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(readBody(options)).toHaveLength(2)
    })

    it('tracks server errors and fatal client errors', () => {
      const error = { name: 'Error', message: 'boom', stack: 'Error: boom\n    at x (a.ts:1:1)' }
      expect(resolveDatadogError(createTestEvent({ level: 'error', status: 500, error }))).toMatchObject({ kind: 'Error' })
      expect(resolveDatadogError(createTestEvent({ level: 'error', status: 404, error: { ...error, status: 503 } }))).toMatchObject({ kind: 'Error' })
      expect(resolveDatadogError(createTestEvent({ level: 'fatal', status: 400, error }))).toMatchObject({ kind: 'Error' })
    })

    it('keeps only the non-empty error fields and accepts a string error', () => {
      expect(resolveDatadogError(createTestEvent({ level: 'error', error: { message: 'only a message' } })))
        .toEqual({ message: 'only a message' })
      expect(resolveDatadogError(createTestEvent({ level: 'error', error: 'plain failure' })))
        .toEqual({ message: 'plain failure' })
    })

    it('adds git.commit.sha from the event commitHash and git.repository_url from options', () => {
      const event = createTestEvent({ commitHash: 'a1b2c3d' })
      expect(toDatadogLog(event).ddtags).toBe('env:test,git.commit.sha:a1b2c3d')
      expect(toDatadogLog(event, { repositoryUrl: 'github.com/acme/shop', commitSha: 'ignored' }).ddtags)
        .toBe('env:test,git.commit.sha:a1b2c3d,git.repository_url:github.com/acme/shop')
    })

    it('falls back to options.commitSha and skips values that would break ddtags', () => {
      expect(resolveDatadogGitTags(createTestEvent(), { commitSha: 'f00d' })).toEqual(['git.commit.sha:f00d'])
      expect(resolveDatadogGitTags(createTestEvent({ commitHash: 'a,b' }), { repositoryUrl: 'github.com/a b' })).toEqual([])
      expect(toDatadogLog(createTestEvent()).ddtags).toBe('env:test')
    })

    it('sends git tags from the drain config', async () => {
      await sendToDatadog(createTestEvent({ commitHash: 'a1b2c3d' }), { apiKey: 'k', repositoryUrl: 'github.com/acme/shop' })
      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(readBody(options)[0].ddtags).toBe('env:test,git.commit.sha:a1b2c3d,git.repository_url:github.com/acme/shop')
    })

    it('adds version to tags when present', () => {
      const event = createTestEvent({ version: '1.2.3' })
      const row = toDatadogLog(event)
      expect(row.ddtags).toBe('env:test,version:1.2.3')
    })

    it('sets intake status to error and keeps HTTP code only as httpStatusCode inside evlog', () => {
      const event = createTestEvent({
        level: 'error',
        status: 400,
        path: '/api/test/error',
        method: 'GET',
        errorCode: 'card_declined',
      })
      const row = toDatadogLog(event)

      expect(row.status).toBe('error')
      expect(row.message).toBe('ERROR GET /api/test/error (400)')
      const evlog = row.evlog as Record<string, unknown>
      expect(evlog.status).toBeUndefined()
      expect(evlog.httpStatusCode).toBe(400)
      expect(evlog.level).toBe('error')
    })
  })

  describe('detectDatadogRepositoryUrl', () => {
    it('builds the URL from GitHub Actions variables, without the scheme', () => {
      expect(detectDatadogRepositoryUrl({ GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'acme/shop' }))
        .toBe('github.com/acme/shop')
      expect(detectDatadogRepositoryUrl({ GITHUB_SERVER_URL: 'https://ghe.acme.dev/', GITHUB_REPOSITORY: 'acme/shop' }))
        .toBe('ghe.acme.dev/acme/shop')
      expect(detectDatadogRepositoryUrl({ GITHUB_SERVER_URL: 'https://github.com///', GITHUB_REPOSITORY: 'acme/shop' }))
        .toBe('github.com/acme/shop')
      expect(detectDatadogRepositoryUrl({ GITHUB_SERVER_URL: 'https:///', GITHUB_REPOSITORY: 'acme/shop' }))
        .toBeUndefined()
    })

    it('builds the URL from Vercel variables for each provider', () => {
      const vercel = (provider: string) => detectDatadogRepositoryUrl({
        VERCEL_GIT_PROVIDER: provider,
        VERCEL_GIT_REPO_OWNER: 'acme',
        VERCEL_GIT_REPO_SLUG: 'shop',
      })
      expect(vercel('github')).toBe('github.com/acme/shop')
      expect(vercel('gitlab')).toBe('gitlab.com/acme/shop')
      expect(vercel('bitbucket')).toBe('bitbucket.org/acme/shop')
      expect(vercel('unknown')).toBeUndefined()
      expect(vercel('constructor')).toBeUndefined()
      expect(vercel('__proto__')).toBeUndefined()
    })

    it('returns undefined when a variable is missing or empty', () => {
      expect(detectDatadogRepositoryUrl({})).toBeUndefined()
      expect(detectDatadogRepositoryUrl({ GITHUB_REPOSITORY: 'acme/shop' })).toBeUndefined()
      expect(detectDatadogRepositoryUrl({ GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: '' })).toBeUndefined()
      expect(detectDatadogRepositoryUrl({ VERCEL_GIT_PROVIDER: 'github', VERCEL_GIT_REPO_OWNER: 'acme' })).toBeUndefined()
    })
  })

  describe('sendToDatadog', () => {
    it('posts to default intake URL', async () => {
      const event = createTestEvent()

      await sendToDatadog(event, {
        apiKey: 'test-key',
      })

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const [url] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://http-intake.logs.datadoghq.com/api/v2/logs')
    })

    it('uses custom site in URL', async () => {
      const event = createTestEvent()

      await sendToDatadog(event, {
        apiKey: 'test-key',
        site: 'us3.datadoghq.com',
      })

      const [url] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://http-intake.logs.us3.datadoghq.com/api/v2/logs')
    })

    it('uses intakeUrl when provided', async () => {
      const event = createTestEvent()

      await sendToDatadog(event, {
        apiKey: 'test-key',
        intakeUrl: 'https://http-intake.logs.ap1.datadoghq.com/api/v2/logs',
      })

      const [url] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://http-intake.logs.ap1.datadoghq.com/api/v2/logs')
    })

    it('sets DD-API-KEY header', async () => {
      const event = createTestEvent()

      await sendToDatadog(event, {
        apiKey: 'dd-secret',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(options.headers).toEqual(expect.objectContaining({
        'DD-API-KEY': 'dd-secret',
        'Content-Type': 'application/json',
      }))
    })

    it('sends JSON array body with summary message and evlog payload', async () => {
      const event = createTestEvent({ action: 'ping', method: 'GET', path: '/p' })

      await sendToDatadog(event, {
        apiKey: 'test-key',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const body = readBody(options)
      expect(body).toHaveLength(1)
      expect(body[0].service).toBe('test-service')
      expect(body[0].ddsource).toBe('evlog')
      expect(body[0].message).toBe('INFO GET /p')
      expect(body[0].evlog).toMatchObject({ action: 'ping' })
    })

    it('throws on non-OK response', async () => {
      fetchSpy.mockResolvedValueOnce(
        new Response('Forbidden', { status: 403, statusText: 'Forbidden' }),
      )

      const event = createTestEvent()

      await expect(
        sendToDatadog(event, { apiKey: 'test-key' }),
      ).rejects.toThrow('Datadog API error: 403 Forbidden')
    })

    it('retries a 500, which Datadog documents as retryable', async () => {
      fetchSpy
        .mockResolvedValueOnce(new Response('oops', { status: 500 }))
        .mockResolvedValueOnce(new Response(null, { status: 202 }))

      await sendToDatadog(createTestEvent(), { apiKey: 'test-key', retries: 1 })

      expect(fetchSpy).toHaveBeenCalledTimes(2)
    })

    it('retries a 503 by default, without retries in the config', async () => {
      fetchSpy
        .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
        .mockResolvedValueOnce(new Response(null, { status: 202 }))

      await sendToDatadog(createTestEvent(), { apiKey: 'test-key' })

      expect(fetchSpy).toHaveBeenCalledTimes(2)
    })

    it('sends once and throws on a 503 when retries is 0', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('unavailable', { status: 503, statusText: 'Service Unavailable' }))

      await expect(
        sendToDatadog(createTestEvent(), { apiKey: 'test-key', retries: 0 }),
      ).rejects.toThrow('Datadog API error: 503 Service Unavailable')
      expect(fetchSpy).toHaveBeenCalledOnce()
    })
  })

  describe('sendBatchToDatadog', () => {
    it('splits more than 1000 events into several requests', async () => {
      const events = Array.from({ length: 1500 }, (_, index) => createTestEvent({ requestId: String(index) }))

      await sendBatchToDatadog(events, { apiKey: 'test-key' })

      const sizes = fetchSpy.mock.calls.map((call) => {
        const [, options] = call as [string, RequestInit]
        return readBody(options).length
      })
      expect(sizes).toEqual([1000, 500])
    })

    it('splits a batch above 5 MB uncompressed into several requests', async () => {
      const events = Array.from({ length: 6 }, (_, index) => createTestEvent({ requestId: String(index), payload: 'x'.repeat(900_000) }))

      await sendBatchToDatadog(events, { apiKey: 'test-key' })

      const bodies = await Promise.all(Array.from({ length: fetchSpy.mock.calls.length }, async (_, index) => gunzipSync(new Uint8Array(await new Response(getFetchCall(fetchSpy, index).init.body).arrayBuffer()))))
      expect(bodies.map(body => JSON.parse(body.toString('utf8')).length)).toEqual([5, 1])
      for (const body of bodies) expect(body.byteLength).toBeLessThanOrEqual(5_000_000)
    })

    it('drops the largest wide-event fields of a log above Datadog\'s 1 MB per-log limit, and names them', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const event = createTestEvent({ requestId: 'r1', small: 'keep', body: 'b'.repeat(500_000), response: 'r'.repeat(600_000), error: { message: 'boom' } })

      await sendBatchToDatadog([event], { apiKey: 'test-key' })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const raw = gunzipSync(options.body as Uint8Array)
      const [log] = JSON.parse(raw.toString('utf8'))
      expect(raw.byteLength).toBeLessThanOrEqual(1_000_000)
      expect(log.evlogDroppedFields).toEqual(['response'])
      expect(log.evlog).toMatchObject({ requestId: 'r1', small: 'keep', error: { message: 'boom' } })
      expect(log.evlog.body).toHaveLength(500_000)
      expect(log.evlog).not.toHaveProperty('response')
      expect(log).toMatchObject({ service: 'test-service', status: 'info', ddsource: 'evlog' })
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('response'))
    })

    it('sends a log under 1 MB unchanged', async () => {
      const event = createTestEvent({ payload: 'x'.repeat(900_000) })

      await sendBatchToDatadog([event], { apiKey: 'test-key' })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(readBody(options)).toEqual([toDatadogLog(event)])
    })

    it('sends multiple events in one request', async () => {
      const events = [
        createTestEvent({ requestId: '1' }),
        createTestEvent({ requestId: '2' }),
      ]

      await sendBatchToDatadog(events, { apiKey: 'test-key' })

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const body = readBody(options)
      expect(body).toHaveLength(2)
    })

    it('gzips the body and sets Content-Encoding: gzip', async () => {
      await sendBatchToDatadog([createTestEvent({ requestId: 'r1' })], { apiKey: 'test-key' })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(options.headers).toEqual(expect.objectContaining({ 'Content-Encoding': 'gzip' }))
      const body = JSON.parse(gunzipSync(options.body as Uint8Array).toString('utf8'))
      expect(body).toHaveLength(1)
    })

    it('skips fetch when events array is empty', async () => {
      await sendBatchToDatadog([], { apiKey: 'test-key' })

      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe('timeout handling', () => {
    it('uses default timeout of 5000ms', async () => {
      const event = createTestEvent()
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')

      await sendToDatadog(event, {
        apiKey: 'test-key',
      })

      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 5000)
    })

    it('uses custom timeout when provided', async () => {
      const event = createTestEvent()
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')

      await sendToDatadog(event, {
        apiKey: 'test-key',
        timeout: 12000,
      })

      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 12000)
    })
  })

  describe('createDatadogDrain', () => {
    const createDrainContext = (overrides?: Partial<WideEvent>) => ({
      event: createTestEvent(overrides),
      request: { method: 'GET', path: '/', requestId: 'r1' },
      headers: {},
    })

    let origNuxtDatadogApiKey: string | undefined
    let origDatadogApiKey: string | undefined
    let origDdApiKey: string | undefined

    beforeEach(() => {
      origNuxtDatadogApiKey = process.env.NUXT_DATADOG_API_KEY
      origDatadogApiKey = process.env.DATADOG_API_KEY
      origDdApiKey = process.env.DD_API_KEY
      delete process.env.NUXT_DATADOG_API_KEY
      delete process.env.DATADOG_API_KEY
      delete process.env.DD_API_KEY
    })

    afterEach(() => {
      if (origNuxtDatadogApiKey === undefined) delete process.env.NUXT_DATADOG_API_KEY
      else process.env.NUXT_DATADOG_API_KEY = origNuxtDatadogApiKey
      if (origDatadogApiKey === undefined) delete process.env.DATADOG_API_KEY
      else process.env.DATADOG_API_KEY = origDatadogApiKey
      if (origDdApiKey === undefined) delete process.env.DD_API_KEY
      else process.env.DD_API_KEY = origDdApiKey
    })

    it('returns a callable drain that posts events', async () => {
      const drain = createDatadogDrain({ apiKey: 'dd-key' })
      await drain(createDrainContext())
      expect(fetchSpy).toHaveBeenCalledOnce()
    })

    it('delivers through a 503 then 202 with the default retries', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      fetchSpy
        .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
        .mockResolvedValueOnce(new Response(null, { status: 202 }))

      const drain = createDatadogDrain({ apiKey: 'dd-key' })
      await drain(createDrainContext())

      expect(fetchSpy).toHaveBeenCalledTimes(2)
      expect(consoleSpy).not.toHaveBeenCalled()
    })

    it('logs error and skips fetch when apiKey is missing', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const drain = createDatadogDrain()
      await drain(createDrainContext())
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[evlog/datadog] Missing API key'),
      )
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    describe('git.repository_url detection', () => {
      const DETECTION_ENV = [
        'NUXT_DATADOG_GIT_REPOSITORY_URL',
        'DD_GIT_REPOSITORY_URL',
        'GITHUB_SERVER_URL',
        'GITHUB_REPOSITORY',
        'VERCEL_GIT_PROVIDER',
        'VERCEL_GIT_REPO_OWNER',
        'VERCEL_GIT_REPO_SLUG',
      ]

      beforeEach(() => {
        for (const key of DETECTION_ENV) vi.stubEnv(key, undefined)
      })

      afterEach(() => {
        vi.unstubAllEnvs()
      })

      const sentTags = async (overrides?: Parameters<typeof createDatadogDrain>[0]) => {
        await createDatadogDrain({ apiKey: 'dd-key', ...overrides })(createDrainContext())
        const { init } = getFetchCall(fetchSpy)
        return readBody(init)[0].ddtags as string
      }

      it('detects the repository from GitHub Actions variables', async () => {
        vi.stubEnv('GITHUB_SERVER_URL', 'https://github.com')
        vi.stubEnv('GITHUB_REPOSITORY', 'acme/shop')
        expect(await sentTags()).toBe('env:test,git.repository_url:github.com/acme/shop')
      })

      it('detects the repository from Vercel variables', async () => {
        vi.stubEnv('VERCEL_GIT_PROVIDER', 'gitlab')
        vi.stubEnv('VERCEL_GIT_REPO_OWNER', 'acme')
        vi.stubEnv('VERCEL_GIT_REPO_SLUG', 'shop')
        expect(await sentTags()).toBe('env:test,git.repository_url:gitlab.com/acme/shop')
      })

      it('prefers the repositoryUrl option over detection', async () => {
        vi.stubEnv('GITHUB_SERVER_URL', 'https://github.com')
        vi.stubEnv('GITHUB_REPOSITORY', 'acme/shop')
        expect(await sentTags({ repositoryUrl: 'gitlab.com/acme/explicit' }))
          .toBe('env:test,git.repository_url:gitlab.com/acme/explicit')
      })

      it('prefers DD_GIT_REPOSITORY_URL over detection', async () => {
        vi.stubEnv('DD_GIT_REPOSITORY_URL', 'github.com/acme/from-dd')
        vi.stubEnv('GITHUB_SERVER_URL', 'https://github.com')
        vi.stubEnv('GITHUB_REPOSITORY', 'acme/shop')
        expect(await sentTags()).toBe('env:test,git.repository_url:github.com/acme/from-dd')
      })

      it('sends no repository tag when the variables are incomplete', async () => {
        vi.stubEnv('GITHUB_REPOSITORY', 'acme/shop')
        vi.stubEnv('VERCEL_GIT_PROVIDER', 'github')
        vi.stubEnv('VERCEL_GIT_REPO_OWNER', 'acme')
        expect(await sentTags()).toBe('env:test')
      })
    })
  })
})
