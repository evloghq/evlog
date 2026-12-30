import { Hono } from 'hono'
import { routePath } from 'hono/route'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WideEvent } from '../../src/types'
import { defined } from '../helpers/defined'
import { enableDeprecationWarnings } from '../helpers/deprecations'
import { getFetchCall } from '../helpers/fetch'
import { makeWideEvent } from '../helpers/events'
import { DrainDeliveryError, EVLOG_VERSION } from '../../src/shared/http'
import { evlog, type EvlogVariables } from '../../src/hono/index'
import { createDrainPipeline } from '../../src/pipeline'
import { sendBatchToSentry, sendToSentry, toSentryErrorEvent, toSentryLog, toSentryMetrics, createSentryDrain } from '../../src/adapters/sentry'
import { resetGlobalRegistry } from '../../src/shared/globalRegistry'

describe('sentry adapter', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 200 }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('toSentryLog', () => {
    it('converts timestamp to unix seconds', () => {
      const event = makeWideEvent()
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.timestamp).toBe(new Date('2024-01-01T12:00:00.000Z').getTime() / 1000)
    })

    it('maps severity numbers correctly', () => {
      const levels = { debug: 5, info: 9, warn: 13, error: 17 } as const

      for (const [level, expectedSeverity] of Object.entries(levels)) {
        const event = makeWideEvent({ level: level as WideEvent['level'] })
        const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

        expect(result.severity_number).toBe(expectedSeverity)
        expect(result.level).toBe(level)
      }
    })

    it('keeps warn as warn (not warning)', () => {
      const event = makeWideEvent({ level: 'warn' })
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.level).toBe('warn')
    })

    it('uses event message as body', () => {
      const event = makeWideEvent({ message: 'Order created' })
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.body).toBe('Order created')
    })

    it('falls back to action then path for body', () => {
      const eventWithAction = makeWideEvent({ action: 'checkout' })
      expect(toSentryLog(eventWithAction, { dsn: 'https://public@o0.ingest.sentry.io/123' }).body).toBe('checkout')

      const eventWithPath = makeWideEvent({ path: '/api/users' })
      expect(toSentryLog(eventWithPath, { dsn: 'https://public@o0.ingest.sentry.io/123' }).body).toBe('/api/users')
    })

    it('uses default body when no message/action/path', () => {
      const event = makeWideEvent()
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.body).toBe('evlog wide event')
    })

    it('generates a 32-char hex trace_id', () => {
      const event = makeWideEvent()
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.trace_id).toMatch(/^[a-f0-9]{32}$/)
    })

    it('uses event traceId when available', () => {
      const event = makeWideEvent({ traceId: 'abcdef1234567890abcdef1234567890' })
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.trace_id).toBe('abcdef1234567890abcdef1234567890')
    })

    it('includes service as typed attribute', () => {
      const event = makeWideEvent()
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.attributes?.service).toEqual({ value: 'test-service', type: 'string' })
    })

    it('includes sentry.environment attribute', () => {
      const event = makeWideEvent()
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.attributes?.['sentry.environment']).toEqual({ value: 'test', type: 'string' })
    })

    it('uses config environment over event environment', () => {
      const event = makeWideEvent({ environment: 'staging' })
      const result = toSentryLog(event, {
        dsn: 'https://public@o0.ingest.sentry.io/123',
        environment: 'production',
      })

      expect(result.attributes?.['sentry.environment']).toEqual({ value: 'production', type: 'string' })
    })

    it('types attributes correctly', () => {
      const event = makeWideEvent({
        requestId: 'req-123',
        duration: 234,
        ratio: 0.75,
        success: true,
      })
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.attributes?.requestId).toEqual({ value: 'req-123', type: 'string' })
      expect(result.attributes?.duration).toEqual({ value: 234, type: 'integer' })
      expect(result.attributes?.ratio).toEqual({ value: 0.75, type: 'double' })
      expect(result.attributes?.success).toEqual({ value: true, type: 'boolean' })
    })

    it('flattens nested fields into dotted attributes', () => {
      const event = makeWideEvent({
        cart: { items: 3, totalCents: 4999, coupon: { code: 'WINTER' } },
        tags: ['a', 'b'],
        meta: {},
      })
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.attributes?.['cart.items']).toEqual({ value: 3, type: 'integer' })
      expect(result.attributes?.['cart.totalCents']).toEqual({ value: 4999, type: 'integer' })
      expect(result.attributes?.['cart.coupon.code']).toEqual({ value: 'WINTER', type: 'string' })
      expect(result.attributes?.cart).toBeUndefined()
      expect(result.attributes?.tags).toEqual({ value: '["a","b"]', type: 'string' })
      expect(result.attributes?.meta).toEqual({ value: '{}', type: 'string' })
    })

    it('keeps the configured environment and release over flattened event fields', () => {
      const event = makeWideEvent({ sentry: { environment: 'staging', release: '0.0.1' } })
      const result = toSentryLog(event, {
        dsn: 'https://public@o0.ingest.sentry.io/123',
        environment: 'production',
        release: '1.2.3',
      })

      expect(result.attributes?.['sentry.environment']).toEqual({ value: 'production', type: 'string' })
      expect(result.attributes?.['sentry.release']).toEqual({ value: '1.2.3', type: 'string' })
    })

    it('includes custom tags from config as attributes', () => {
      const event = makeWideEvent()
      const result = toSentryLog(event, {
        dsn: 'https://public@o0.ingest.sentry.io/123',
        tags: { team: 'backend', region: 'eu' },
      })

      expect(result.attributes?.team).toEqual({ value: 'backend', type: 'string' })
      expect(result.attributes?.region).toEqual({ value: 'eu', type: 'string' })
    })

    it('excludes traceId and spanId from attributes', () => {
      const event = makeWideEvent({ traceId: 'abc123', spanId: 'def456' })
      const result = toSentryLog(event, { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.attributes?.traceId).toBeUndefined()
      expect(result.attributes?.spanId).toBeUndefined()
    })

    it('attaches the SDK identity to every log', () => {
      const result = toSentryLog(makeWideEvent(), { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.attributes?.['sentry.sdk.name']).toEqual({ value: 'evlog', type: 'string' })
      expect(result.attributes?.['sentry.sdk.version']).toEqual({ value: EVLOG_VERSION, type: 'string' })
    })

    it('sets span_id from the event span', () => {
      const result = toSentryLog(makeWideEvent({ traceId: 'a'.repeat(32), spanId: 'b'.repeat(16) }), { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result.span_id).toBe('b'.repeat(16))
    })

    it('sets the reserved user.id attribute from the wide event user', () => {
      const withUserId = toSentryLog(makeWideEvent({ userId: 'u_1' }), { dsn: 'https://public@o0.ingest.sentry.io/123' })
      expect(withUserId.attributes?.['user.id']).toEqual({ value: 'u_1', type: 'string' })

      const withUserObject = toSentryLog(makeWideEvent({ user: { id: 'u_2' } }), { dsn: 'https://public@o0.ingest.sentry.io/123' })
      expect(withUserObject.attributes?.['user.id']).toEqual({ value: 'u_2', type: 'string' })
    })

    it('omits user.id when the event has no user', () => {
      const result = toSentryLog(makeWideEvent(), { dsn: 'https://public@o0.ingest.sentry.io/123' })
      expect(result.attributes).not.toHaveProperty('user.id')
    })

    it('omits span_id when the event has no span', () => {
      const result = toSentryLog(makeWideEvent(), { dsn: 'https://public@o0.ingest.sentry.io/123' })

      expect(result).not.toHaveProperty('span_id')
    })
  })

  describe('sendToSentry', () => {
    it('sends log to correct Sentry envelope URL', async () => {
      const event = makeWideEvent()

      await sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const [url] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://o123.ingest.sentry.io/api/456/envelope/')
    })

    it('supports DSNs with path prefixes', async () => {
      const event = makeWideEvent()

      await sendToSentry(event, {
        dsn: 'https://public@localhost:8080/sentry/456',
      })

      const [url] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://localhost:8080/sentry/api/456/envelope/')
    })

    it('sets Sentry auth header', async () => {
      const event = makeWideEvent()

      await sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(options.headers).toEqual(expect.objectContaining({
        'X-Sentry-Auth': expect.stringContaining('sentry_key=public'),
      }))
    })

    it('sets Content-Type to application/x-sentry-envelope', async () => {
      const event = makeWideEvent()

      await sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(options.headers).toEqual(expect.objectContaining({
        'Content-Type': 'application/x-sentry-envelope',
      }))
    })

    it('sends valid log envelope payload', async () => {
      const event = makeWideEvent({ level: 'error', message: 'boom' })

      await sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const lines = (options.body as string).split('\n').filter(line => line.length > 0)

      const envelopeHeader = JSON.parse(lines[0])
      expect(envelopeHeader.dsn).toBe('https://public@o123.ingest.sentry.io/456')
      expect(envelopeHeader.sent_at).toBeDefined()

      const itemHeader = JSON.parse(lines[1])
      expect(itemHeader.type).toBe('log')
      expect(itemHeader.item_count).toBe(1)
      expect(itemHeader.content_type).toBe('application/vnd.sentry.items.log+json')

      const itemPayload = JSON.parse(lines[2])
      expect(itemPayload.items).toHaveLength(1)

      const [log] = itemPayload.items
      expect(log.level).toBe('error')
      expect(log.severity_number).toBe(17)
      expect(log.body).toBe('boom')
      expect(log.trace_id).toMatch(/^[a-f0-9]{32}$/)
      expect(log.timestamp).toBeGreaterThan(0)
    })

    it('marks the log item container as version 2, as the official SDK does', async () => {
      await sendToSentry(makeWideEvent({ level: 'info', message: 'hello' }), {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const lines = (options.body as string).split('\n').filter(line => line.length > 0)
      const itemPayload = JSON.parse(lines[2])

      expect(itemPayload.version).toBe(2)
    })

    it('identifies the SDK in the envelope header', async () => {
      await sendToSentry(makeWideEvent({ level: 'info' }), {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const envelopeHeader = JSON.parse(String(options.body).split('\n')[0] ?? '')
      expect(envelopeHeader.sdk).toEqual({ name: 'evlog', version: EVLOG_VERSION })
    })

    it('throws error on non-OK response', async () => {
      fetchSpy.mockResolvedValueOnce(
        new Response('Bad Request', { status: 400, statusText: 'Bad Request' }),
      )

      const event = makeWideEvent()

      await expect(sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })).rejects.toThrow('Sentry API error: 400 Bad Request')
    })
  })

  describe('sendBatchToSentry', () => {
    it('sends multiple logs in a single request', async () => {
      const events = [
        makeWideEvent({ requestId: '1' }),
        makeWideEvent({ requestId: '2' }),
        makeWideEvent({ requestId: '3' }),
      ]

      await sendBatchToSentry(events, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      expect(fetchSpy).toHaveBeenCalledTimes(1)

      const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
      const lines = (options.body as string).split('\n').filter(line => line.length > 0)

      const itemHeader = JSON.parse(lines[1])
      expect(itemHeader.item_count).toBe(3)

      const itemPayload = JSON.parse(lines[2])
      expect(itemPayload.items).toHaveLength(3)
    })

    it('splits more than 100 logs into several envelopes', async () => {
      const events = Array.from({ length: 250 }, (_, index) => makeWideEvent({ requestId: String(index) }))

      await sendBatchToSentry(events, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const counts = fetchSpy.mock.calls.map((call) => {
        const [, options] = call as [string, RequestInit]
        const lines = (options.body as string).split('\n').filter(line => line.length > 0)
        return JSON.parse(lines[1]).item_count
      })
      expect(counts).toEqual([100, 100, 50])
    })

    it('splits logs whose item payload would exceed 1 MiB into several envelopes', async () => {
      const events = Array.from({ length: 3 }, (_, index) => makeWideEvent({ requestId: String(index), payload: 'x'.repeat(400_000) }))

      await sendBatchToSentry(events, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      const bodies = await Promise.all(Array.from({ length: fetchSpy.mock.calls.length }, (_, index) => new Response(getFetchCall(fetchSpy, index).init.body).text()))
      const payloads = bodies.map(body => defined(body.split('\n')[2], 'log item payload'))
      expect(payloads.map(payload => JSON.parse(payload).items.length)).toEqual([2, 1])
      for (const payload of payloads) expect(new TextEncoder().encode(payload).byteLength).toBeLessThanOrEqual(1024 * 1024)
    })

    it('does not send request for empty events array', async () => {
      await sendBatchToSentry([], {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe('timeout handling', () => {
    it('uses default timeout of 5000ms', async () => {
      const event = makeWideEvent()
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')

      await sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
      })

      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 5000)
    })

    it('uses custom timeout when provided', async () => {
      const event = makeWideEvent()
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')

      await sendToSentry(event, {
        dsn: 'https://public@o123.ingest.sentry.io/456',
        timeout: 10000,
      })

      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 10000)
    })
  })

  describe('issues', () => {
    const dsn = 'https://public@o0.ingest.sentry.io/123'
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736'

    function envelopes() {
      return fetchSpy.mock.calls.map((call) => {
        const [, init] = call as [string, RequestInit]
        const [header, item, payload] = String(init.body).split('\n')
        return { header: JSON.parse(header ?? ''), item: JSON.parse(item ?? ''), payload: JSON.parse(payload ?? '') }
      })
    }

    it('identifies the SDK in the error event envelope header', async () => {
      await sendBatchToSentry([makeWideEvent({ level: 'error', traceId, error: { name: 'Error', message: 'boom' } })], { dsn, issues: true })

      const issue = envelopes().find(e => e.item.type === 'event')
      expect(defined(issue, 'issue envelope').header.sdk).toEqual({ name: 'evlog', version: EVLOG_VERSION })
    })

    it('maps an error wide event to a Sentry error event in its trace', () => {
      const result = toSentryErrorEvent(makeWideEvent({
        level: 'error',
        method: 'POST',
        path: '/api/checkout',
        traceId,
        spanId: '00f067aa0ba902b7',
        parentSpanId: 'b7ad6b7169203331',
        version: '1.2.0',
        error: { name: 'PaymentError', message: 'Card declined' },
      }), { dsn, tags: { team: 'payments' } })

      expect(result).toMatchObject({
        level: 'error',
        logger: 'evlog',
        environment: 'test',
        release: '1.2.0',
        transaction: 'POST /api/checkout',
        exception: { values: [{ type: 'PaymentError', value: 'Card declined' }] },
        contexts: { trace: { trace_id: traceId, span_id: '00f067aa0ba902b7', parent_span_id: 'b7ad6b7169203331' } },
        tags: { service: 'test-service', team: 'payments' },
      })
      expect(result.event_id).toMatch(/^[a-f0-9]{32}$/)
    })

    it('shows the wide event fields on the issue, except those it carries elsewhere', () => {
      const result = toSentryErrorEvent(makeWideEvent({
        level: 'error',
        method: 'POST',
        path: '/api/checkout',
        status: 500,
        traceId,
        spanId: '00f067aa0ba902b7',
        version: '1.2.0',
        cart: { items: 3, total: 9999 },
        coupon: undefined,
        error: { name: 'PaymentError', message: 'Card declined', data: { provider: 'stripe' }, why: 'Insufficient funds' },
      }), { dsn })

      expect(result.contexts.evlog).toEqual({
        method: 'POST',
        path: '/api/checkout',
        status: 500,
        cart: { items: 3, total: 9999 },
        error: { name: 'PaymentError', message: 'Card declined', data: { provider: 'stripe' }, why: 'Insufficient funds' },
      })
    })

    it('leaves the stack to the frames and renames the reserved type key', () => {
      const result = toSentryErrorEvent(makeWideEvent({
        level: 'error',
        type: 'webhook',
        error: { name: 'Error', message: 'boom', stack: 'Error: boom\n    at handler (/app/src/webhook.ts:10:5)' },
      }), { dsn })

      expect(result.contexts.evlog).toEqual({ eventType: 'webhook', error: { name: 'Error', message: 'boom' } })
      expect(result.exception.values[0]?.stacktrace?.frames).toHaveLength(1)
    })

    it('shows an error through its own toJSON, as the log does', () => {
      class PaymentError extends Error {
        cardNumber = '4242424242424242'
        override name = 'PaymentError'
        toJSON() {
          return { name: this.name, message: this.message, stack: this.stack }
        }
      }
      const result = toSentryErrorEvent(makeWideEvent({ level: 'error', error: new PaymentError('Card declined') }), { dsn })

      expect(result.contexts.evlog).toEqual({ error: { name: 'PaymentError', message: 'Card declined' } })
    })

    it('keeps an array an error toJSON returns', () => {
      class DeclineError extends Error {
        toJSON() {
          return [{ code: 'DECLINED' }]
        }
      }
      const result = toSentryErrorEvent(makeWideEvent({ level: 'error', error: new DeclineError('Card declined') }), { dsn })

      expect(result.contexts.evlog).toEqual({ error: [{ code: 'DECLINED' }] })
    })

    it('keeps an eventType field the event already carries', () => {
      const result = toSentryErrorEvent(makeWideEvent({
        level: 'error',
        type: 'webhook',
        eventType: 'invoice.paid',
      }), { dsn })

      expect(result.contexts.evlog).toEqual({ eventType: 'invoice.paid', evlogType: 'webhook' })
    })

    it('keeps eventType and evlogType fields the event already carries', () => {
      const result = toSentryErrorEvent(makeWideEvent({
        level: 'error',
        type: 'webhook',
        eventType: 'invoice.paid',
        evlogType: 'billing',
      }), { dsn })

      expect(result.contexts.evlog).toEqual({ eventType: 'invoice.paid', evlogType: 'billing', _evlogType: 'webhook' })
    })

    it('opens issues by default', async () => {
      await sendBatchToSentry([makeWideEvent({ level: 'error', traceId })], { dsn })

      expect(envelopes().map(e => e.item.type)).toEqual(['log', 'event'])
    })

    it('sends only the log envelope when issues are off', async () => {
      await sendBatchToSentry([makeWideEvent({ level: 'error', traceId })], { dsn, issues: false })

      expect(envelopes().map(e => e.item.type)).toEqual(['log'])
    })

    describe('with another Sentry SDK loaded', () => {
      beforeEach(() => {
        resetGlobalRegistry()
        ;(globalThis as { __SENTRY__?: unknown }).__SENTRY__ = {}
      })

      afterEach(() => {
        delete (globalThis as { __SENTRY__?: unknown }).__SENTRY__
        resetGlobalRegistry()
      })

      it('sends no issues when issues is unset, and logs one line per process', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        await sendBatchToSentry([makeWideEvent({ level: 'error', traceId })], { dsn })
        await sendBatchToSentry([makeWideEvent({ level: 'error', traceId })], { dsn })

        expect(envelopes().map(e => e.item.type)).toEqual(['log', 'log'])
        expect(warnSpy).toHaveBeenCalledOnce()
        expect(warnSpy).toHaveBeenCalledWith('[evlog/sentry] Another Sentry SDK is loaded (globalThis.__SENTRY__), so the drain sends no issues and each error is reported once. Set issues: true to send them anyway, or issues: false to hide this line.')
      })

      it('sends issues when issues is true', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        await sendBatchToSentry([makeWideEvent({ level: 'error', traceId })], { dsn, issues: true })

        expect(envelopes().map(e => e.item.type)).toEqual(['log', 'event'])
        expect(warnSpy).not.toHaveBeenCalled()
      })

      it('logs nothing when issues is false', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        await sendBatchToSentry([makeWideEvent({ level: 'error', traceId })], { dsn, issues: false })

        expect(envelopes().map(e => e.item.type)).toEqual(['log'])
        expect(warnSpy).not.toHaveBeenCalled()
      })
    })

    it('opens an issue for error and fatal events, sharing the log trace id', async () => {
      await sendBatchToSentry([
        makeWideEvent({ level: 'info', traceId: 'a'.repeat(32) }),
        makeWideEvent({ level: 'error', traceId, error: { name: 'Error', message: 'boom' } }),
        makeWideEvent({ level: 'fatal' }),
      ], { dsn, issues: true })

      const [logs, ...issues] = envelopes()
      expect(defined(logs, 'log envelope').item.type).toBe('log')
      expect(issues.map(e => e.item.type)).toEqual(['event', 'event'])
      const [errorIssue, fatalIssue] = issues.map(e => e.payload)
      expect(errorIssue.contexts.trace.trace_id).toBe(traceId)
      expect(logs?.payload.items[1].trace_id).toBe(traceId)
      expect(fatalIssue.level).toBe('fatal')
      expect(fatalIssue.contexts.trace.trace_id).toBe(logs?.payload.items[2].trace_id)
      expect(issues[0]?.header.event_id).toBe(errorIssue.event_id)
    })

    it('resends a retried batch with the same issue event id and trace id', async () => {
      const batch = [makeWideEvent({ level: 'error' })]
      await sendBatchToSentry(batch, { dsn, issues: true })
      await sendBatchToSentry(batch, { dsn, issues: true })

      const [firstLogs, firstIssue, retryLogs, retryIssue] = envelopes()
      expect(retryIssue?.payload.event_id).toBe(firstIssue?.payload.event_id)
      expect(retryIssue?.payload.contexts.trace.trace_id).toBe(firstIssue?.payload.contexts.trace.trace_id)
      expect(retryIssue?.payload.contexts.trace.span_id).toBe(firstIssue?.payload.contexts.trace.span_id)
      expect(retryLogs?.payload.items[0].trace_id).toBe(firstLogs?.payload.items[0].trace_id)
    })

    it('classifies by `status` alone, ignoring a legacy `statusCode`', async () => {
      await sendBatchToSentry([
        makeWideEvent({ level: 'error', error: { name: 'EvlogError', message: 'User 8231 not found', status: 404, statusCode: 500 } }),
        makeWideEvent({ level: 'error', error: { name: 'EvlogError', message: 'Database down', status: 503 } }),
      ], { dsn, issues: true })

      const [, ...issues] = envelopes()
      expect(issues.map(e => e.payload.exception.values[0].value)).toEqual(['Database down'])
    })

    it('does not open issues for 4xx errors', async () => {
      await sendBatchToSentry([
        makeWideEvent({ level: 'error', status: 404, error: { name: 'EvlogError', message: 'User 8231 not found', status: 404 } }),
        makeWideEvent({ level: 'error', error: { name: 'H3Error', message: 'Unauthorized', status: 401 } }),
        makeWideEvent({ level: 'error', status: 400, error: { name: 'Error', message: 'Invalid body' } }),
        makeWideEvent({ level: 'error', status: 500, error: { name: 'TypeError', message: 'boom' } }),
        makeWideEvent({ level: 'error', error: { name: 'Error', message: 'job failed' } }),
      ], { dsn, issues: true })

      const [logs, ...issues] = envelopes()
      expect(logs?.payload.items).toHaveLength(5)
      expect(issues.map(e => e.payload.exception.values[0].value)).toEqual(['boom', 'job failed'])
    })

    it('opens an issue for an error with no HTTP status', async () => {
      await sendBatchToSentry([makeWideEvent({ level: 'error', error: { name: 'EvlogError', message: 'Turn could not start' } })], { dsn, issues: true })

      const [, ...issues] = envelopes()
      expect(issues.map(e => e.payload.exception.values[0].value)).toEqual(['Turn could not start'])
    })

    it('sends the error stack as frames, oldest call first', () => {
      const stack = [
        'TypeError: Cannot read properties of undefined',
        '    at getUser (/app/server/api/user.ts:12:5)',
        '    at async handler (/app/server/api/user.ts:30:3)',
        '    at callHandler (/app/node_modules/h3/dist/index.mjs:100:9)',
      ].join('\n')
      const result = toSentryErrorEvent(makeWideEvent({ level: 'error', error: { name: 'TypeError', message: 'x', stack } }), { dsn })

      expect(result.exception.values[0]?.stacktrace?.frames).toEqual([
        { filename: '/app/node_modules/h3/dist/index.mjs', abs_path: '/app/node_modules/h3/dist/index.mjs', function: 'callHandler', lineno: 100, colno: 9, in_app: false },
        { filename: '/app/server/api/user.ts', abs_path: '/app/server/api/user.ts', function: 'async handler', lineno: 30, colno: 3, in_app: true },
        { filename: '/app/server/api/user.ts', abs_path: '/app/server/api/user.ts', function: 'getUser', lineno: 12, colno: 5, in_app: true },
      ])
      expect(result.fingerprint).toBeUndefined()
    })

    it('marks the exception as handled with a generic mechanism, as the SDK does for captureException', () => {
      const withStack = toSentryErrorEvent(makeWideEvent({ level: 'error', error: { name: 'TypeError', message: 'x', stack: 'TypeError: x\n    at f (/app/a.ts:1:1)' } }), { dsn })
      const stackless = toSentryErrorEvent(makeWideEvent({ level: 'fatal' }), { dsn })

      expect(withStack.exception.values[0]?.mechanism).toEqual({ type: 'generic', handled: true })
      expect(stackless.exception.values[0]?.mechanism).toEqual({ type: 'generic', handled: true })
    })

    it('groups a stackless error by type and transaction, not by message', () => {
      const result = toSentryErrorEvent(makeWideEvent({
        level: 'error',
        method: 'GET',
        path: '/api/users/8231',
        error: { name: 'NotFoundError', message: 'User 8231 not found' },
      }), { dsn })

      expect(result.exception.values[0]?.stacktrace).toBeUndefined()
      expect(result.fingerprint).toEqual(['NotFoundError', 'GET /api/users/8231'])
    })

    describe('routeField', () => {
      const requestError = (overrides: Partial<WideEvent> = {}) => makeWideEvent({
        level: 'error',
        method: 'GET',
        path: '/users/1',
        route: '/users/:id',
        status: 500,
        traceId,
        error: { name: 'DatabaseError', message: 'Lookup failed' },
        ...overrides,
      })
      const config = { dsn, routeField: 'route' }

      it('groups stackless errors of one route across paths', () => {
        const issues = ['/users/1', '/users/2'].map(path => toSentryErrorEvent(requestError({ path }), config))

        expect(issues.map(issue => issue.transaction)).toEqual(['GET /users/:id', 'GET /users/:id'])
        expect(issues.map(issue => issue.fingerprint)).toEqual([
          ['DatabaseError', 'GET /users/:id'],
          ['DatabaseError', 'GET /users/:id'],
        ])
      })

      it('ignores a route field on the event when unset', () => {
        const result = toSentryErrorEvent(requestError(), { dsn })

        expect(result.transaction).toBe('GET /users/1')
        expect(result.fingerprint).toEqual(['DatabaseError', 'GET /users/1'])
      })

      it.each([
        ['another route', { route: '/users/:id/orders' }, ['DatabaseError', 'GET /users/:id/orders']],
        ['another method', { method: 'DELETE' }, ['DatabaseError', 'DELETE /users/:id']],
        ['another error type', { error: { name: 'TimeoutError', message: 'Lookup failed' } }, ['TimeoutError', 'GET /users/:id']],
      ])('keeps %s in its own group', (_, overrides, fingerprint) => {
        expect(toSentryErrorEvent(requestError(overrides), config).fingerprint).toEqual(fingerprint)
      })

      it.each([
        ['missing', undefined],
        ['empty', ''],
        ['not a string', 42],
      ])('falls back to the path when the field is %s', (_, route) => {
        const result = toSentryErrorEvent(requestError({ route }), config)

        expect(result.transaction).toBe('GET /users/1')
        expect(result.fingerprint).toEqual(['DatabaseError', 'GET /users/1'])
      })

      it('reads a nested field by its dotted path', () => {
        const result = toSentryErrorEvent(requestError({ route: undefined, http: { route: '/users/:id' } }), { dsn, routeField: 'http.route' })

        expect(result.transaction).toBe('GET /users/:id')
      })

      it('names the transaction of an error with frames and leaves its grouping to the stack', () => {
        const stack = 'DatabaseError: Lookup failed\n    at getUser (/app/src/users.ts:12:5)'
        const result = toSentryErrorEvent(requestError({ error: { name: 'DatabaseError', message: 'Lookup failed', stack } }), config)

        expect(result.transaction).toBe('GET /users/:id')
        expect(result.fingerprint).toBeUndefined()
        expect(result.exception.values[0]?.stacktrace?.frames).toHaveLength(1)
      })

      it('keeps the action of an event without a method', () => {
        const result = toSentryErrorEvent(requestError({ method: undefined, path: undefined, action: 'sync-users' }), config)

        expect(result.transaction).toBe('sync-users')
        expect(result.fingerprint).toEqual(['DatabaseError', 'sync-users'])
      })

      it('leaves the log, the metrics, the issue context and the event as they are', async () => {
        const event = requestError({ durationMs: 42 })
        const before = structuredClone(event)
        const issues = true
        const metrics = true
        await createSentryDrain({ dsn, issues, metrics })({ event })
        await createSentryDrain({ ...config, issues, metrics })({ event })

        const [log, metric, issue, routedLog, routedMetric, routedIssue] = envelopes().map(e => e.payload)
        expect(routedLog).toEqual(log)
        expect(routedMetric).toEqual(metric)
        expect(routedIssue).toEqual({ ...issue, transaction: 'GET /users/:id', fingerprint: ['DatabaseError', 'GET /users/:id'] })
        expect(routedIssue.contexts.evlog.path).toBe('/users/1')
        expect(event).toEqual(before)
      })

      it('groups by the route Hono matched', async () => {
        const app = new Hono<EvlogVariables>()
        app.use(evlog({ drain: createSentryDrain({ ...config, issues: true, metrics: false }) }))
        app.use(async (c, next) => {
          await next()
          c.get('log').set({ route: routePath(c) })
        })
        app.get('/users/:id', c => c.json({ error: 'Lookup failed' }, 500))

        await app.request('/users/1')
        await app.request('/users/2')
        await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(4))

        const sent = envelopes()
        const issues = sent.filter(e => e.item.type === 'event').map(e => e.payload)
        const logs = sent.filter(e => e.item.type === 'log').map(e => e.payload.items[0])
        expect(issues.map(issue => issue.fingerprint)).toEqual([['Error', 'GET /users/:id'], ['Error', 'GET /users/:id']])
        expect(logs.map(log => log.attributes.path.value).sort()).toEqual(['/users/1', '/users/2'])
      })
    })

    it('attaches the user id', () => {
      expect(toSentryErrorEvent(makeWideEvent({ level: 'error', userId: 'u_1' }), { dsn }).user).toEqual({ id: 'u_1' })
      expect(toSentryErrorEvent(makeWideEvent({ level: 'error', user: { id: 'u_2' } }), { dsn }).user).toEqual({ id: 'u_2' })
      expect(toSentryErrorEvent(makeWideEvent({ level: 'error' }), { dsn }).user).toBeUndefined()
    })

    it('resolves when an issue request fails, so a batch retry does not resend the logs', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
        .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' }))

      await expect(sendBatchToSentry([
        makeWideEvent({ level: 'error', error: { name: 'Error', message: 'first' } }),
        makeWideEvent({ level: 'error', error: { name: 'Error', message: 'second' } }),
      ], { dsn, issues: true, retries: 0 })).resolves.toBeUndefined()

      expect(envelopes().map(e => e.item.type)).toEqual(['log', 'event'])
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('skipped 1 more'), expect.any(Error))
    })

    it('rejects without sending issues when the log request fails', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('Bad Gateway', { status: 502, statusText: 'Bad Gateway' }))

      await expect(sendBatchToSentry([makeWideEvent({ level: 'error' })], { dsn, issues: true, retries: 0 }))
        .rejects.toThrow('Sentry API error: 502')
      expect(fetchSpy).toHaveBeenCalledOnce()
    })

    it('sends issue requests one at a time', async () => {
      const inFlight: Array<() => void> = []
      fetchSpy.mockImplementation(() => new Promise<Response>((resolve) => {
        inFlight.push(() => resolve(new Response(null, { status: 200 })))
      }))

      const sending = sendBatchToSentry(Array.from({ length: 5 }, () => makeWideEvent({ level: 'error' })), { dsn, issues: true })
      for (let call = 0; call < 6; call++) {
        await vi.waitFor(() => expect(inFlight).toHaveLength(1))
        defined(inFlight.shift(), 'pending request')()
      }
      await sending

      expect(fetchSpy).toHaveBeenCalledTimes(6)
    })

    it('keeps sending the other issues when Sentry rejects one', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
        .mockResolvedValueOnce(new Response('invalid event', { status: 400 }))
        .mockResolvedValue(new Response(null, { status: 200 }))

      await sendBatchToSentry(Array.from({ length: 3 }, () => makeWideEvent({ level: 'error' })), { dsn, issues: true, retries: 0 })

      expect(envelopes().map(e => e.item.type)).toEqual(['log', 'event', 'event', 'event'])
      expect(consoleSpy).toHaveBeenCalledWith('[evlog/sentry] Sentry rejected an issue:', expect.any(DrainDeliveryError))
    })

    it('skips an issue it cannot serialize and sends the next one', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const cart = { status: 'paid' }
      Object.defineProperty(cart, 'toJSON', {
        value() {
          throw new Error('bad')
        },
      })

      await sendBatchToSentry([
        makeWideEvent({ level: 'error', cart, error: { name: 'Error', message: 'first' } }),
        makeWideEvent({ level: 'error', error: { name: 'Error', message: 'second' } }),
      ], { dsn, issues: true })

      const [logs, ...issues] = envelopes()
      expect(logs?.payload.items).toHaveLength(2)
      expect(issues.map(e => e.payload.exception.values[0].value)).toEqual(['second'])
      expect(consoleSpy).toHaveBeenCalledWith('[evlog/sentry] Could not serialize an issue, skipped it:', expect.any(Error))
    })

    it('reads issues from the drain config', async () => {
      const drain = createSentryDrain({ dsn, issues: true })
      await drain({ event: makeWideEvent({ level: 'error', traceId }) })

      expect(envelopes().map(e => e.item.type)).toEqual(['log', 'event'])
    })
  })

  describe('metrics', () => {
    const dsn = 'https://public@o123.ingest.sentry.io/456'

    function envelopes(): Array<{ header: Record<string, unknown>, item: Record<string, unknown>, payload: { version: number, items: Array<Record<string, unknown>> } }> {
      return fetchSpy.mock.calls.map(([, init]) => {
        const [header, item, payload] = String((init as RequestInit).body).split('\n')
        return { header: JSON.parse(header ?? ''), item: JSON.parse(item ?? ''), payload: JSON.parse(payload ?? '') }
      })
    }

    it('sends no metrics by default', async () => {
      await sendBatchToSentry([makeWideEvent({ durationMs: 42 })], { dsn })

      expect(envelopes().map(e => e.item.type)).toEqual(['log'])
      expect(toSentryMetrics(makeWideEvent({ durationMs: 42 }), { dsn })).toEqual([])
      expect(toSentryMetrics(makeWideEvent({ durationMs: 42 }), { dsn, metrics: false })).toEqual([])
    })

    it('sends durationMs as a trace_metric envelope after the logs with metrics: true', async () => {
      const events = [
        makeWideEvent({ durationMs: 42, method: 'POST', path: '/api/checkout', status: 200, traceId: 'a'.repeat(32), spanId: 'b'.repeat(16) }),
        makeWideEvent({ durationMs: 12.5 }),
        makeWideEvent({ message: 'no duration' }),
      ]

      await sendBatchToSentry(events, { dsn, metrics: true, tags: { team: 'backend' } })

      const [log, metric] = envelopes()
      expect(log?.item.type).toBe('log')
      expect(metric?.header).toMatchObject({ dsn, sdk: { name: 'evlog', version: EVLOG_VERSION } })
      expect(metric?.item).toEqual({ type: 'trace_metric', item_count: 2, content_type: 'application/vnd.sentry.items.trace-metric+json' })
      expect(metric?.payload.version).toBe(2)
      expect(metric?.payload.items).toHaveLength(2)
      expect(metric?.payload.items[0]).toEqual({
        timestamp: new Date('2024-01-01T12:00:00.000Z').getTime() / 1000,
        trace_id: 'a'.repeat(32),
        span_id: 'b'.repeat(16),
        name: 'durationMs',
        type: 'distribution',
        unit: 'millisecond',
        value: 42,
        attributes: {
          level: { value: 'info', type: 'string' },
          service: { value: 'test-service', type: 'string' },
          team: { value: 'backend', type: 'string' },
          method: { value: 'POST', type: 'string' },
          path: { value: '/api/checkout', type: 'string' },
          status: { value: 200, type: 'integer' },
          'sentry.environment': { value: 'test', type: 'string' },
          'sentry.sdk.name': { value: 'evlog', type: 'string' },
          'sentry.sdk.version': { value: EVLOG_VERSION, type: 'string' },
        },
      })
      expect(metric?.payload.items[1]).toMatchObject({ name: 'durationMs', value: 12.5 })
    })

    it('shares the trace id with the log when the event has none', async () => {
      await sendBatchToSentry([makeWideEvent({ durationMs: 5 })], { dsn, metrics: true })

      const [log, metric] = envelopes()
      expect(metric?.payload.items[0]?.trace_id).toBe(log?.payload.items[0]?.trace_id)
    })

    it('sends the listed fields as dotted paths and skips non-numeric values', () => {
      const event = makeWideEvent({ cart: { items: 3, totalCents: 1999, label: 'big' }, ai: { msToFirstChunk: 120 } as never, retries: Number.NaN })

      const metrics = toSentryMetrics(event, { dsn, metrics: ['cart.items', 'cart.label', 'ai.msToFirstChunk', 'retries', 'missing'] })

      expect(metrics.map(m => [m.name, m.value, m.unit])).toEqual([
        ['cart.items', 3, undefined],
        ['ai.msToFirstChunk', 120, undefined],
      ])
    })

    it('gives the millisecond unit to fields ending in Ms', () => {
      const metrics = toSentryMetrics(makeWideEvent({ db: { queryMs: 8 } } as never), { dsn, metrics: ['db.queryMs'] })

      expect(metrics[0]).toMatchObject({ name: 'db.queryMs', unit: 'millisecond', value: 8 })
    })

    it('splits more than 1000 metrics into several envelopes', async () => {
      const events = Array.from({ length: 1500 }, () => makeWideEvent({ durationMs: 1 }))

      await sendBatchToSentry(events, { dsn, metrics: true })

      expect(envelopes().filter(e => e.item.type === 'trace_metric').map(e => e.item.item_count)).toEqual([1000, 500])
    })

    it('does not fail the batch when the metric envelope fails', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
        .mockResolvedValueOnce(new Response('bad', { status: 400 }))

      await expect(sendBatchToSentry([makeWideEvent({ durationMs: 1 })], { dsn, metrics: true, retries: 0 })).resolves.toBeUndefined()
      expect(errorSpy).toHaveBeenCalledOnce()
      expect(String(errorSpy.mock.calls[0]?.[0])).toContain('Failed to send metrics')
    })

    it('skips metrics while Sentry limits the trace_metric category and keeps sending logs', async () => {
      const limitedDsn = 'https://public@o0.ingest.sentry.io/2001'
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      fetchSpy.mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'X-Sentry-Rate-Limits': '60:trace_metric:organization:quota' } }))

      await sendBatchToSentry([makeWideEvent({ durationMs: 1 })], { dsn: limitedDsn, metrics: true })
      await sendBatchToSentry([makeWideEvent({ durationMs: 1 })], { dsn: limitedDsn, metrics: true })

      expect(fetchSpy.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body).split('\n')[1] ?? '').type)).toEqual(['log', 'log'])
      expect(warnSpy).toHaveBeenCalledOnce()
      expect(warnSpy.mock.calls[0]?.[0]).toContain('rate-limits metrics')
    })
  })

  describe('rate limits', () => {
    function itemTypes(): string[] {
      return fetchSpy.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body).split('\n')[1] ?? '').type)
    }

    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('skips issues while Sentry limits error events, keeps sending logs, and resumes after the limit', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1001'
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
        .mockResolvedValueOnce(new Response('limited', { status: 429, headers: { 'X-Sentry-Rate-Limits': '60:error:organization:quota' } }))
        .mockResolvedValue(new Response(null, { status: 200 }))
      const burst = () => Array.from({ length: 50 }, () => makeWideEvent({ level: 'error' }))

      await sendBatchToSentry(burst(), { dsn, issues: true, retries: 0 })
      expect(itemTypes()).toEqual(['log', 'event'])

      await vi.advanceTimersByTimeAsync(30_000)
      await sendBatchToSentry(burst(), { dsn, issues: true, retries: 0 })
      expect(itemTypes()).toEqual(['log', 'event', 'log'])
      expect(warnSpy).toHaveBeenCalledOnce()
      expect(warnSpy.mock.calls[0]?.[0]).toContain('skipped 49 issue(s)')

      await vi.advanceTimersByTimeAsync(30_000)
      await sendBatchToSentry([makeWideEvent({ level: 'error' })], { dsn, issues: true, retries: 0 })
      expect(itemTypes()).toEqual(['log', 'event', 'log', 'log', 'event'])
    })

    it('reads a rate limit announced on an accepted envelope', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1002'
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'X-Sentry-Rate-Limits': '120::organization' } }))
        .mockResolvedValue(new Response(null, { status: 200 }))

      await sendBatchToSentry([makeWideEvent({ level: 'error' })], { dsn, issues: true })

      expect(itemTypes()).toEqual(['log'])
      const error = await sendBatchToSentry([makeWideEvent()], { dsn }).catch(e => e)
      expect(error).toBeInstanceOf(DrainDeliveryError)
      expect(error).toMatchObject({ retryable: true, retryAfterMs: 120_000 })
      expect(fetchSpy).toHaveBeenCalledOnce()
    })

    it('holds a pipeline batch while logs are limited and delivers it once the limit expires', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1003'
      fetchSpy
        .mockResolvedValueOnce(new Response('limited', { status: 429, headers: { 'X-Sentry-Rate-Limits': '90:log_item:project' } }))
        .mockResolvedValue(new Response(null, { status: 200 }))
      const onDropped = vi.fn()
      const drain = createDrainPipeline<{ event: WideEvent }>({ batch: { size: 1 }, onDropped })(
        events => sendBatchToSentry(events.map(c => c.event), { dsn, retries: 0 }),
      )

      drain({ event: makeWideEvent({ requestId: 'kept' }) })
      await vi.advanceTimersByTimeAsync(89_999)
      expect(fetchSpy).toHaveBeenCalledOnce()

      await vi.advanceTimersByTimeAsync(1)
      expect(fetchSpy).toHaveBeenCalledTimes(2)
      expect(onDropped).not.toHaveBeenCalled()
    })

    it('honours a fractional rate-limit delay', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1004'
      fetchSpy.mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'X-Sentry-Rate-Limits': '0.5:log_item:project' } }))

      await sendBatchToSentry([makeWideEvent()], { dsn })
      await expect(sendBatchToSentry([makeWideEvent()], { dsn })).rejects.toMatchObject({ retryAfterMs: 500 })
      expect(fetchSpy).toHaveBeenCalledOnce()

      await vi.advanceTimersByTimeAsync(500)
      await sendBatchToSentry([makeWideEvent()], { dsn })
      expect(fetchSpy).toHaveBeenCalledTimes(2)
    })

    it('does not retry into a limit announced on a 429, even with transport retries on', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1005'
      fetchSpy
        .mockResolvedValueOnce(new Response('limited', { status: 429, headers: { 'X-Sentry-Rate-Limits': '90:log_item:project' } }))
        .mockResolvedValue(new Response(null, { status: 200 }))

      const sending = sendBatchToSentry([makeWideEvent()], { dsn, retries: 2 }).catch(e => e)
      await vi.advanceTimersByTimeAsync(1000)

      expect(await sending).toMatchObject({ status: 429, retryable: true, retryAfterMs: 90_000 })
      expect(fetchSpy).toHaveBeenCalledOnce()
    })

    it('does not retry into a limit another request announced while it waited', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1007'
      fetchSpy
        .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
        .mockResolvedValueOnce(new Response('limited', { status: 429, headers: { 'X-Sentry-Rate-Limits': '90:log_item:project' } }))
        .mockResolvedValue(new Response(null, { status: 200 }))

      const first = sendBatchToSentry([makeWideEvent()], { dsn, retries: 2 }).catch(e => e)
      await vi.advanceTimersByTimeAsync(0)
      const second = sendBatchToSentry([makeWideEvent()], { dsn, retries: 0 }).catch(e => e)
      await vi.advanceTimersByTimeAsync(1000)

      expect(await second).toMatchObject({ status: 429, retryAfterMs: 90_000 })
      expect(await first).toMatchObject({ retryable: true })
      expect((await first).retryAfterMs).toBeGreaterThan(89_000)
      expect(fetchSpy).toHaveBeenCalledTimes(2)
    })

    it('keeps a 400 a rejection when it also announces a limit', async () => {
      const dsn = 'https://public@o0.ingest.sentry.io/1006'
      fetchSpy.mockResolvedValueOnce(new Response('bad envelope', { status: 400, headers: { 'X-Sentry-Rate-Limits': '60:log_item:project' } }))

      await expect(sendBatchToSentry([makeWideEvent()], { dsn, retries: 0 })).rejects.toMatchObject({ status: 400, retryable: false })
    })
  })

  describe('createSentryDrain', () => {
    const createDrainContext = (overrides?: Partial<WideEvent>) => ({
      event: makeWideEvent(overrides),
      request: { method: 'GET', path: '/', requestId: 'r1' },
      headers: {},
    })

    let origNuxtSentryDsn: string | undefined
    let origSentryDsn: string | undefined

    beforeEach(() => {
      origNuxtSentryDsn = process.env.NUXT_SENTRY_DSN
      origSentryDsn = process.env.SENTRY_DSN
      delete process.env.NUXT_SENTRY_DSN
      delete process.env.SENTRY_DSN
    })

    afterEach(() => {
      if (origNuxtSentryDsn === undefined) delete process.env.NUXT_SENTRY_DSN
      else process.env.NUXT_SENTRY_DSN = origNuxtSentryDsn
      if (origSentryDsn === undefined) delete process.env.SENTRY_DSN
      else process.env.SENTRY_DSN = origSentryDsn
    })

    it('returns a callable drain that posts events', async () => {
      const drain = createSentryDrain({ dsn: 'https://public@o123.ingest.sentry.io/456' })
      await drain(createDrainContext())
      expect(fetchSpy).toHaveBeenCalledOnce()
    })

    it('logs error and skips fetch when dsn is missing', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const drain = createSentryDrain()
      await drain(createDrainContext())
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[evlog/sentry] Missing DSN'),
      )
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })
})
