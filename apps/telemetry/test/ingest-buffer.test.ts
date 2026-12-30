import type { RunEvent } from '@evlog/telemetry'
import { describe, expect, it, vi } from 'vitest'
import {
  INGEST_LOCK_KEY,
  INGEST_QUEUE_KEY,
  enqueueRunEvents,
  flushIngestBuffer,
  isAuthorizedCronRequest,
  resolveRedisConfig,
} from '../server/utils/ingest-buffer'

function makeEvent(id: string): RunEvent {
  return {
    event: 'run',
    idempotencyKey: `key-${id}`,
    timestamp: '2026-12-02T12:00:00.000Z',
    command: 'map',
    durationMs: 250,
    outcome: 'success',
    flags: {},
    custom: {},
    tool: { name: 'evlog-cli', version: '1.0.0' },
    env: {
      node: 'v24.0.0',
      ci: false,
      provider: null,
      tty: true,
      agent: null,
      os: 'darwin',
      arch: 'arm64',
      environment: 'production',
    },
  }
}

interface FakeRedisState {
  list: string[]
  lock: string | null
  commands: Array<Array<string | number>>
}

function createFakeUpstashFetch(initialList: string[] = [], initialLock: string | null = null) {
  const state: FakeRedisState = {
    list: [...initialList],
    lock: initialLock,
    commands: [],
  }

  const fetchMock = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
    const args = JSON.parse(String(init?.body)) as Array<string | number>
    state.commands.push(args)
    const [cmd, ...rest] = args

    let result: unknown = null
    if (cmd === 'RPUSH') {
      const [_key, ...values] = rest
      state.list.push(...values.map(String))
      result = state.list.length
    } else if (cmd === 'SET') {
      const [_key, value] = rest
      const hasNx = rest.includes('NX')
      if (hasNx && state.lock !== null) {
        result = null
      } else {
        state.lock = String(value)
        result = 'OK'
      }
    } else if (cmd === 'LRANGE') {
      const start = Number(rest[1])
      const stop = Number(rest[2])
      result = state.list.slice(start, stop + 1)
    } else if (cmd === 'LTRIM') {
      const start = Number(rest[1])
      const stop = Number(rest[2])
      const end = stop < 0 ? state.list.length + stop + 1 : stop + 1
      state.list = state.list.slice(start, end)
      result = 'OK'
    } else if (cmd === 'LLEN') {
      result = state.list.length
    } else if (cmd === 'EVAL') {
      const script = String(rest[0])
      const numKeys = Number(rest[1])
      if (numKeys === 2 && script.includes('ltrim')) {
        const expectedToken = String(rest[4])
        const trimStart = Number(rest[5])
        if (state.lock === expectedToken) {
          state.list = state.list.slice(trimStart)
          result = state.list.length
        } else {
          result = -1
        }
      } else {
        const expectedToken = String(rest[3])
        if (state.lock === expectedToken) {
          state.lock = null
          result = 1
        } else {
          result = 0
        }
      }
    }

    return Promise.resolve(new Response(JSON.stringify({ result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))
  }) as unknown as typeof fetch

  return { state, fetchMock }
}

const REDIS_ENV = {
  UPSTASH_REDIS_REST_URL: 'https://redis.example.upstash.io/',
  UPSTASH_REDIS_REST_TOKEN: 'secret-token',
}

describe('resolveRedisConfig', () => {
  it('prefers UPSTASH_REDIS_REST_* and strips trailing slashes', () => {
    expect(resolveRedisConfig({
      UPSTASH_REDIS_REST_URL: 'https://upstash.example///',
      UPSTASH_REDIS_REST_TOKEN: 'tok-upstash',
      KV_REST_API_URL: 'https://kv.example',
      KV_REST_API_TOKEN: 'tok-kv',
    })).toEqual({ url: 'https://upstash.example', token: 'tok-upstash' })
  })

  it('falls back to Vercel KV_REST_API_* variables', () => {
    expect(resolveRedisConfig({
      KV_REST_API_URL: 'https://kv.example/',
      KV_REST_API_TOKEN: 'tok-kv',
    })).toEqual({ url: 'https://kv.example', token: 'tok-kv' })
  })

  it('returns null when either url or token is missing', () => {
    expect(resolveRedisConfig({})).toBeNull()
    expect(resolveRedisConfig({ UPSTASH_REDIS_REST_URL: 'https://upstash.example' })).toBeNull()
    expect(resolveRedisConfig({ KV_REST_API_TOKEN: 'tok' })).toBeNull()
  })
})

