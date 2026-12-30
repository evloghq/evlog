import type { DrainContext, EnrichContext, IngestPayload, WideEvent } from '../../../types'
import { getEnvironment, getGlobalPluginRunner, outputWideEvent, redactWithGlobalConfig, shouldSample } from '../../../logger'
import { filterSafeHeaders } from '../../../utils'

/** What the client ingest route needs from the request and from Nitro, so one implementation serves Nitro v2 and v3. */
export interface IngestRequest {
  header: (name: string) => string | undefined
  headers: Partial<Record<string, string>>
  host: string
  path: string
  readBody: () => Promise<string | undefined>
  enrich: (ctx: EnrichContext) => unknown
  drain: (ctx: DrainContext) => unknown
  /** Runs the drain in the background when the platform supports it; without it the route awaits the drain. */
  waitUntil?: (promise: Promise<unknown>) => void
  fail: (statusCode: number, message: string) => Error
}

const VALID_LEVELS = ['info', 'error', 'warn', 'debug', 'fatal', 'trace'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLogLevel(value: string): value is IngestPayload['level'] {
  return (VALID_LEVELS as readonly string[]).includes(value)
}

function validateOrigin(req: IngestRequest): void {
  const origin = req.header('origin')
  const referer = req.header('referer')
  const { host } = req

  const requestOrigin = origin || referer

  if (!requestOrigin) {
    throw req.fail(403, 'Missing origin header')
  }

  // A sandboxed iframe sends `Origin: null`, which is not a URL.
  const originHost = URL.canParse(requestOrigin) ? new URL(requestOrigin).host : null

  if (originHost !== host) {
    throw req.fail(403, 'Invalid origin')
  }
}

/**
 * Maximum accepted ingest body size in bytes. Client wide events are small;
 * anything larger is rejected before it reaches the enrich/drain pipeline.
 */
const MAX_BODY_BYTES = 32 * 1024

async function readJsonBody(req: IngestRequest): Promise<unknown> {
  const contentLength = Number(req.header('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw req.fail(413, 'Payload too large')
  }

  const raw = await req.readBody()
  if (!raw) {
    throw req.fail(400, 'Invalid request body')
  }
  // Measure actual UTF-8 bytes so multi-byte payloads can't slip past the cap.
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    throw req.fail(413, 'Payload too large')
  }

  try {
    return JSON.parse(raw)
  } catch {
    throw req.fail(400, 'Invalid request body')
  }
}

const ISO_8601_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/

function isValidISOTimestamp(value: string): boolean {
  if (!ISO_8601_REGEX.test(value)) return false
  const date = new Date(value)
  return !Number.isNaN(date.getTime())
}

function validatePayload(req: IngestRequest, body: unknown): IngestPayload {
  if (!isRecord(body)) {
    throw req.fail(400, 'Invalid request body')
  }

  if (body.timestamp === undefined || body.timestamp === null) {
    throw req.fail(400, 'Missing required field: timestamp')
  }

  const { timestamp: rawTimestamp } = body
  let timestamp: string
  if (typeof rawTimestamp === 'number') {
    const minTimestamp = new Date('2000-01-01').getTime()
    const maxTimestamp = Date.now() + 24 * 60 * 60 * 1000
    if (rawTimestamp < minTimestamp || rawTimestamp > maxTimestamp) {
      throw req.fail(400, 'Invalid timestamp: value out of reasonable range')
    }
    timestamp = new Date(rawTimestamp).toISOString()
  } else if (typeof rawTimestamp === 'string') {
    if (!isValidISOTimestamp(rawTimestamp)) {
      throw req.fail(400, 'Invalid timestamp: must be a valid ISO 8601 datetime string')
    }
    timestamp = rawTimestamp
  } else {
    throw req.fail(400, 'Invalid timestamp: must be string or number')
  }

  if (!body.level || typeof body.level !== 'string') {
    throw req.fail(400, 'Missing required field: level')
  }

  if (!isLogLevel(body.level)) {
    throw req.fail(400, `Invalid level: must be one of ${VALID_LEVELS.join(', ')}`)
  }

  return {
    ...body,
    timestamp,
    level: body.level,
  }
}

/**
 * Validates a client wide event and runs it through enrich, stdout and drain.
 *
 * The origin check is CSRF-level protection only: it blocks cross-site browser
 * requests but is trivially satisfied by non-browser clients. Treat ingested
 * events as untrusted input — the route is intentionally unauthenticated.
 */
export async function ingestClientEvent(req: IngestRequest): Promise<void> {
  validateOrigin(req)

  const body = await readJsonBody(req)
  const payload = validatePayload(req, body)
  const env = getEnvironment()

  const { service: _clientService, ...sanitizedPayload } = payload

  const wideEvent: WideEvent = redactWithGlobalConfig({
    ...sanitizedPayload,
    ...env,
    source: 'client',
  })

  const headers = filterSafeHeaders(req.headers)
  const request = { method: 'POST' as const, path: req.path }
  const runner = getGlobalPluginRunner()

  if (runner.hasClientLog) {
    runner.runOnClientLog({
      payload,
      request,
      headers,
    })
  }

  if (!shouldSample(payload.level)) return

  const enrichCtx = {
    event: wideEvent,
    request,
    headers,
    response: { status: 204 },
  }
  try {
    await req.enrich(enrichCtx)
  } catch (err) {
    console.error('[evlog] enrich failed:', err)
  }
  if (runner.hasEnrich) {
    await runner.runEnrich(enrichCtx)
  }

  // Write to stdout once enrichers have run, so client events appear in the
  // console even when no drain is configured, same as server events.
  outputWideEvent(wideEvent)

  const drainCtx = {
    event: wideEvent,
    request,
    headers,
  }
  const drainTasks: Array<Promise<unknown>> = [
    // hookable 6 (Nitro 3) returns undefined when no hook is registered or every hook is synchronous.
    Promise.resolve(req.drain(drainCtx)).catch((err) => {
      console.error('[evlog] drain failed:', err)
    }),
  ]
  if (runner.hasDrain) {
    drainTasks.push(runner.runDrain(drainCtx))
  }
  const drainPromise = Promise.all(drainTasks)

  if (req.waitUntil) {
    req.waitUntil(drainPromise)
  } else {
    await drainPromise
  }
}
