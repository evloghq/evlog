import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCommand } from 'citty'
import type { WideEvent } from 'evlog'
import { afterEach, describe, expect, it, vi } from 'vitest'
import logs, { runLogs } from '../src/commands/logs'
import { createContext } from '../src/core/context'
import type { CliContext } from '../src/core/context'
import { buildQuery, createSelection, matchesId, outcomeOf, matchesWhere, parseDuration, parseTime, parseWhere } from '../src/lib/logs/query'
import { formatEvent, formatLine, formatLogsReport } from '../src/lib/logs/render'
import { createStyle } from '../src/core/output'

const NOW = new Date('2026-10-01T12:00:00.000Z')
const tempDirs: string[] = []

function event(overrides: Record<string, unknown>): WideEvent {
  return {
    timestamp: '2026-10-01T11:00:00.000Z',
    level: 'info',
    service: 'shop',
    environment: 'development',
    method: 'GET',
    path: '/api/items',
    status: 200,
    durationMs: 12,
    duration: '12ms',
    requestId: 'aaaaaaaa-0000-4000-8000-000000000001',
    ...overrides,
  } as WideEvent
}

/** Six requests over two days, one of them pretty-printed, in the fs drain's layout. */
const EVENTS: WideEvent[] = [
  event({ timestamp: '2026-09-30T08:00:00.000Z', requestId: 'bbbbbbbb-0000-4000-8000-000000000002', path: '/api/health', durationMs: 2, duration: '2ms' }),
  event({ timestamp: '2026-10-01T10:00:00.000Z', requestId: 'cccccccc-0000-4000-8000-000000000003', method: 'POST', path: '/api/checkout', status: 402, level: 'error', durationMs: 412, duration: '412ms',
    error: { name: 'Error', message: 'Payment processing failed', statusCode: 402, data: { why: 'Card declined by issuer', fix: 'Use another card', link: 'https://docs.example.com/declined' }, stack: 'Error: Payment processing failed\n    at handler (checkout.ts:12:3)\n    at run (h3.mjs:2017:19)' },
    cart: { items: 3, total: 9999 } }),
  event({ timestamp: '2026-10-01T10:30:00.000Z', requestId: 'dddddddd-0000-4000-8000-000000000004', _parentRequestId: 'aaaaaaaa-0000-4000-8000-000000000001', path: '/api/reports', durationMs: 1200, duration: '1.2s', report: { id: 'r-1' } }),
  event({ timestamp: '2026-10-01T11:00:00.000Z', requestId: 'eeeeeeee-0000-4000-8000-000000000005', method: 'POST', path: '/api/refund', status: 200, durationMs: 80, duration: '80ms',
    audit: { action: 'billing.refund', actor: { type: 'user', id: 'usr_42' }, target: { type: 'invoice', id: 'inv_1' }, outcome: 'success' } }),
  event({ timestamp: '2026-10-01T11:30:00.000Z', requestId: 'ffffffff-0000-4000-8000-000000000006', path: '/api/items', status: 500, durationMs: 30, duration: '30ms' }),
  event({ timestamp: '2026-10-01T11:45:00.000Z', requestId: 'aaaaaaaa-0000-4000-8000-000000000001', path: '/api/items', level: 'warn', durationMs: 700, duration: '700ms', user: { id: 'usr_7', plan: 'pro' } }),
]

async function makeSink(): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-'))
  tempDirs.push(cwd)
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
  const dir = join(cwd, '.evlog', 'logs')
  await mkdir(dir, { recursive: true })
  /* The first day is pretty-printed, the way `pretty: true` writes it. */
  await writeFile(join(dir, '2026-09-30.jsonl'), `${JSON.stringify(EVENTS[0], null, 2)}\n`)
  await writeFile(join(dir, '2026-10-01.jsonl'), `${EVENTS.slice(1).map(e => JSON.stringify(e)).join('\n') }\n`)
  return cwd
}

function fakeContext(cwd: string, overrides: Partial<CliContext> = {}): CliContext {
  return createContext({ cwd, env: {}, nodeVersion: 'v22.0.0', tty: false, color: false, columns: 120, ...overrides })
}

function captureStdout(): string[] {
  const out: string[] = []
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    out.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString())
    return true
  }) as typeof process.stdout.write)
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  return out
}

