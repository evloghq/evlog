import { randomUUID } from 'node:crypto'
import type { RunEvent } from '@evlog/telemetry'
import { verifyDashboardPassword } from './password'

export const INGEST_QUEUE_KEY = 'evlog:telemetry:ingest:queue'
export const INGEST_LOCK_KEY = 'evlog:telemetry:ingest:lock'

const LOCK_TTL_SECONDS = 120
const DEFAULT_BATCH_SIZE = 500
const DEFAULT_MAX_BATCHES = 20

const TRIM_IF_LOCKED_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  redis.call("ltrim", KEYS[2], tonumber(ARGV[2]), -1)
  return redis.call("llen", KEYS[2])
else
  return -1
end
`

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`

export interface RedisConfig {
  url: string
  token: string
}

export interface BufferedRunEvent {
  event: RunEvent
  receivedAt: string
}

export interface FlushResult {
  configured: boolean
  flushed: number
  dropped: number
  remaining: number
  locked: boolean
}

export interface EnqueueOptions {
  env?: Record<string, string | undefined>
  fetch?: typeof fetch
  now?: () => Date
}

export interface FlushOptions {
  env?: Record<string, string | undefined>
  fetch?: typeof fetch
  batchSize?: number
  maxBatches?: number
  store?: (events: RunEvent[], receivedAt: Date[]) => Promise<void>
}

interface UpstashResponse<T> {
  result?: T
  error?: string
}

/**
 * Resolve Upstash Redis REST credentials from standard Upstash or Vercel KV
 * environment variables. Returns `null` when buffering is not configured so
 * local dev and Redis-free deployments write straight to Postgres.
 */
export function resolveRedisConfig(env: Record<string, string | undefined> = process.env): RedisConfig | null {
  const url = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL)?.trim()
  const token = (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN)?.trim()
  if (!url || !token) return null
  return { url: url.replace(/\/+$/, ''), token }
}

/** Constant-time check for Vercel Cron's `Authorization: Bearer <CRON_SECRET>` header. */
export function isAuthorizedCronRequest(authHeader: string | undefined, cronSecret: string | undefined): boolean {
  if (!authHeader || !cronSecret) return false
  const prefix = 'Bearer '
  if (!authHeader.startsWith(prefix)) return false
  return verifyDashboardPassword(authHeader.slice(prefix.length), cronSecret)
}

async function upstashCommand<T>(
  config: RedisConfig,
  args: Array<string | number>,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const response = await fetchImpl(config.url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  })

  if (!response.ok) {
    throw new Error(`Upstash Redis HTTP ${response.status}`)
  }

  const body = await response.json() as UpstashResponse<T>
  if (body.error) {
    throw new Error(`Upstash Redis error: ${body.error}`)
  }

  return body.result as T
}

function parseBufferedEntry(raw: string): { event: RunEvent, receivedAt: Date } | null {
  try {
    const parsed = JSON.parse(raw) as Partial<BufferedRunEvent>
    if (!parsed || typeof parsed !== 'object' || !parsed.event || typeof parsed.event !== 'object') {
      return null
    }
    if (typeof parsed.event.idempotencyKey !== 'string' || !parsed.event.idempotencyKey) {
      return null
    }
    const receivedAt = typeof parsed.receivedAt === 'string' ? new Date(parsed.receivedAt) : new Date()
    if (Number.isNaN(receivedAt.getTime())) {
      return null
    }
    return { event: parsed.event as RunEvent, receivedAt }
  } catch {
    return null
  }
}

/**
 * Push validated run events onto the Redis ingest list so `POST /api/telemetry/ingest`
 * never wakes a scale-to-zero Postgres compute. Returns `false` when Redis is not
 * configured so the caller can fall back to writing straight to Postgres.
 */
export async function enqueueRunEvents(events: RunEvent[], options: EnqueueOptions = {}): Promise<boolean> {
  const config = resolveRedisConfig(options.env)
  if (!config) return false
  if (events.length === 0) return true

  const receivedAt = (options.now?.() ?? new Date()).toISOString()
  const serialized = events.map(event => JSON.stringify({ event, receivedAt } satisfies BufferedRunEvent))
  await upstashCommand<number>(config, ['RPUSH', INGEST_QUEUE_KEY, ...serialized], options.fetch)
  return true
}

/**
 * Drain buffered run events from Redis into Postgres in batches.
 *
 * Reads from the list head with `LRANGE`, inserts into Postgres (which dedupes
 * on `idempotencyKey`), and trims with `LTRIM` only after the insert commits.
 * A short `SET NX` lock prevents two concurrent flushes from trimming past
 * uncommitted events, and an empty queue returns before touching Postgres.
 */
export async function flushIngestBuffer(options: FlushOptions = {}): Promise<FlushResult> {
  const config = resolveRedisConfig(options.env)
  if (!config) {
    return { configured: false, flushed: 0, dropped: 0, remaining: 0, locked: false }
  }

  const fetchImpl = options.fetch ?? fetch
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE
  const maxBatches = options.maxBatches ?? DEFAULT_MAX_BATCHES
  const store = options.store ?? ((events, receivedAt) => storeRunEvents(events, receivedAt))

  const lockToken = randomUUID()
  const acquired = await upstashCommand<string | null>(
    config,
    ['SET', INGEST_LOCK_KEY, lockToken, 'NX', 'EX', LOCK_TTL_SECONDS],
    fetchImpl,
  )

  if (acquired !== 'OK') {
    return { configured: true, flushed: 0, dropped: 0, remaining: 0, locked: true }
  }

  let flushed = 0
  let dropped = 0
  let remaining = 0
  let flushError: unknown

  try {
    for (let batch = 0; batch < maxBatches; batch++) {
      const raw = await upstashCommand<string[]>(
        config,
        ['LRANGE', INGEST_QUEUE_KEY, 0, batchSize - 1],
        fetchImpl,
      )

      if (!Array.isArray(raw) || raw.length === 0) {
        remaining = 0
        break
      }

      const validEvents: RunEvent[] = []
      const receivedAt: Date[] = []
      let batchDropped = 0

      for (const entry of raw) {
        const parsed = parseBufferedEntry(entry)
        if (parsed) {
          validEvents.push(parsed.event)
          receivedAt.push(parsed.receivedAt)
        } else {
          batchDropped++
        }
      }

      if (validEvents.length > 0) {
        await store(validEvents, receivedAt)
      }

      // Check lock ownership and trim atomically so a flush whose lease expired
      // cannot trim newly appended events; returns post-trim LLEN, or -1 if lost.
      const postTrimLen = await upstashCommand<number>(
        config,
        ['EVAL', TRIM_IF_LOCKED_SCRIPT, 2, INGEST_LOCK_KEY, INGEST_QUEUE_KEY, lockToken, raw.length],
        fetchImpl,
      )

      if (postTrimLen < 0) {
        throw new Error('Ingest flush lock expired before queue trim')
      }

      flushed += validEvents.length
      dropped += batchDropped
      remaining = postTrimLen

      if (raw.length < batchSize || remaining === 0) {
        break
      }
    }
  } catch (err) {
    flushError = err
    throw err
  } finally {
    try {
      await upstashCommand<number>(
        config,
        ['EVAL', RELEASE_LOCK_SCRIPT, 1, INGEST_LOCK_KEY, lockToken],
        fetchImpl,
      )
    } catch (unlockErr) {
      if (!flushError) {
        throw unlockErr
      }
    }
  }

  return { configured: true, flushed, dropped, remaining, locked: false }
}
