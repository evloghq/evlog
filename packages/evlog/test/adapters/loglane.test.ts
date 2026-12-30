import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WideEvent } from '../../src/types'
import { getFetchCall, getFetchHeaders, getFetchJson, mockFetch } from '../helpers/fetch'
import {
  createLoglaneDrain,
  resolveLoglaneUrl,
  sendBatchToLoglane,
  sendToLoglane,
  toLoglaneEvent,
} from '../../src/adapters/loglane'

function createTestEvent(overrides?: Partial<WideEvent>): WideEvent {
  return {
    timestamp: '2026-12-24T09:05:00.000Z',
    level: 'info',
    service: 'checkout-api',
    environment: 'production',
    ...overrides,
  }
}

const ENV_VARS = [
  'NUXT_LOGLANE_INGEST_TOKEN',
  'LOGLANE_INGEST_TOKEN',
  'LOGLANE_API_KEY',
  'NUXT_LOGLANE_DATASET',
  'LOGLANE_DATASET',
  'NUXT_LOGLANE_SERVICE_NAME',
  'LOGLANE_SERVICE_NAME',
  'NUXT_LOGLANE_INGEST_URL',
  'LOGLANE_INGEST_URL',
]

describe('loglane adapter', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    fetchSpy = mockFetch(new Response(null, { status: 202 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    for (const key of ENV_VARS) {
      delete process.env[key]
    }
  })

  describe('resolveLoglaneUrl', () => {
    it('uses Loglane Cloud and the evlog dataset by default', () => {
      expect(resolveLoglaneUrl({})).toBe('https://events.loglane.dev/v1/evlog')
    })

    it('encodes the dataset', () => {
      expect(resolveLoglaneUrl({ dataset: 'my/dataset name' })).toBe('https://events.loglane.dev/v1/my%2Fdataset%20name')
    })

    it('tolerates trailing slashes and blank values', () => {
      expect(resolveLoglaneUrl({ endpoint: 'https://events.logs.example.com///', dataset: 'prod' })).toBe('https://events.logs.example.com/v1/prod')
      expect(resolveLoglaneUrl({ endpoint: '   ', dataset: '   ' })).toBe('https://events.loglane.dev/v1/evlog')
    })
  })

  describe('toLoglaneEvent', () => {
    it('fills the fields Loglane reads and keeps every other field', () => {
      const event = createTestEvent({
        level: 'error',
        method: 'POST',
        path: '/api/checkout',
        status: 500,
        duration: '1.25s',
        durationMs: 1248,
        requestId: 'req_8f2c',
        error: { name: 'PaymentError', message: 'Card declined', why: 'Insufficient funds' },
        user: { id: 'usr_1', plan: 'pro' },
      })

      expect(toLoglaneEvent(event)).toEqual({
        ...event,
        duration: 1248,
        statusCode: 500,
        message: 'Card declined',
      })
    })

    it('parses formatted durations when durationMs is absent', () => {
      expect(toLoglaneEvent(createTestEvent({ duration: '87ms' })).duration).toBe(87)
      expect(toLoglaneEvent(createTestEvent({ duration: '1.50s' })).duration).toBe(1500)
      expect(toLoglaneEvent(createTestEvent({ duration: 42 })).duration).toBe(42)
      expect(toLoglaneEvent(createTestEvent({ duration: 'unknown' })).duration).toBe('unknown')
    })

    it('uses the request line as the message when there is no error', () => {
      const request = { method: 'GET', path: '/health', duration: '42ms' }
      expect(toLoglaneEvent(createTestEvent({ ...request, status: 200 })).message).toBe('GET /health 200')
      expect(toLoglaneEvent(createTestEvent(request)).message).toBe('GET /health')
    })

    it('uses a string error as the message', () => {
      const event = createTestEvent({ method: 'GET', path: '/orders', status: 502, error: 'Connection refused' })
      expect(toLoglaneEvent(event).message).toBe('Connection refused')
    })

    it('leaves message unset when nothing describes the event', () => {
      expect(toLoglaneEvent(createTestEvent({ action: 'cache_warmed' }))).not.toHaveProperty('message')
    })

    it('preserves an explicit message and statusCode', () => {
      const converted = toLoglaneEvent(createTestEvent({
        method: 'POST',
        path: '/api/orders',
        status: 201,
        statusCode: 202,
        message: 'Order queued',
      }))

      expect(converted.message).toBe('Order queued')
      expect(converted.statusCode).toBe(202)
    })
  })

  describe('sendToLoglane', () => {
    it('sends to Loglane Cloud with the ingest token header', async () => {
      await sendToLoglane(createTestEvent(), { apiKey: 'lli_test' })

      expect(getFetchCall(fetchSpy).url).toBe('https://events.loglane.dev/v1/evlog')
      const headers = getFetchHeaders(fetchSpy)
      expect(headers['x-loglane-token']).toBe('lli_test')
      expect(headers['Content-Type']).toBe('application/json')
      expect(getFetchJson<Array<Record<string, unknown>>>(fetchSpy)[0]?.service).toBe('checkout-api')
    })

    it('sends to a self-hosted endpoint with a service override', async () => {
      await sendToLoglane(createTestEvent(), {
        apiKey: 'lli_test',
        endpoint: 'https://events.logs.example.com/',
        dataset: 'prod',
        serviceName: 'checkout',
      })

      expect(getFetchCall(fetchSpy).url).toBe('https://events.logs.example.com/v1/prod')
      expect(getFetchJson<Array<Record<string, unknown>>>(fetchSpy)[0]?.service).toBe('checkout')
    })
  })

  describe('sendBatchToLoglane', () => {
    it('sends multiple events in one request, in order', async () => {
      await sendBatchToLoglane([
        createTestEvent({ requestId: 'req_1' }),
        createTestEvent({ requestId: 'req_2' }),
      ], { apiKey: 'lli_test' })

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const body = getFetchJson<Array<Record<string, unknown>>>(fetchSpy)
      expect(body.map(e => e.requestId)).toEqual(['req_1', 'req_2'])
    })

    it('skips fetch when the batch is empty', async () => {
      await sendBatchToLoglane([], { apiKey: 'lli_test' })
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('throws when apiKey is missing', async () => {
      await expect(sendBatchToLoglane([createTestEvent()], { apiKey: '' })).rejects.toThrow('[evlog/loglane] Missing apiKey')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe('createLoglaneDrain', () => {
    it('resolves config from LOGLANE_* environment variables', async () => {
      process.env.LOGLANE_INGEST_TOKEN = 'lli_env'
      process.env.LOGLANE_DATASET = 'payments'
      process.env.LOGLANE_SERVICE_NAME = 'payments-svc'
      process.env.LOGLANE_INGEST_URL = 'https://events.logs.example.com/'

      await createLoglaneDrain()({ event: createTestEvent() })

      expect(getFetchCall(fetchSpy).url).toBe('https://events.logs.example.com/v1/payments')
      expect(getFetchHeaders(fetchSpy)['x-loglane-token']).toBe('lli_env')
      expect(getFetchJson<Array<Record<string, unknown>>>(fetchSpy)[0]?.service).toBe('payments-svc')
    })

    it('prefers explicit overrides over environment variables', async () => {
      process.env.LOGLANE_INGEST_TOKEN = 'lli_env'
      process.env.LOGLANE_DATASET = 'env-dataset'

      await createLoglaneDrain({ apiKey: 'lli_override', dataset: 'override-dataset' })({ event: createTestEvent() })

      expect(getFetchCall(fetchSpy).url).toBe('https://events.loglane.dev/v1/override-dataset')
      expect(getFetchHeaders(fetchSpy)['x-loglane-token']).toBe('lli_override')
    })

    it('does not send with LOGLANE_API_KEY, which holds a key ingest rejects', async () => {
      process.env.LOGLANE_API_KEY = 'llk_query_key'

      await createLoglaneDrain()({ event: createTestEvent() })

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Set LOGLANE_INGEST_TOKEN env var'))
    })

    it('sends an array of drain contexts in one request', async () => {
      await createLoglaneDrain({ apiKey: 'lli_test' })([
        { event: createTestEvent({ requestId: '1' }) },
        { event: createTestEvent({ requestId: '2' }) },
      ])

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(getFetchJson(fetchSpy)).toHaveLength(2)
    })
  })
})