describe('isAuthorizedCronRequest', () => {
  it('accepts an exact Bearer match', () => {
    expect(isAuthorizedCronRequest('Bearer cron-secret-123', 'cron-secret-123')).toBe(true)
  })

  it('rejects missing headers, wrong scheme, or mismatched secrets', () => {
    expect(isAuthorizedCronRequest(undefined, 'cron-secret-123')).toBe(false)
    expect(isAuthorizedCronRequest('Basic cron-secret-123', 'cron-secret-123')).toBe(false)
    expect(isAuthorizedCronRequest('Bearer wrong-secret', 'cron-secret-123')).toBe(false)
    expect(isAuthorizedCronRequest('Bearer cron-secret-123', undefined)).toBe(false)
  })
})

describe('enqueueRunEvents', () => {
  it('returns false when Redis is not configured', async () => {
    const { fetchMock } = createFakeUpstashFetch()
    const buffered = await enqueueRunEvents([makeEvent('1')], { env: {}, fetch: fetchMock })

    expect(buffered).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pushes serialized events with ingest timestamp in a single RPUSH', async () => {
    const { state, fetchMock } = createFakeUpstashFetch()
    const fixedNow = new Date('2026-12-02T12:34:56.000Z')

    const buffered = await enqueueRunEvents([makeEvent('1'), makeEvent('2')], {
      env: REDIS_ENV,
      fetch: fetchMock,
      now: () => fixedNow,
    })

    expect(buffered).toBe(true)
    expect(state.commands).toHaveLength(1)
    expect(state.commands[0]?.[0]).toBe('RPUSH')
    expect(state.commands[0]?.[1]).toBe(INGEST_QUEUE_KEY)
    expect(state.list).toHaveLength(2)
    expect(JSON.parse(state.list[0]!)).toEqual({
      event: makeEvent('1'),
      receivedAt: '2026-12-02T12:34:56.000Z',
    })
  })

  it('surfaces Upstash HTTP failures instead of swallowing them', async () => {
    const failingFetch = vi.fn(() => Promise.resolve(new Response('down', { status: 503 }))) as unknown as typeof fetch

    await expect(enqueueRunEvents([makeEvent('1')], {
      env: REDIS_ENV,
      fetch: failingFetch,
    })).rejects.toThrow('Upstash Redis HTTP 503')
  })
})