afterEach(async () => {
  vi.restoreAllMocks()
  process.exitCode = undefined
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('parsing', () => {
  it('reads durations with and without a unit', () => {
    expect(parseDuration('500')).toBe(500)
    expect(parseDuration('1.5s')).toBe(1500)
    expect(parseDuration('15m')).toBe(900_000)
    expect(parseDuration('2h')).toBe(7_200_000)
    expect(parseDuration('3d')).toBe(259_200_000)
    expect(parseDuration('soon')).toBeUndefined()
  })

  it('reads --since as a duration back or a date, and refuses the rest', () => {
    expect(parseTime('since', '15m', NOW)?.toISOString()).toBe('2026-10-01T11:45:00.000Z')
    expect(parseTime('since', '2026-09-30', NOW)?.toISOString()).toBe('2026-09-30T00:00:00.000Z')
    expect(parseTime('since', undefined, NOW)).toBeUndefined()
    expect(() => parseTime('since', 'yesterday-ish', NOW)).toThrow(/Invalid --since/)
  })

  it('picks the view from the positional', () => {
    expect(buildQuery({}).view).toBe('recent')
    expect(buildQuery({ what: 'errors' }).view).toBe('errors')
    expect(buildQuery({ what: 'slow' }).view).toBe('slow')
    expect(buildQuery({ what: 'cccccccc' })).toMatchObject({ view: 'trace', id: 'cccccccc' })
  })

  it.each([
    [{ level: 'loud' }, /Unknown level/],
    [{ status: '42' }, /Invalid --status/],
    [{ status: '6xx' }, /Invalid --status/],
    [{ over: 'fast' }, /Invalid --over/],
    [{ limit: '0' }, /Invalid --limit/],
  ])('rejects %o', (args, message) => {
    expect(() => buildQuery(args)).toThrow(message)
  })

  it('reads every --where shape', () => {
    expect(parseWhere('user.id=42')).toEqual({ path: ['user', 'id'], op: '=', value: 42 })
    expect(parseWhere('payment.amount>5000')).toMatchObject({ op: '>', value: 5000 })
    expect(parseWhere('status<=299')).toMatchObject({ op: '<=', value: 299 })
    expect(parseWhere('audit.outcome!=success')).toMatchObject({ op: '!=', value: 'success' })
    expect(parseWhere('error.message~declined')).toMatchObject({ op: '~' })
    expect(parseWhere('path="/a b"')).toMatchObject({ op: '=', value: '/a b' })
    expect(parseWhere('audit')).toEqual({ path: ['audit'], op: 'exists', value: undefined })
    expect(parseWhere('!error')).toEqual({ path: ['error'], op: 'absent', value: undefined })
    expect(parseWhere('cart.items=true')).toMatchObject({ value: true })
  })

  it.each(['', '=1', '!user=1', 'a~[', 'a>>1'])('rejects --where %j', (raw) => {
    expect(() => parseWhere(raw)).toThrow(/Invalid --where/)
  })

  it('compares numbers as numbers, strings as strings, and reaches into objects', () => {
    const e = event({ user: { id: 'usr_7', plan: 'pro' }, cart: { total: 9999 } })
    expect(matchesWhere(e, parseWhere('cart.total>5000'))).toBe(true)
    expect(matchesWhere(e, parseWhere('cart.total>10000'))).toBe(false)
    expect(matchesWhere(e, parseWhere('user.plan=pro'))).toBe(true)
    expect(matchesWhere(e, parseWhere('user.plan!=pro'))).toBe(false)
    expect(matchesWhere(e, parseWhere('user.id~^usr_'))).toBe(true)
    expect(matchesWhere(e, parseWhere('user'))).toBe(true)
    expect(matchesWhere(e, parseWhere('!error'))).toBe(true)
    expect(matchesWhere(e, parseWhere('error'))).toBe(false)
    expect(matchesWhere(e, parseWhere('missing.deep=1'))).toBe(false)
  })

  it('reads a numeric field that arrived as text as the number it is', () => {
    const e = event({ headers: { 'content-length': '10000' }, label: '5kg' })
    expect(matchesWhere(e, parseWhere('headers.content-length>5000'))).toBe(true)
    expect(matchesWhere(e, parseWhere('headers.content-length<5000'))).toBe(false)
    expect(matchesWhere(e, parseWhere('headers.content-length=10000'))).toBe(true)
    /* Text that is not a number is still compared as text, not coerced. */
    expect(matchesWhere(e, parseWhere('label=5kg'))).toBe(true)
    expect(matchesWhere(e, parseWhere('label=5'))).toBe(false)
  })

  it('reads only text that spells a number exactly as a number', () => {
    const e = event({ user: { id: '1234567890123456800' }, zip: '00123', amount: 'n/a', price: '5000.50' })
    /* Past what a double holds, two different ids would compare equal. */
    expect(matchesWhere(e, parseWhere('user.id=1234567890123456789'))).toBe(false)
    expect(matchesWhere(e, parseWhere('user.id=1234567890123456800'))).toBe(true)
    expect(matchesWhere(e, parseWhere('zip=123'))).toBe(false)
    expect(matchesWhere(e, parseWhere('zip=00123'))).toBe(true)
    expect(matchesWhere(e, parseWhere('price>5000.5'))).toBe(false)
    expect(matchesWhere(e, parseWhere('price>=5000.50'))).toBe(true)
  })

  it('never orders text that is not a number against a number', () => {
    const e = event({ amount: 'n/a' })
    expect(matchesWhere(e, parseWhere('amount>5000'))).toBe(false)
    expect(matchesWhere(e, parseWhere('amount<5000'))).toBe(false)
    expect(matchesWhere(e, parseWhere('amount!=5000'))).toBe(true)
    expect(matchesWhere(e, parseWhere('amount=5000'))).toBe(false)
  })

  it('takes several --where clauses and requires all of them', () => {
    const query = buildQuery({ where: ['status=200', 'durationMs>50'] })
    expect(query.where).toHaveLength(2)
    expect(query.filter(event({ status: 200, durationMs: 80 }))).toBe(true)
    expect(query.filter(event({ status: 200, durationMs: 10 }))).toBe(false)
    expect(buildQuery({ where: 'status=200' }).where).toHaveLength(1)
  })

  it('matches an id exactly, or by a prefix of at least eight characters', () => {
    const e = event({ requestId: 'cccccccc-0000-4000-8000-000000000003', traceId: 'trace-1' })
    expect(matchesId(e, 'cccccccc-0000-4000-8000-000000000003')).toBe(true)
    expect(matchesId(e, 'cccccccc')).toBe(true)
    expect(matchesId(e, 'ccc')).toBe(false)
    expect(matchesId(e, 'trace-1')).toBe(true)
  })
})

describe('outcomes and sessions', () => {
  it('tells a recovered turn from a clean one, whatever its status says', () => {
    expect(outcomeOf(event({ eve: { outcome: 'completed' } }))).toBe('completed')
    expect(outcomeOf(event({ level: 'warn', eve: { outcome: 'completed', failedCalls: 1 } }))).toBe('recovered')
    expect(outcomeOf(event({ gen_ai: { tools: [{ name: 'a', success: true }, { name: 'b', success: false }] } }))).toBe('recovered')
    expect(outcomeOf(event({ status: 500, eve: { outcome: 'failed' } }))).toBe('failed')
    expect(outcomeOf(event({ status: 499, eve: { outcome: 'cancelled' } }))).toBe('cancelled')
    expect(outcomeOf(event({ status: 503 }))).toBe('failed')
    expect(outcomeOf(event({}))).toBe('completed')
  })

  const turn = (session: string, at: string, durationMs: number, overrides: Record<string, unknown> = {}) => event({
    timestamp: at,
    durationMs,
    requestId: `${session}:${at}`,
    gen_ai: { conversation: { id: session }, calls: 2, usage: { input_tokens: 100, output_tokens: 10, cache_read: { input_tokens: 80 } }, ...overrides.gen_ai as object },
    eve: { outcome: 'completed', ...overrides.eve as object },
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'gen_ai' && key !== 'eve')),
  })

  function summarize(events: WideEvent[], limit = 10) {
    const query = buildQuery({ what: 'sessions', limit: String(limit) })
    const selection = createSelection(query)
    for (const e of events) if (query.filter(e)) selection.add(e)
    return selection.done()
  }

  it('sums each session over its turns, newest session first', () => {
    const result = summarize([
      turn('s1', '2026-10-01T10:00:02.000Z', 2000, { traceId: 't1', gen_ai: { usage: { input_tokens: 100, output_tokens: 10, cost: 0.001 }, request: { model: 'm1' } } }),
      turn('s2', '2026-10-01T11:00:00.000Z', 500),
      turn('s1', '2026-10-01T10:05:00.000Z', 4000, { level: 'warn', traceId: 't2', eve: { failedCalls: 1 }, error: { code: 'DECLINED', message: 'no' }, gen_ai: { tools: [{ name: 'refund', success: false }] } }),
      event({ requestId: 'no-session' }),
    ])
    expect(result.matched).toBe(3)
    expect(result.sessionsMatched).toBe(2)
    expect(result.sessions!.map(s => s.session)).toEqual(['s2', 's1'])
    const s1 = result.sessions![1]!
    expect(s1).toMatchObject({
      firstAt: '2026-10-01T10:00:00.000Z',
      lastAt: '2026-10-01T10:05:00.000Z',
      elapsedMs: 300_000,
      processingMs: 6000,
      turns: 2,
      outcomes: { completed: 1, recovered: 1, failed: 0, cancelled: 0 },
      failedToolCalls: 1,
      modelCalls: 4,
      toolCalls: 1,
      slowest: { requestId: 's1:2026-10-01T10:05:00.000Z', durationMs: 4000 },
      latestFailure: { outcome: 'recovered', code: 'DECLINED', message: 'no', failedTools: ['refund'] },
      lastRequestId: 's1:2026-10-01T10:05:00.000Z',
      traceIds: ['t2', 't1'],
      models: ['m1'],
    })
    /* One turn reported a cost and the other did not: the sum says so instead of passing for the session's total. */
    expect(s1.cost).toEqual({ usd: 0.001, turnsReporting: 1 })
    expect(s1.tokens).toEqual({ input: 200, output: 20, cacheRead: 80, turnsReporting: 2 })
  })

  it('leaves out what no turn reported instead of writing zero', () => {
    const [only] = summarize([event({ gen_ai: { conversation: { id: 'bare' } } })]).sessions!
    expect(only).not.toHaveProperty('cost')
    expect(only).not.toHaveProperty('tokens')
    expect(only).not.toHaveProperty('modelCalls')
    expect(only!.processingMs).toBe(12)
  })

  const at = (minute: number, failed = false, traceId = `trace${minute}`) => event({
    timestamp: `2026-11-20T10:${String(minute).padStart(2, '0')}:00.000Z`,
    durationMs: 0,
    level: failed ? 'error' : 'info',
    requestId: `request${minute}`,
    traceId,
    eve: { outcome: failed ? 'failed' : 'completed' },
    gen_ai: { conversation: { id: 'A' } },
  })
  const orders = <T>(items: T[]) => [items, [...items].reverse(), [items[2]!, ...items.filter((_, i) => i !== 2)]]

  it('reports the newest failure whatever order the events arrive in', () => {
    for (const events of orders([at(1, true), at(2, true), at(3)])) {
      expect(summarize(events).sessions![0]!.latestFailure).toEqual({ requestId: 'request2', outcome: 'failed' })
    }
  })

  it('keeps the five newest trace ids, ordered by each trace\'s latest turn', () => {
    for (const events of orders([1, 2, 3, 4, 5, 6].map(minute => at(minute)))) {
      expect(summarize(events).sessions![0]!.traceIds).toEqual(['trace6', 'trace5', 'trace4', 'trace3', 'trace2'])
    }
    for (const events of orders([at(1, false, 'A'), at(2, false, 'B'), at(3, false, 'A')])) {
      expect(summarize(events).sessions![0]!.traceIds).toEqual(['A', 'B'])
    }
    const redelivered = { ...at(6), idempotencyKey: 'turn6' }
    const [merged] = summarize([redelivered, at(1), at(2), at(3), redelivered, at(4), at(5)]).sessions!
    expect(merged!.traceIds).toEqual(['trace6', 'trace5', 'trace4', 'trace3', 'trace2'])
    expect(merged!.turns).toBe(6)
    expect(Object.keys(merged!).filter(key => key.endsWith('Ms') && key !== 'elapsedMs' && key !== 'processingMs')).toEqual([])
  })

  it('keeps charges below a millionth of a dollar in the session total', () => {
    const embedding = (minute: number) => turn('u', `2026-10-01T10:0${minute}:00.000Z`, 10, { gen_ai: { usage: { cost: 0.0000004 } } })
    expect(summarize([embedding(1), embedding(2), embedding(3)]).sessions![0]!.cost).toEqual({ usd: 0.0000012, turnsReporting: 3 })
  })

  it('sums only the token counts a turn reported, and counts the turns that did', () => {
    const usage = (minute: number, value: Record<string, unknown> | undefined) => turn('u', `2026-10-01T10:0${minute}:00.000Z`, 10, { gen_ai: { usage: value } })
    const tokensOf = (...events: WideEvent[]) => summarize(events).sessions![0]!.tokens
    expect(tokensOf(usage(1, { cost: 0.001 }))).toBeUndefined()
    expect(tokensOf(usage(1, undefined))).toBeUndefined()
    expect(tokensOf(usage(1, { input_tokens: 30 }))).toEqual({ input: 30, turnsReporting: 1 })
    expect(tokensOf(usage(1, { output_tokens: 7 }))).toEqual({ output: 7, turnsReporting: 1 })
    expect(tokensOf(usage(1, { cache_read: { input_tokens: 5 } }))).toEqual({ cacheRead: 5, turnsReporting: 1 })
    expect(tokensOf(usage(1, { input_tokens: 30, output_tokens: 3 }), usage(2, { cost: 0.002 }), usage(3, { input_tokens: 10 })))
      .toEqual({ input: 40, output: 3, turnsReporting: 2 })
  })

  it('returns at most limit sessions and counts the rest', () => {
    const result = summarize(['a', 'b', 'c'].map((id, i) => turn(id, `2026-10-01T10:0${i}:00.000Z`, 10)), 2)
    expect(result.sessions!.map(s => s.session)).toEqual(['c', 'b'])
    expect(result.sessionsMatched).toBe(3)
  })
})

