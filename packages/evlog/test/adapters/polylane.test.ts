import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WideEvent } from '../../src/types'
import { getFetchCall, getFetchHeaders, getFetchJson, mockFetch } from '../helpers/fetch'
import {
  createPolylaneDrain,
  resolvePolylaneUrl,
  sendBatchToPolylane,
  sendToPolylane,
  toPolylaneEvent,
} from '../../src/adapters/polylane'

function createTestEvent(overrides?: Partial<WideEvent>): WideEvent {
  return {
    timestamp: '2026-12-07T09:05:00.000Z',
    level: 'info',
    service: 'checkout-api',
    environment: 'production',
    ...overrides,
  }
}

const ENV_VARS = [
  'NUXT_POLYLANE_TELEMETRY_TOKEN',
  'POLYLANE_TELEMETRY_TOKEN',
  'NUXT_POLYLANE_API_KEY',
  'POLYLANE_API_KEY',
  'NUXT_POLYLANE_DATASET',
  'POLYLANE_DATASET',
  'NUXT_POLYLANE_SERVICE',
  'POLYLANE_SERVICE',
  'NUXT_POLYLANE_SERVICE_NAME',
  'POLYLANE_SERVICE_NAME',
  'NUXT_POLYLANE_ENDPOINT',
  'POLYLANE_ENDPOINT',
]