describe('flushIngestBuffer', () => {
  it('returns configured: false without touching Postgres when Redis is unset', async () => {
    const store = vi.fn(() => Promise.resolve())
    const result = await flushIngestBuffer({ env: {}, store })

    expect(result).toEqual({ configured: false, flushed: 0, dropped: 0, remaining: 0, locked: false })
    expect(store).not.toHaveBeenCalled()
  })

  it('skips without reading the queue or touching Postgres when another flush holds the lock', async () => {
    const { state, fetchMock } = createFakeUpstashFetch(
      [JSON.stringify({ event: makeEvent('1'), receivedAt: '2026-12-02T12:00:00.000Z' })],
      'other-worker-token',
    )
    const store = vi.fn(() => Promise.resolve())

    const result = await flushIngestBuffer({ env: REDIS_ENV, fetch: fetchMock, store })

    expect(result).toEqual({ configured: true, flushed: 0, dropped: 0, remaining: 0, locked: true })
    expect(store).not.toHaveBeenCalled()
    expect(state.list).toHaveLength(1)
    expect(state.lock).toBe('other-worker-token')
  })

  it('exits without touching Postgres when the queue is empty and releases the lock', async () => {
    const { state, fetchMock } = createFakeUpstashFetch()
    const store = vi.fn(() => Promise.resolve())

    const result = await flushIngestBuffer({ env: REDIS_ENV, fetch: fetchMock, store })

    expect(result).toEqual({ configured: true, flushed: 0, dropped: 0, remaining: 0, locked: false })
    expect(store).not.toHaveBeenCalled()
    expect(state.lock).toBeNull()
  })

  it('flushes buffered events with their original receivedAt timestamps and trims the queue', async () => {
    const { state, fetchMock } = createFakeUpstashFetch()
    await enqueueRunEvents([makeEvent('1'), makeEvent('2')], {
      env: REDIS_ENV,
      fetch: fetchMock,
      now: () => new Date('2026-12-02T10:15:00.000Z'),
    })

    const storedBatches: Array<{ events: RunEvent[], receivedAt: Date[] }> = []
    const result = await flushIngestBuffer({
      env: REDIS_ENV,
      fetch: fetchMock,
      store: (events, receivedAt) => {
        storedBatches.push({ events, receivedAt })
        return Promise.resolve()
      },
    })

    expect(result).toEqual({ configured: true, flushed: 2, dropped: 0, remaining: 0, locked: false })
    expect(storedBatches).toHaveLength(1)
    expect(storedBatches[0]?.events.map(e => e.idempotencyKey)).toEqual(['key-1', 'key-2'])
    expect(storedBatches[0]?.receivedAt.map(d => d.toISOString())).toEqual([
      '2026-12-02T10:15:00.000Z',
      '2026-12-02T10:15:00.000Z',
    ])
    expect(state.list).toEqual([])
    expect(state.lock).toBeNull()
  })

  it('keeps items in Redis and releases the lock when Postgres write fails', async () => {
    const initial = [
      JSON.stringify({ event: makeEvent('1'), receivedAt: '2026-12-02T10:00:00.000Z' }),
      JSON.stringify({ event: makeEvent('2'), receivedAt: '2026-12-02T10:01:00.000Z' }),
    ]
    const { state, fetchMock } = createFakeUpstashFetch(initial)

    await expect(flushIngestBuffer({
      env: REDIS_ENV,
      fetch: fetchMock,
      store: () => Promise.reject(new Error('neon connection timeout')),
    })).rejects.toThrow('neon connection timeout')

    // Events remain intact for the next retry and atomic trim never ran.
    expect(state.list).toEqual(initial)
    expect(state.commands.some(c => c[0] === 'EVAL' && Number(c[2]) === 2)).toBe(false)
    expect(state.commands.some(c => c[0] === 'EVAL' && c[3] === INGEST_LOCK_KEY)).toBe(true)
    expect(state.lock).toBeNull()
  })

  it('refuses to trim newly appended events if the lock lease expired mid-flush', async () => {
    const initial = [JSON.stringify({ event: makeEvent('1'), receivedAt: '2026-12-02T10:00:00.000Z' })]
    const newer = JSON.stringify({ event: makeEvent('2'), receivedAt: '2026-12-02T10:05:00.000Z' })
    const { state, fetchMock } = createFakeUpstashFetch(initial)

    await expect(flushIngestBuffer({
      env: REDIS_ENV,
      fetch: fetchMock,
      store: () => {
        // Simulate lease expiry: another worker takes over, drains key-1, and ingest pushes key-2.
        state.lock = 'second-worker-token'
        state.list = [newer]
        return Promise.resolve()
      },
    })).rejects.toThrow('Ingest flush lock expired before queue trim')

    // The first worker must not trim key-2 or release the second worker's lock.
    expect(state.list).toEqual([newer])
    expect(state.lock).toBe('second-worker-token')
  })

  it('reports remaining events appended between LRANGE and trim', async () => {
    const initial = [JSON.stringify({ event: makeEvent('1'), receivedAt: '2026-12-02T10:00:00.000Z' })]
    const arrivedMidFlush = JSON.stringify({ event: makeEvent('2'), receivedAt: '2026-12-02T10:00:01.000Z' })
    const { state, fetchMock } = createFakeUpstashFetch(initial)

    const result = await flushIngestBuffer({
      env: REDIS_ENV,
      fetch: fetchMock,
      batchSize: 500,
      store: () => {
        state.list.push(arrivedMidFlush)
        return Promise.resolve()
      },
    })

    expect(result).toEqual({ configured: true, flushed: 1, dropped: 0, remaining: 1, locked: false })
    expect(state.list).toEqual([arrivedMidFlush])
  })

  it('drains across multiple batches and reports remaining items when maxBatches is reached', async () => {
    const initial = ['1', '2', '3', '4', '5'].map(id =>
      JSON.stringify({ event: makeEvent(id), receivedAt: '2026-12-02T10:00:00.000Z' }),
    )
    const { state, fetchMock } = createFakeUpstashFetch(initial)
    const inserted: string[] = []

    const result = await flushIngestBuffer({
      env: REDIS_ENV,
      fetch: fetchMock,
      batchSize: 2,
      maxBatches: 2,
      store: (events) => {
        inserted.push(...events.map(e => e.idempotencyKey))
        return Promise.resolve()
      },
    })

    expect(result).toEqual({ configured: true, flushed: 4, dropped: 0, remaining: 1, locked: false })
    expect(inserted).toEqual(['key-1', 'key-2', 'key-3', 'key-4'])
    expect(state.list).toHaveLength(1)
    expect(state.lock).toBeNull()
  })

  it('drops corrupt entries without blocking valid events in the same batch', async () => {
    const initial = [
      '{not-json',
      JSON.stringify({ event: makeEvent('ok'), receivedAt: '2026-12-02T10:00:00.000Z' }),
      JSON.stringify({ event: { missingKey: true }, receivedAt: '2026-12-02T10:00:00.000Z' }),
    ]
    const { state, fetchMock } = createFakeUpstashFetch(initial)
    const inserted: string[] = []

    const result = await flushIngestBuffer({
      env: REDIS_ENV,
      fetch: fetchMock,
      store: (events) => {
        inserted.push(...events.map(e => e.idempotencyKey))
        return Promise.resolve()
      },
    })

    expect(result).toEqual({ configured: true, flushed: 1, dropped: 2, remaining: 0, locked: false })
    expect(inserted).toEqual(['key-ok'])
    expect(state.list).toEqual([])
  })
})