describe('runLogs', () => {
  it('shows the last events oldest first, across both file formats', async () => {
    const cwd = await makeSink()
    const result = await runLogs(fakeContext(cwd), {}, { now: NOW })
    expect(result.sources).toEqual(['.evlog/logs'])
    expect(result.matched).toBe(6)
    expect(result.events.map(e => e.path)).toEqual(['/api/health', '/api/checkout', '/api/reports', '/api/refund', '/api/items', '/api/items'])
  })

  it('keeps the newest when --limit cuts the list', async () => {
    const cwd = await makeSink()
    const result = await runLogs(fakeContext(cwd), { limit: '2' }, { now: NOW })
    expect(result.events.map(e => e.status)).toEqual([500, 200])
    expect(result.matched).toBe(6)
  })

  it('errors: a failing status, an error level, or an error block', async () => {
    const cwd = await makeSink()
    const result = await runLogs(fakeContext(cwd), { what: 'errors' }, { now: NOW })
    expect(result.events.map(e => [e.path, e.status])).toEqual([['/api/checkout', 402], ['/api/items', 500]])
  })

  it('slow: worst first, above --over', async () => {
    const cwd = await makeSink()
    const slow = await runLogs(fakeContext(cwd), { what: 'slow' }, { now: NOW })
    expect(slow.events.map(e => e.durationMs)).toEqual([1200, 700])
    const slower = await runLogs(fakeContext(cwd), { what: 'slow', over: '1s' }, { now: NOW })
    expect(slower.events.map(e => e.durationMs)).toEqual([1200])
  })

  it('trace: a complete id selects its own request, not the longer ids it is a prefix of', () => {
    const select = (id: string) => {
      const query = buildQuery({ what: id })
      const selection = createSelection(query)
      for (const turn of ['turn_1', ...Array.from({ length: 10 }, (_, i) => `turn_1${i}`)]) {
        const e = event({ requestId: `wrun_demo:${turn}` })
        if (query.filter(e)) selection.add(e)
      }
      return selection.done()
    }
    const exact = select('wrun_demo:turn_1')
    expect(exact.matched).toBe(1)
    expect(exact.events.map(e => e.requestId)).toEqual(['wrun_demo:turn_1'])
    /* No event carries the id whole, so it is still read as a prefix. */
    expect(select('wrun_demo:turn_10').matched).toBe(1)
    expect(select('wrun_demo:turn').matched).toBe(11)
  })

  it('trace: every event carrying the id, by prefix', async () => {
    const cwd = await makeSink()
    const result = await runLogs(fakeContext(cwd), { what: 'aaaaaaaa' }, { now: NOW })
    /* The forked report event links back through `_parentRequestId`. */
    expect(result.events.map(e => e.path)).toEqual(['/api/reports', '/api/items'])
  })

  it('reads up to the window it reports when an event is stamped ahead of now', async () => {
    const cwd = await makeSink()
    await appendFile(join(cwd, '.evlog', 'logs', '2026-10-01.jsonl'), `${JSON.stringify({ timestamp: '2026-10-01T12:01:00.000Z', level: 'info', service: 'shop', path: '/ahead' })}\n`)
    const result = await runLogs(fakeContext(cwd), {}, { now: NOW })
    expect(result.window.until).toBe('2026-10-01T12:00:00.000Z')
    expect(result.events.map(e => e.path)).not.toContain('/ahead')
    expect((await runLogs(fakeContext(cwd), { until: '2026-10-01T12:05:00.000Z' }, { now: NOW })).events.map(e => e.path)).toContain('/ahead')
  })

  it('filters on time, level, path and status class together', async () => {
    const cwd = await makeSink()
    const ctx = fakeContext(cwd)
    /* `since` is inclusive: the checkout at exactly 10:00 is two hours before noon. */
    expect((await runLogs(ctx, { since: '2h' }, { now: NOW })).events.map(e => e.timestamp)).toEqual(['2026-10-01T10:00:00.000Z', '2026-10-01T10:30:00.000Z', '2026-10-01T11:00:00.000Z', '2026-10-01T11:30:00.000Z', '2026-10-01T11:45:00.000Z'])
    expect((await runLogs(ctx, { until: '2026-10-01T10:00:00.000Z' }, { now: NOW })).events).toHaveLength(2)
    expect((await runLogs(ctx, { level: 'warn,error' }, { now: NOW })).events.map(e => e.level)).toEqual(['error', 'warn'])
    expect((await runLogs(ctx, { path: '/api/items', status: '5xx' }, { now: NOW })).events).toHaveLength(1)
    expect((await runLogs(ctx, { status: '402' }, { now: NOW })).events.map(e => e.path)).toEqual(['/api/checkout'])
  })

  it('--where composes with a view', async () => {
    const cwd = await makeSink()
    const ctx = fakeContext(cwd)
    expect((await runLogs(ctx, { where: 'audit.actor.id=usr_42' }, { now: NOW })).events.map(e => e.path)).toEqual(['/api/refund'])
    expect((await runLogs(ctx, { what: 'errors', where: 'error.data.why~declined' }, { now: NOW })).events.map(e => e.status)).toEqual([402])
    expect((await runLogs(ctx, { where: ['!error', 'durationMs>=700'] }, { now: NOW })).events.map(e => e.path)).toEqual(['/api/reports', '/api/items'])
  })

  it('--session keeps one conversation, and a redelivered event shows once', async () => {
    const cwd = await makeSink()
    const turn = (session: string, turnId: string, at: string): WideEvent => event({
      timestamp: at, path: undefined, method: undefined, operation: 'turn', requestId: `${session}:${turnId}`,
      idempotencyKey: `${session}:${turnId}`, gen_ai: { conversation: { id: session } },
    })
    const turns = [
      turn('wrun_A', 'turn_0', '2026-10-01T11:50:00.000Z'),
      turn('wrun_B', 'turn_0', '2026-10-01T11:51:00.000Z'),
      turn('wrun_A', 'turn_1', '2026-10-01T11:52:00.000Z'),
      /* The step that emitted turn_1 was retried, so the drain wrote it again. */
      turn('wrun_A', 'turn_1', '2026-10-01T11:52:00.000Z'),
      /* Without an idempotencyKey, two identical events stay two. */
      event({ timestamp: '2026-10-01T11:53:00.000Z', requestId: 'gggggggg-0000-4000-8000-000000000007' }),
      event({ timestamp: '2026-10-01T11:53:00.000Z', requestId: 'gggggggg-0000-4000-8000-000000000007' }),
    ]
    await appendFile(join(cwd, '.evlog', 'logs', '2026-10-01.jsonl'), `${turns.map(e => JSON.stringify(e)).join('\n')}\n`)
    const ctx = fakeContext(cwd)

    const session = await runLogs(ctx, { session: 'wrun_A' }, { now: NOW })
    expect(session.events.map(e => e.requestId)).toEqual(['wrun_A:turn_0', 'wrun_A:turn_1'])
    const all = await runLogs(ctx, {}, { now: NOW })
    expect(all.matched).toBe(EVENTS.length + 5)
    expect(all.events.filter(e => e.requestId === 'gggggggg-0000-4000-8000-000000000007')).toHaveLength(2)
  })

  it('stats: per route with errors first, then by status class and level', async () => {
    const cwd = await makeSink()
    const result = await runLogs(fakeContext(cwd), { what: 'stats' }, { now: NOW })
    expect(result.events).toEqual([])
    expect(result.matched).toBe(6)
    const stats = result.stats!
    expect(stats.total).toBe(6)
    expect(stats.errors).toBe(2)
    expect(stats.byRoute[0]).toEqual({ route: 'GET /api/items', count: 2, errors: 1, p50: 30, p95: 700 })
    expect(stats.byRoute[1]).toMatchObject({ route: 'POST /api/checkout', count: 1, errors: 1, p50: 412 })
    expect(stats.byStatus).toEqual({ '2xx': 4, '4xx': 1, '5xx': 1 })
    expect(stats.byLevel).toEqual({ info: 4, error: 1, warn: 1 })
  })

  it('reads every app of a workspace when the root has no logs, labelling each event', async () => {
    const root = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-mono-'))
    tempDirs.push(root)
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'mono', workspaces: ['apps/*'] }))
    for (const [app, path, at] of [['web', '/home', '2026-10-01T10:00:00.000Z'], ['api', '/users', '2026-10-01T09:00:00.000Z']] as const) {
      await mkdir(join(root, 'apps', app, '.evlog', 'logs'), { recursive: true })
      await writeFile(join(root, 'apps', app, 'package.json'), JSON.stringify({ name: app }))
      await writeFile(join(root, 'apps', app, '.evlog', 'logs', '2026-10-01.jsonl'), `${JSON.stringify(event({ path, timestamp: at }))}\n`)
    }
    await mkdir(join(root, 'apps', 'docs'))
    const result = await runLogs(fakeContext(root), {}, { now: NOW })
    expect(result.sources).toEqual(['apps/api/.evlog/logs', 'apps/web/.evlog/logs'])
    expect(result.events.map(e => e.path)).toEqual(['/users', '/home'])
    expect(formatLine(createStyle({ color: false }), result.events[0]!)).toMatch(/^\S+  api\s+GET    \/users/)
  })

  it('orders a workspace by time in every view, whatever order the files are read in', async () => {
    const root = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-mono-'))
    tempDirs.push(root)
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'mono', workspaces: ['apps/*'] }))
    const apps = {
      api: [['/a1', '09:00', 100, 'info'], ['/a2', '12:00', 900, 'warn'], ['/a3', '08:00', 900, 'error']],
      web: [['/w1', '10:00', 900, 'debug'], ['/w2', '11:00', 50, 'info'], ['/w3', '08:00', 10, 'info']],
    } as const
    for (const [app, rows] of Object.entries(apps)) {
      await mkdir(join(root, 'apps', app, '.evlog', 'logs'), { recursive: true })
      const lines = rows.map(([path, at, durationMs, level]) => JSON.stringify(event({ path, timestamp: `2026-10-01T${at}:00.000Z`, durationMs, level })))
      await writeFile(join(root, 'apps', app, '.evlog', 'logs', '2026-10-01.jsonl'), `${lines.join('\n')}\n`)
    }
    const ctx = fakeContext(root)

    /* By time: a3 and w3 at 08:00 in the order read, then a1, w1, w2, a2. */
    expect((await runLogs(ctx, { limit: '2' }, { now: NOW })).events.map(e => e.path)).toEqual(['/w2', '/a2'])
    expect((await runLogs(ctx, { what: 'slow', limit: '2' }, { now: NOW })).events.map(e => e.path)).toEqual(['/a3', '/w1'])
    expect(Object.entries((await runLogs(ctx, { what: 'stats' }, { now: NOW })).stats!.byLevel)).toEqual([['error', 1], ['info', 3], ['debug', 1], ['warn', 1]])
  })

  it('reads a memory drain endpoint with --url, and follows it by polling', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-url-'))
    tempDirs.push(cwd)
    const snapshot: WideEvent[] = [EVENTS[1]!, EVENTS[4]!]
    const fetchFn = (() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(snapshot) })) as unknown as typeof fetch
    const result = await runLogs(fakeContext(cwd), { what: 'errors' }, { url: 'http://localhost:3000/_evlog/logs', fetchFn, now: NOW })
    expect(result.sources).toEqual(['http://localhost:3000/_evlog/logs'])
    expect(result.events.map(e => e.status)).toEqual([402, 500])

    const wrapped = (() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ events: snapshot }) })) as unknown as typeof fetch
    expect((await runLogs(fakeContext(cwd), {}, { url: 'http://x', fetchFn: wrapped, now: NOW })).matched).toBe(2)

    const controller = new AbortController()
    const seen: WideEvent[] = []
    const run = runLogs(fakeContext(cwd), {}, {
      url: 'http://x', fetchFn, follow: true, signal: controller.signal, now: NOW,
      onEvent: (e) => {
        seen.push(e)
        if (seen.length === 3) controller.abort()
      },
    })
    await new Promise(resolve => setTimeout(resolve, 50))
    snapshot.push(event({ timestamp: '2026-10-01T11:59:00.000Z', path: '/api/new' }))
    await run
    expect(seen.map(e => e.path)).toEqual(['/api/checkout', '/api/items', '/api/new'])
  })

  it('a failed poll is a gap in the follow, not the end of it', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-url-flaky-'))
    tempDirs.push(cwd)
    const snapshot: WideEvent[] = [EVENTS[0]!]
    let polls = 0
    const flaky = (() => {
      polls += 1
      /* The second call is the first poll: the app is restarting. */
      if (polls === 2) return Promise.reject(new Error('ECONNREFUSED'))
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(snapshot) })
    }) as unknown as typeof fetch

    const controller = new AbortController()
    const seen: WideEvent[] = []
    const run = runLogs(fakeContext(cwd), {}, {
      url: 'http://x', fetchFn: flaky, follow: true, signal: controller.signal, now: NOW,
      onEvent: (e) => {
        seen.push(e)
        if (seen.length === 2) controller.abort()
      },
    })
    await new Promise(resolve => setTimeout(resolve, 50))
    snapshot.push(event({ timestamp: '2026-10-01T11:59:00.000Z', path: '/api/back-up' }))
    await run
    expect(polls).toBeGreaterThanOrEqual(3)
    expect(seen.map(e => e.path)).toEqual(['/api/health', '/api/back-up'])
  })

  it('hands the abort signal to the fetch, so a stalled poll can be interrupted', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-url-signal-'))
    tempDirs.push(cwd)
    const signals: Array<AbortSignal | undefined> = []
    const controller = new AbortController()
    const fetchFn = ((_url: string, init?: { signal?: AbortSignal }) => {
      signals.push(init?.signal)
      if (signals.length === 2) controller.abort()
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([EVENTS[1]!]) })
    }) as unknown as typeof fetch

    await runLogs(fakeContext(cwd), {}, { url: 'http://x', fetchFn, follow: true, signal: controller.signal, pollIntervalMs: 5, now: NOW })

    expect(signals).toHaveLength(2)
    expect(signals.every(signal => signal === controller.signal)).toBe(true)
  })

  it('says when a followed endpoint goes quiet, and when it answers again', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-url-quiet-'))
    tempDirs.push(cwd)
    let calls = 0
    const fetchFn = (() => {
      calls += 1
      /* The first call is the one-shot read; then six dead polls, then it is back. */
      if (calls > 1 && calls <= 7) return Promise.reject(new Error('ECONNREFUSED'))
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([EVENTS[1]!]) })
    }) as unknown as typeof fetch

    const controller = new AbortController()
    const notices: string[] = []
    await runLogs(fakeContext(cwd), {}, {
      url: 'http://x',
      fetchFn,
      follow: true,
      signal: controller.signal,
      pollIntervalMs: 5,
      now: NOW,
      onNotice: (message) => {
        notices.push(message)
        if (notices.length === 2) controller.abort()
      },
    })

    /* One line per outage, not one per poll: the sixth failure is silent. */
    expect(notices).toEqual([
      'no answer from http://x for 5 polls (Could not read events from http://x: ECONNREFUSED) — still trying',
      'http://x is answering again',
    ])
  })

  it('an unreachable --url is a failure with the fix', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-url-down-'))
    tempDirs.push(cwd)
    const down = (() => Promise.reject(new Error('ECONNREFUSED'))) as unknown as typeof fetch
    await expect(runLogs(fakeContext(cwd), {}, { url: 'http://localhost:1', fetchFn: down })).rejects.toThrow(/Could not read events from http:\/\/localhost:1: ECONNREFUSED/)
    const notJson = (() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ hello: 1 }) })) as unknown as typeof fetch
    await expect(runLogs(fakeContext(cwd), {}, { url: 'http://x', fetchFn: notJson })).rejects.toThrow(/not a JSON array/)
  })

  it('reads --dir as given and refuses a project with no sink', async () => {
    const cwd = await makeSink()
    const elsewhere = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-other-'))
    tempDirs.push(elsewhere)
    await writeFile(join(elsewhere, 'package.json'), '{"name":"other"}')
    const result = await runLogs(fakeContext(elsewhere), {}, { dir: join(cwd, '.evlog', 'logs'), now: NOW })
    expect(result.matched).toBe(6)
    await expect(runLogs(fakeContext(elsewhere), {}, { now: NOW })).rejects.toThrow(/No local logs/)
  })

  it('follows: what it already found streams first, then what arrives, until the signal aborts', async () => {
    const cwd = await makeSink()
    const controller = new AbortController()
    const seen: WideEvent[] = []
    const run = runLogs(fakeContext(cwd), { path: '/api/items' }, {
      follow: true,
      signal: controller.signal,
      now: NOW,
      onEvent: (event) => {
        seen.push(event)
        if (seen.length === 3) controller.abort()
      },
    })
    await new Promise(resolve => setTimeout(resolve, 300))
    await appendFile(join(cwd, '.evlog', 'logs', '2026-10-01.jsonl'), `${JSON.stringify(event({ timestamp: '2026-10-01T11:50:00.000Z', path: '/api/other' }))}\n${JSON.stringify(event({ timestamp: '2026-10-01T11:51:00.000Z', path: '/api/items', status: 201 }))}\n`)
    const result = await run
    expect(result.matched).toBe(2)
    /* The two already on disk, oldest first, then the one appended. */
    expect(seen.map(e => e.status)).toEqual([500, 200, 201])
  })
})