describe('polylane adapter', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    fetchSpy = mockFetch(new Response(null, { status: 200 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    for (const key of ENV_VARS) {
      delete process.env[key]
    }
  })

  describe('resolvePolylaneUrl', () => {
    it('uses the default endpoint and dataset', () => {
      expect(resolvePolylaneUrl({})).toBe('https://events.polylane.com/v1/evlog')
    })

    it('uses a custom dataset and encodes special characters', () => {
      expect(resolvePolylaneUrl({ dataset: 'checkout-api' })).toBe('https://events.polylane.com/v1/checkout-api')
      expect(resolvePolylaneUrl({ dataset: 'my/dataset name' })).toBe('https://events.polylane.com/v1/my%2Fdataset%20name')
    })

    it('tolerates custom endpoints with trailing slashes and blank values', () => {
      expect(resolvePolylaneUrl({ endpoint: 'https://events.example.com///', dataset: 'api' })).toBe('https://events.example.com/v1/api')
      expect(resolvePolylaneUrl({ endpoint: '   ', dataset: '   ' })).toBe('https://events.polylane.com/v1/evlog')
    })
  })

  describe('toPolylaneEvent', () => {
    it('prefers numeric durationMs over formatted duration string and adds statusCode and headline message', () => {
      const event = createTestEvent({
        method: 'POST',
        path: '/api/checkout',
        status: 500,
        duration: '1.25s',
        durationMs: 1248,
        requestId: 'req_8f2c',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
        error: { name: 'PaymentError', message: 'Card declined', why: 'Insufficient funds' },
        user: { id: 'usr_1', plan: 'pro' },
      })

      expect(toPolylaneEvent(event)).toEqual({
        timestamp: '2026-12-07T09:05:00.000Z',
        level: 'info',
        service: 'checkout-api',
        environment: 'production',
        method: 'POST',
        path: '/api/checkout',
        status: 500,
        statusCode: 500,
        duration: 1248,
        durationMs: 1248,
        requestId: 'req_8f2c',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
        error: { name: 'PaymentError', message: 'Card declined', why: 'Insufficient funds' },
        user: { id: 'usr_1', plan: 'pro' },
        message: 'POST /api/checkout 500 in 1.25s Card declined',
      })
    })

    it('parses formatted ms and second duration strings when durationMs is absent', () => {
      expect(toPolylaneEvent(createTestEvent({ duration: '87ms' })).duration).toBe(87)
      expect(toPolylaneEvent(createTestEvent({ duration: '1.50s' })).duration).toBe(1500)
      expect(toPolylaneEvent(createTestEvent({ duration: 'unknown' })).duration).toBe('unknown')
    })

    it('preserves numeric duration and formats it in the synthesized message', () => {
      const converted = toPolylaneEvent(createTestEvent({
        method: 'GET',
        path: '/health',
        status: 200,
        duration: 42,
      }))

      expect(converted.duration).toBe(42)
      expect(converted.message).toBe('GET /health 200 in 42ms')
    })

    it('preserves explicit message and explicit statusCode', () => {
      const converted = toPolylaneEvent(createTestEvent({
        method: 'POST',
        path: '/api/orders',
        status: 201,
        statusCode: 202,
        message: 'Order queued',
      }))

      expect(converted.message).toBe('Order queued')
      expect(converted.statusCode).toBe(202)
    })

    it('includes string error in synthesized message and omits message when no headline fields exist', () => {
      const withError = toPolylaneEvent(createTestEvent({ error: 'Connection refused' }))
      expect(withError.message).toBe('Connection refused')

      const bare = toPolylaneEvent(createTestEvent({ action: 'cache_warmed' }))
      expect(bare.message).toBeUndefined()
    })

    it('overrides service when serviceName is provided', () => {
      const converted = toPolylaneEvent(createTestEvent({ service: 'default-app' }), 'billing-worker')
      expect(converted.service).toBe('billing-worker')
    })
  })

  describe('sendToPolylane', () => {
    it('sends to the default endpoint and dataset with token header', async () => {
      await sendToPolylane(createTestEvent({ path: '/api/orders', status: 200 }), {
        apiKey: 'pl_tok_123',
      })

      const { url } = getFetchCall(fetchSpy)
      const headers = getFetchHeaders(fetchSpy)
      const body = getFetchJson<Array<Record<string, unknown>>>(fetchSpy)

      expect(url).toBe('https://events.polylane.com/v1/evlog')
      expect(headers['x-polylane-telemetry-token']).toBe('pl_tok_123')
      expect(headers['Content-Type']).toBe('application/json')
      expect(headers['x-polylane-service']).toBeUndefined()
      expect(body).toHaveLength(1)
      expect(body[0]?.statusCode).toBe(200)
    })

    it('uses custom endpoint, dataset, and serviceName header', async () => {
      await sendToPolylane(createTestEvent(), {
        apiKey: 'pl_tok_123',
        endpoint: 'https://ingest.polylane.internal/',
        dataset: 'checkout-api',
        serviceName: 'checkout',
      })

      const { url } = getFetchCall(fetchSpy)
      const headers = getFetchHeaders(fetchSpy)
      const body = getFetchJson<Array<Record<string, unknown>>>(fetchSpy)

      expect(url).toBe('https://ingest.polylane.internal/v1/checkout-api')
      expect(headers['x-polylane-service']).toBe('checkout')
      expect(body[0]?.service).toBe('checkout')
    })
  })

  describe('sendBatchToPolylane', () => {
    it('sends multiple events in one request', async () => {
      const events = [
        createTestEvent({ requestId: 'req_1' }),
        createTestEvent({ requestId: 'req_2' }),
        createTestEvent({ requestId: 'req_3' }),
      ]

      await sendBatchToPolylane(events, { apiKey: 'pl_tok_123', dataset: 'orders' })

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const body = getFetchJson<Array<Record<string, unknown>>>(fetchSpy)
      expect(body).toHaveLength(3)
      expect(body.map(e => e.requestId)).toEqual(['req_1', 'req_2', 'req_3'])
    })

    it('skips fetch when the batch is empty', async () => {
      await sendBatchToPolylane([], { apiKey: 'pl_tok_123' })
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('throws when apiKey is missing', async () => {
      await expect(sendBatchToPolylane([createTestEvent()], { apiKey: '' })).rejects.toThrow('[evlog/polylane] Missing apiKey')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe('createPolylaneDrain', () => {
    it('resolves config from POLYLANE_* environment variables', async () => {
      process.env.POLYLANE_TELEMETRY_TOKEN = 'env-token'
      process.env.POLYLANE_DATASET = 'payments'
      process.env.POLYLANE_SERVICE = 'payments-svc'
      process.env.POLYLANE_ENDPOINT = 'https://events.staging.polylane.com/'

      const drain = createPolylaneDrain()
      await drain({ event: createTestEvent() })

      const { url } = getFetchCall(fetchSpy)
      const headers = getFetchHeaders(fetchSpy)
      expect(url).toBe('https://events.staging.polylane.com/v1/payments')
      expect(headers['x-polylane-telemetry-token']).toBe('env-token')
      expect(headers['x-polylane-service']).toBe('payments-svc')
    })

    it('falls back to POLYLANE_API_KEY and prefers POLYLANE_TELEMETRY_TOKEN when both are set', async () => {
      process.env.POLYLANE_API_KEY = 'fallback-key'
      const drain = createPolylaneDrain()

      await drain({ event: createTestEvent() })
      expect(getFetchHeaders(fetchSpy, 0)['x-polylane-telemetry-token']).toBe('fallback-key')

      process.env.POLYLANE_TELEMETRY_TOKEN = 'primary-token'
      await drain({ event: createTestEvent() })
      expect(getFetchHeaders(fetchSpy, 1)['x-polylane-telemetry-token']).toBe('primary-token')
    })

    it('prefers explicit overrides over environment variables', async () => {
      process.env.POLYLANE_TELEMETRY_TOKEN = 'env-token'
      process.env.POLYLANE_DATASET = 'env-dataset'

      const drain = createPolylaneDrain({ apiKey: 'override-token', dataset: 'override-dataset' })
      await drain({ event: createTestEvent() })

      expect(getFetchCall(fetchSpy).url).toBe('https://events.polylane.com/v1/override-dataset')
      expect(getFetchHeaders(fetchSpy)['x-polylane-telemetry-token']).toBe('override-token')
    })

    it('skips the request when apiKey is missing', async () => {
      const drain = createPolylaneDrain()

      await drain({ event: createTestEvent() })

      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('accepts an array of drain contexts', async () => {
      const drain = createPolylaneDrain({ apiKey: 'pl_tok_123' })

      await drain([
        { event: createTestEvent({ requestId: '1' }) },
        { event: createTestEvent({ requestId: '2' }) },
      ])

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(getFetchJson(fetchSpy)).toHaveLength(2)
    })
  })
})