describe('rendering', () => {
  const style = createStyle({ color: false })

  it('puts the error, the audit record, or the business fields at the end of the line', () => {
    expect(formatLine(style, EVENTS[1]!)).toMatch(/POST {3}\/api\/checkout\s+402\s+412ms\s+✗ Error: Payment processing failed · Card declined by issuer$/)
    expect(formatLine(style, EVENTS[3]!)).toMatch(/audit billing\.refund user:usr_42 → invoice:inv_1 success$/)
    expect(formatLine(style, EVENTS[5]!)).toMatch(/user\.id=usr_7$/)
  })

  it('shows why, fix and the first frames of the stack for one event', () => {
    const text = formatEvent(style, EVENTS[1]!)
    expect(text).toContain('why      Card declined by issuer')
    expect(text).toContain('fix      Use another card')
    expect(text).toContain('at handler (checkout.ts:12:3)')
    expect(text).toContain('"cart"')
    expect(text).not.toContain('"error"')
  })
})

describe('events that do not have the usual shape', () => {
  const style = createStyle(fakeContext('/tmp'))
  const odd = [
    { timestamp: '2026-10-01T11:00:00.000Z', level: 'info', duration: 12, status: 200, path: '/api/items', method: 'GET' },
    { timestamp: '2026-10-01T11:00:00.000Z' },
    { level: 7, service: 3, method: 5, path: 9, duration: { ms: 1 } },
  ] as unknown as WideEvent[]

  it('prints one line for each', () => {
    expect(formatLine(style, odd[0]!)).toContain('GET    /api/items')
    expect(formatLine(style, odd[0]!)).toMatch(/ {5}12$/)
    expect(odd.map(e => formatLine(style, e).includes('\n'))).toEqual([false, false, false])
  })

  it('prints each in full', () => {
    for (const e of odd) expect(formatEvent(style, e)).toEqual(expect.any(String))
  })

  it('prints every view of a log that holds them', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-odd-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), '{"name":"odd"}')
    await mkdir(join(cwd, '.evlog', 'logs'), { recursive: true })
    await writeFile(join(cwd, '.evlog', 'logs', '2026-10-01.jsonl'), `${odd.map(e => JSON.stringify(e)).join('\n')}\n`)

    for (const what of [undefined, 'errors', 'slow', 'stats']) {
      const result = await runLogs(fakeContext(cwd), { what }, { now: NOW })
      expect(formatLogsReport(fakeContext(cwd), result)).toEqual(expect.any(String))
    }
  })
})

describe('control characters in logged values', () => {
  // The only escape sequences the CLI writes itself are SGR colour codes.
  const ownColors = /\x1B\[[0-9;]*m/g
  const controlChar = /[\x00-\x08\x0A-\x1F\x7F-\x9F]/
  const style = createStyle({ color: true })
  const spoof = '\r\x1B[2K\x1B[32m11:00:00  GET    /admin  200'
  const escaped = '\\r\\u001b[2K\\u001b[32m11:00:00  GET    /admin  200'

  function visibleLines(text: string): string[] {
    return text.replace(ownColors, '').split('\n')
  }

  it('escapes them in the one-line view', () => {
    const lines = [
      formatLine(style, event({ method: `GET${spoof}`, path: `/x${spoof}`, duration: `1ms${spoof}`, user: { id: `u${spoof}` } })),
      formatLine(style, event({ status: undefined, level: `info${spoof}` })),
      formatLine(style, event({ level: 'error', status: 500, error: { name: 'Error', message: `boom${spoof}`, data: { why: `why${spoof}` } } })),
      formatLine(style, event({ audit: { action: `billing.refund${spoof}`, actor: { type: 'user', id: 'usr_42' }, outcome: 'success' } })),
    ]
    for (const line of lines) {
      expect(visibleLines(line)).toHaveLength(1)
      expect(line.replace(ownColors, '')).not.toMatch(controlChar)
      expect(line).toContain(escaped)
    }
  })

  it('escapes them in the full view of one event, fields included', () => {
    const text = formatEvent(style, event({
      level: 'error',
      status: 500,
      requestId: `aaaaaaaa${spoof}`,
      error: { name: 'Error', message: `boom${spoof}`, data: { why: `why\nsecond line` }, stack: `Error: boom\n    at handler${spoof} (checkout.ts:12:3)\n    at run (h3.mjs:2017:19)` },
      note: `n\u009B2K\u007F`,
    }))
    for (const line of visibleLines(text)) expect(line).not.toMatch(controlChar)
    expect(text).toContain(`aaaaaaaa${escaped}`)
    expect(text).toContain('why      why\\nsecond line')
    expect(text).toContain(`at handler${escaped} (checkout.ts:12:3)`)
    expect(text).toMatch(/^ {11}at run \(h3\.mjs:2017:19\)$/m)
    expect(text).toContain('"note": "n\\u009b2K\\u007f"')
  })

  it('escapes them in the stats table', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
    const dir = join(cwd, '.evlog', 'logs')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, '2026-10-01.jsonl'), `${JSON.stringify(event({ path: `/x${spoof}`, level: `info${spoof}` }))}\n`)
    const result = await runLogs(fakeContext(cwd, { color: true }), { what: 'stats' }, { now: NOW })
    const report = formatLogsReport(fakeContext(cwd, { color: true }), result)
    for (const line of visibleLines(report)) expect(line).not.toMatch(controlChar)
    expect(report).toContain(`GET /x${escaped}`)
    expect(report).toContain(`info${escaped} 1`)
  })
})

describe('error status row', () => {
  const style = createStyle({ color: false })
  const failing = (error: Record<string, unknown>) => event({
    level: 'error',
    status: 500,
    error: { name: 'Error', message: 'Payment processing failed', ...error },
  })

  it('shows error.status when only status is set (v3 shape)', () => {
    expect(formatEvent(style, failing({ status: 402 }))).toMatch(/^ {2}status\s+402$/m)
  })

  it('falls back to error.statusCode when status is missing (files written before v3)', () => {
    expect(formatEvent(style, failing({ statusCode: 402 }))).toMatch(/^ {2}status\s+402$/m)
  })

  it('prefers error.status when both are set', () => {
    const text = formatEvent(style, failing({ status: 404, statusCode: 500 }))
    expect(text).toMatch(/^ {2}status\s+404$/m)
    expect(text).not.toMatch(/^ {2}status\s+500$/m)
  })

  it('has no status row when neither field is set', () => {
    expect(formatEvent(style, failing({}))).not.toMatch(/^ {2}status\s/m)
  })
})

describe('logs command', () => {
  it('--json is an envelope with the events and the counts', async () => {
    const cwd = await makeSink()
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header', 'errors'] })
    const payload = JSON.parse(out.join('')) as { view: string, count: number, matched: number, events: Array<{ path: string }> }
    expect(payload.view).toBe('errors')
    expect(payload.count).toBe(2)
    expect(payload.matched).toBe(2)
    expect(payload.events.map(e => e.path)).toEqual(['/api/checkout', '/api/items'])
    expect(process.exitCode).toBeUndefined()
  })

  it('--follow --json keeps --expect and the query filters on appended events', async () => {
    const cwd = await makeSink()
    const file = join(cwd, '.evlog', 'logs', '2026-10-01.jsonl')
    const first = event({ environment: 'production', requestId: 'first' })
    const last = event({ environment: 'production', requestId: 'last' })
    await appendFile(file, `${JSON.stringify(first)}\n`)

    const out = captureStdout()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const run = runCommand(logs, { rawArgs: ['--cwd', cwd, '--follow', '--json', '--expect', 'production', '--level', 'info', '--since', '2026-10-01'] })
    try {
      // The tailer schedules its first poll after recording the current file sizes.
      await vi.waitUntil(() => vi.getTimerCount() > 0)
      const appended = [event({}), { ...last, level: 'warn' }, { ...last, timestamp: '2026-09-30T23:59:59Z' }, last]
      await appendFile(file, `${appended.map(row => JSON.stringify(row)).join('\n')}\n`)
      await vi.advanceTimersToNextTimerAsync()
      await vi.waitUntil(() => vi.getTimerCount() > 0)
    } finally {
      process.emit('SIGINT', 'SIGINT')
      vi.useRealTimers()
      await run
    }
    expect(out.join('').trim().split('\n').map(line => JSON.parse(line))).toEqual([first, last])
  })

  it('a bad flag is a usage error, before any file is read', async () => {
    const cwd = await makeSink()
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header', '--since', 'nope'] })
    expect(JSON.parse(out.join('')).error.code).toBe('cli.LOGS_INVALID_TIME')
    expect(process.exitCode).toBe(2)
  })

  it('stats --json carries the table instead of events', async () => {
    const cwd = await makeSink()
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header', 'stats', '--where', 'status<500'] })
    const payload = JSON.parse(out.join('')) as { view: string, matched: number, events?: unknown, stats: { total: number, byStatus: Record<string, number> } }
    expect(payload.view).toBe('stats')
    expect(payload.events).toBeUndefined()
    expect(payload.stats.total).toBe(5)
    expect(payload.stats.byStatus).toEqual({ '2xx': 4, '4xx': 1 })
  })

  it('applies every --where given, in either spelling', async () => {
    const cwd = await makeSink()
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header', '--where', 'status=200', '--where=path=/api/items'] })
    const payload = JSON.parse(out.join('')) as { matched: number, events: Array<{ requestId: string }> }
    /* Four events have the status and two the path: one has both. */
    expect(payload.matched).toBe(1)
    expect(payload.events.map(e => e.requestId)).toEqual(['aaaaaaaa-0000-4000-8000-000000000001'])
  })

  it('refuses a bad clause even when a later one is valid', async () => {
    const cwd = await makeSink()
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header', '--where', 'a>>1', '--where', 'status=500'] })
    expect(JSON.parse(out.join('')).error.code).toBe('cli.LOGS_INVALID_WHERE')
    expect(process.exitCode).toBe(2)
  })

  it('--json carries an event whose duration is a number as it was written', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-odd-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), '{"name":"odd"}')
    await mkdir(join(cwd, '.evlog', 'logs'), { recursive: true })
    await writeFile(join(cwd, '.evlog', 'logs', '2026-10-01.jsonl'), `${JSON.stringify({ timestamp: '2026-10-01T11:00:00.000Z', level: 'info', path: '/a', duration: 12 })}\n`)
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header'] })
    expect(JSON.parse(out.join('')).events).toEqual([{ timestamp: '2026-10-01T11:00:00.000Z', level: 'info', path: '/a', duration: 12 }])
    expect(process.exitCode).toBeUndefined()
  })

  it('a config it cannot read is a failure, as in map and config', async () => {
    const cwd = await makeSink()
    await writeFile(join(cwd, 'evlog.config.ts'), 'export default {')
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header'] })
    expect(JSON.parse(out.join('')).error.code).toBe('cli.CONFIG_PARSE_FAILED')
    expect(process.exitCode).toBe(1)
  })

  it('no sink is a failure with the fix', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-logs-empty-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), '{"name":"empty"}')
    const out = captureStdout()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--json', '--no-header'] })
    expect(JSON.parse(out.join('')).error.code).toBe('cli.LOGS_NO_SINK')
    expect(process.exitCode).toBe(1)
  })
})

describe('evlog logs --ask', () => {
  /* P(yes) from the state, so the ranking cannot come from file order: the refund ranks first, the 500 second. */
  async function scripted() {
    const { answers, scriptedEvaluate } = await import('@evlog/signals/testing')
    return scriptedEvaluate((_name, _question, state) => {
      const text = JSON.stringify(state)
      return answers.boolean(text.includes('billing.refund') ? 0.97 : text.includes('"status":500') ? 0.7 : 0.1)
    })
  }

  it('ranks the selected events by the probability of yes, one call per event', async () => {
    const cwd = await makeSink()
    const { evaluate, calls } = await scripted()
    const result = await runLogs(fakeContext(cwd), { ask: 'Did this touch money?' }, { now: NOW, evaluate })

    expect(calls).toHaveLength(6)
    expect(calls[0]!.questions.ask).toMatchObject({ type: 'boolean', instructions: 'Did this touch money?' })
    expect(result.asked!.answered.map(a => [a.event.path, a.probability])).toEqual([
      ['/api/refund', 0.97],
      ['/api/items', 0.7],
      ['/api/health', 0.1],
      ['/api/checkout', 0.1],
      ['/api/reports', 0.1],
      ['/api/items', 0.1],
    ].map(([path, p]) => [path, expect.closeTo(p as number, 5)]))
    expect(result.events.every(event => !('signals' in event))).toBe(true)
  })

  it('reports P(yes) without float noise when the answer is no', async () => {
    const cwd = await makeSink()
    const { answers, scriptedEvaluate } = await import('@evlog/signals/testing')
    const { evaluate } = scriptedEvaluate(() => answers.boolean(0.03))
    const result = await runLogs(fakeContext(cwd), { ask: 'q', limit: '1' }, { now: NOW, evaluate })
    expect(result.asked!.answered[0]!.probability).toBe(0.03)
  })

  it('applies the filters before the model sees anything', async () => {
    const cwd = await makeSink()
    const { evaluate, calls } = await scripted()
    const result = await runLogs(fakeContext(cwd), { ask: 'Did this touch money?', what: 'errors' }, { now: NOW, evaluate })
    expect(calls).toHaveLength(2)
    expect(result.asked!.answered.map(a => a.event.path)).toEqual(['/api/items', '/api/checkout'])
  })

  it('asks the model --model names, and the @evlog/signals default without it', async () => {
    const cwd = await makeSink()
    const { evaluate, calls } = await scripted()
    await runLogs(fakeContext(cwd), { ask: 'q', limit: '1', model: 'liquid/d1' }, { now: NOW, evaluate })
    await runLogs(fakeContext(cwd), { ask: 'q', limit: '1' }, { now: NOW, evaluate })
    expect(calls.map(call => call.model)).toEqual(['liquid/d1', 'typesafe-ai/jev'])
  })

  it('refuses --follow and the stats view as usage errors', async () => {
    const cwd = await makeSink()
    await expect(runLogs(fakeContext(cwd), { ask: 'q' }, { now: NOW, follow: true })).rejects.toMatchObject({ code: 'cli.LOGS_ASK_UNSUPPORTED' })
    await expect(runLogs(fakeContext(cwd), { ask: 'q', what: 'stats' }, { now: NOW })).rejects.toMatchObject({ code: 'cli.LOGS_ASK_UNSUPPORTED' })
  })

  it('prints the probability in front of each line, highest first', async () => {
    const cwd = await makeSink()
    const { evaluate } = await scripted()
    const result = await runLogs(fakeContext(cwd), { ask: 'Did this touch money?' }, { now: NOW, evaluate })
    const lines = formatLogsReport(fakeContext(cwd), result).split('\n')
    expect(lines).toContain('ranked by P(yes) · Did this touch money?')
    expect(lines.find(line => line.startsWith('0.97'))).toContain('/api/refund')
    expect(lines.at(-1)).toBe(`model calls 6 · input tokens ${result.asked!.stats.inputTokens}`)
  })

  it('stops at the first failed call instead of ranking with holes, and skips a refused event', async () => {
    const cwd = await makeSink()
    const ai = await import('ai')
    const { answers } = await import('@evlog/signals/testing')
    let n = 0
    const evaluate = (request: { questions: Record<string, unknown> }) => {
      n++
      if (n === 2) return Promise.reject(new ai.Experimental_DecisionRefusalError({ questionIds: ['ask'], provider: 'test', modelId: 'test' }))
      if (n === 4) return Promise.reject(new Error('403 restricted provider'))
      return Promise.resolve({ answers: Object.fromEntries(Object.keys(request.questions).map(k => [k, answers.boolean(0.8)])), modelId: 'test' })
    }
    await expect(runLogs(fakeContext(cwd), { ask: 'q' }, { now: NOW, evaluate })).rejects.toMatchObject({ code: 'cli.LOGS_ASK_FAILED', message: expect.stringContaining('403 restricted provider') })
    expect(n).toBe(4)

    n = 0
    const result = await runLogs(fakeContext(cwd), { ask: 'q', limit: '3' }, { now: NOW, evaluate })
    expect(result.asked!.answered).toHaveLength(2)
    expect(formatLogsReport(fakeContext(cwd), result).split('\n').at(-1)).toMatch(/· 1 not answered$/)
  })

  it('cuts a large field down instead of sending it whole', async () => {
    const cwd = await makeSink()
    const { evaluate, calls } = await scripted()
    await writeFile(join(cwd, '.evlog/logs/2026-10-01.jsonl'), `${JSON.stringify(event({ timestamp: '2026-10-01T11:50:00.000Z', requestId: 'big', path: '/api/upload', body: 'x'.repeat(100_001), items: Array.from({ length: 25 }, (_, i) => i) }))}\n`, { flag: 'a' })
    const result = await runLogs(fakeContext(cwd), { ask: 'q', limit: '1' }, { now: NOW, evaluate })
    expect(result.asked).toMatchObject({ answered: [{ event: { requestId: 'big' } }] })
    const state = calls[0]!.state as { body: string, items: unknown[] }
    expect(state.body).toBe(`${'x'.repeat(256)}… 99745 more characters`)
    expect(state.items).toEqual([...Array.from({ length: 10 }, (_, i) => i), '… 15 more items'])
  })

  it('cuts a stack to 3 lines and its long lines to the string limit', async () => {
    const cwd = await makeSink()
    const { evaluate, calls } = await scripted()
    const stack = ['x'.repeat(100_001), 'at a', 'at b', 'at c', 'at d'].join('\n')
    await writeFile(join(cwd, '.evlog/logs/2026-10-01.jsonl'), `${JSON.stringify(event({ timestamp: '2026-10-01T11:50:00.000Z', requestId: 'stack', level: 'error', error: { message: 'boom', stack } }))}\n`, { flag: 'a' })
    await runLogs(fakeContext(cwd), { ask: 'q', limit: '1' }, { now: NOW, evaluate })
    const sent = (calls[0]!.state as { error: { stack: string } }).error.stack
    expect(sent).toBe(`${'x'.repeat(256)}… 99755 more characters\n… 2 more lines`)
  })

  it('compares a printed duration when no durationMs stands for it', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-ask-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
    await mkdir(join(cwd, '.evlog/logs'), { recursive: true })
    const job = (duration: string) => {
      const { durationMs: _ms, ...rest } = event({ requestId: duration, path: '/jobs/sync', duration })
      return rest
    }
    await writeFile(join(cwd, '.evlog/logs/2026-10-01.jsonl'), `${[job('100ms'), job('900ms')].map(e => JSON.stringify(e)).join('\n')}\n`)
    const { evaluate, calls } = await scripted()
    await runLogs(fakeContext(cwd), { ask: 'q' }, { now: NOW, evaluate })
    expect(calls).toHaveLength(2)
  })

  it('asks separately for events that differ only past what is cut', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-ask-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
    await mkdir(join(cwd, '.evlog/logs'), { recursive: true })
    const items = (last: string) => event({ requestId: last, items: [...Array.from({ length: 11 }, (_, i) => `ord_${i}`), last] })
    await writeFile(join(cwd, '.evlog/logs/2026-10-01.jsonl'), `${[items('ord_a'), items('ord_b')].map(e => JSON.stringify(e)).join('\n')}\n`)
    const { evaluate, calls } = await scripted()
    const result = await runLogs(fakeContext(cwd), { ask: 'q' }, { now: NOW, evaluate })
    expect(calls).toHaveLength(2)
    expect(result.asked).toMatchObject({ shared: 0 })
  })

  it('stops instead of leaving out an event still too large once cut down', async () => {
    const cwd = await makeSink()
    const { evaluate, calls } = await scripted()
    const wide = Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`field${i}`, 'x'.repeat(256)]))
    await writeFile(join(cwd, '.evlog/logs/2026-10-01.jsonl'), `${JSON.stringify(event({ timestamp: '2026-10-01T11:50:00.000Z', requestId: 'big', path: '/api/upload', ...wide }))}\n`, { flag: 'a' })
    await expect(runLogs(fakeContext(cwd), { ask: 'q', limit: '2' }, { now: NOW, evaluate })).rejects.toMatchObject({ code: 'cli.LOGS_ASK_FAILED', message: expect.stringContaining('big is over 100000 characters') })
    expect(calls).toHaveLength(1)
  })

  /* Same route and outcome, different timestamps, ids and a few ms apart: one call. A different order id, or 490ms against 412ms, is another event to the question. */
  async function checkoutSink(): Promise<string> {
    const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-ask-'))
    tempDirs.push(cwd)
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
    await mkdir(join(cwd, '.evlog/logs'), { recursive: true })
    const checkout = (i: number, durationMs: number, order?: string) => event({
      timestamp: `2026-10-01T11:0${i}:00.000Z`,
      requestId: `req-${i}`,
      traceId: `trace-${i}`,
      method: 'POST',
      path: '/api/checkout',
      durationMs,
      duration: `${durationMs}ms`,
      ...(order && { order: { id: order } }),
    })
    const lines = [checkout(1, 412), checkout(2, 419), checkout(3, 415), checkout(4, 490), checkout(5, 412, 'ord_9')]
    await writeFile(join(cwd, '.evlog/logs/2026-10-01.jsonl'), `${lines.map(e => JSON.stringify(e)).join('\n')}\n`)
    return cwd
  }

  it('asks once for events that differ only in timestamps, ids and a few ms, and shares the verdict', async () => {
    const cwd = await checkoutSink()
    const { answers, scriptedEvaluate } = await import('@evlog/signals/testing')
    const { evaluate, calls } = scriptedEvaluate((_name, _question, state) => answers.boolean(JSON.stringify(state).includes('ord_9') ? 0.05 : 0.9))
    const result = await runLogs(fakeContext(cwd), { ask: 'Paid but no order?' }, { now: NOW, evaluate })

    expect(calls).toHaveLength(3)
    expect(result.asked).toMatchObject({ shared: 2, stats: { calls: 3 } })
    expect(result.asked!.answered.map(a => [a.event.requestId, a.probability])).toEqual([
      ['req-1', 0.9],
      ['req-2', 0.9],
      ['req-3', 0.9],
      ['req-4', 0.9],
      ['req-5', 0.05],
    ])
    expect(formatLogsReport(fakeContext(cwd), result).split('\n').at(-1)).toMatch(/· 2 shared a verdict$/)
  })

  it('counts the calls and tokens with --dry-run and sends nothing', async () => {
    const cwd = await checkoutSink()
    const { evaluate, calls } = await scripted()
    const result = await runLogs(fakeContext(cwd), { ask: 'Paid but no order?' }, { now: NOW, evaluate, dryRun: true })

    expect(calls).toHaveLength(0)
    expect(result.asked).toBeUndefined()
    expect(result.estimated).toEqual({ question: 'Paid but no order?', estimate: { events: 5, calls: 3, inputTokens: expect.any(Number) } })
    expect(formatLogsReport(fakeContext(cwd), result).split('\n').at(-1)).toMatch(/^would judge 5 events in 3 model calls, about \d+ input tokens\. Nothing was sent$/)
  })

  it('ranks the events of one request instead of printing them in full', async () => {
    const cwd = await makeSink()
    const { evaluate } = await scripted()
    const result = await runLogs(fakeContext(cwd), { what: 'aaaaaaaa', ask: 'Did this touch money?' }, { now: NOW, evaluate })
    expect(result.asked!.answered.length).toBeGreaterThan(1)
    const lines = formatLogsReport(fakeContext(cwd), result).split('\n')
    expect(lines).toContain('ranked by P(yes) · Did this touch money?')
    expect(lines.at(-1)).toMatch(/^model calls \d+ · input tokens \d+$/)
  })

  it('names the packages to install when @evlog/signals is missing', async () => {
    vi.resetModules()
    vi.doMock('@evlog/signals', () => {
      throw new Error('Cannot find package \'@evlog/signals\'')
    })
    try {
      const { runLogs: run } = await import('../src/commands/logs')
      const cwd = await makeSink()
      await expect(run(fakeContext(cwd), { ask: 'q' }, { now: NOW })).rejects.toMatchObject({ code: 'cli.LOGS_ASK_UNAVAILABLE', fix: expect.stringContaining('pnpm add -D @evlog/cli @evlog/signals \'ai@^7.0.130\'') })
    } finally {
      vi.doUnmock('@evlog/signals')
      vi.resetModules()
    }
  })
})
