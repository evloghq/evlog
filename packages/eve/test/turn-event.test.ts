import { execFile } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isError } from '../extension/lib/vendor/logs-query'

const run = promisify(execFile)
const fixture = join(import.meta.dirname, 'fixture')
const nodeMajor = Number(process.versions.node.split('.')[0])

interface TurnEvent {
  [key: string]: unknown
  level: string
  status: number
  requestId: string
  idempotencyKey: string
  traceId?: string
  spanId?: string
  eve: { sessionId: string, turnId: string, outcome: string, failedCalls?: number, caller?: { principalType: string } }
  order: { id: string }
  customer: { email: string }
  audit?: { id: string, action: string, target: { id: string }, context?: { requestId?: string } }
  error?: { name: string, message: string, code: string, status: number, why: string, fix: string, stack: string }
  gen_ai: {
    operation: { name: string }
    conversation: { id: string }
    calls: number
    response: { finish_reasons: string[] }
    usage: { input_tokens: number, output_tokens: number, total_tokens: number }
    tools: Array<{ call_id: string, name: string, kind?: string, success: boolean, outcome?: string, error?: string, code?: string, why?: string, fix?: string }>
  }
}

interface OtlpTrace {
  resourceSpans: Array<{ scopeSpans: Array<{ spans: Array<{ name: string, spanId: string, attributes: Array<{ key: string, value: unknown }> }> }> }>
}

// The fixture agent answers from a scripted model, so `eve eval` drives the
// real extension through eve's runtime without a model provider.
describe.skipIf(nodeMajor < 24)('@evlog/eve turn event', () => {
  const logs = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  let events: TurnEvent[] = []
  let audits: TurnEvent[] = []

  const noOidc = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  const refused = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  const noConnector = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  const OIDC = `e30.${Buffer.from(JSON.stringify({ owner_id: 'team_1', project_id: 'prj_1', environment: 'production' })).toString('base64url')}.fixture-signature`
  const hosted = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  let readsWithoutOidc: TurnEvent[] = []
  let hostedEvents: TurnEvent[] = []
  let readsRefused: TurnEvent[] = []
  let readsWithoutConnector: TurnEvent[] = []
  const batchedOnVercel = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  const batchedLongLived = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  const batchedExcluded = mkdtempSync(join(tmpdir(), 'evlog-eve-'))
  let batchedOnVercelEvents: TurnEvent[] = []
  let batchedExcludedEvents: TurnEvent[] = []
  let batchedLongLivedEvents: TurnEvent[] = []
  const read = (dir: string) => readdirSync(dir).filter(file => file.endsWith('.jsonl')).flatMap(file =>
    readFileSync(join(dir, file), 'utf8').trim().split('\n').map(line => JSON.parse(line) as TurnEvent))
  const evaluate = (dir: string, args: string[], env: Record<string, string> = {}) => {
    const { VERCEL: _vercel, VERCEL_OIDC_TOKEN: _token, ...inherited } = process.env
    return run(join(import.meta.dirname, '../node_modules/.bin/eve'), ['eval', ...args], {
      cwd: fixture,
      // Under Vitest's NODE_ENV=test the fixture agent never reaches its tool.
      env: { ...inherited, NODE_ENV: 'development', EVE_TELEMETRY_DISABLED: '1', EVLOG_FIXTURE_LOGS: dir, ...env },
    })
  }

  beforeAll(async () => {
    // One at a time: eve compiles the fixture into one `.eve/in-process` directory, and runs started
    // together delete each other's build.
    await evaluate(logs, ['--exclude-tag', 'vercel'])
    await evaluate(noOidc, ['--tag', 'vercel'], { EVLOG_FIXTURE_SOURCE: 'vercel', EVLOG_FIXTURE_CONNECTOR: 'vercel/evlog' }).catch(() => {})
    await evaluate(refused, ['--tag', 'vercel'], { EVLOG_FIXTURE_SOURCE: 'vercel', EVLOG_FIXTURE_CONNECTOR: 'vercel/evlog', VERCEL_OIDC_TOKEN: OIDC, EVLOG_FIXTURE_CONNECT_STATUS: '403' }).catch(() => {})
    // On Vercel with nothing configured: auto must not fall back to the (empty) local files.
    await evaluate(noConnector, ['--tag', 'vercel'], { EVLOG_FIXTURE_SOURCE: 'auto', VERCEL: '1', VERCEL_OIDC_TOKEN: OIDC }).catch(() => {})
    await evaluate(hosted, ['refund-ok'], { EVLOG_FIXTURE_HOST_SERVICE: 'web' })
    await evaluate(batchedOnVercel, ['refund-ok'], { EVLOG_FIXTURE_HOST_BATCH: '1', VERCEL: '1' })
    await evaluate(batchedExcluded, ['refund-ok'], { EVLOG_FIXTURE_HOST_BATCH: '1', EVLOG_FIXTURE_EXCLUDE: '/agents/**', VERCEL: '1' })
    await evaluate(batchedLongLived, ['refund-ok'], { EVLOG_FIXTURE_HOST_BATCH: '1' })
    hostedEvents = read(hosted).filter(event => !event.audit)
    batchedOnVercelEvents = read(batchedOnVercel)
    batchedExcludedEvents = read(batchedExcluded)
    batchedLongLivedEvents = read(batchedLongLived)
    const all = read(logs)
    events = all.filter(event => !event.audit)
    audits = all.filter(event => event.audit)
    readsWithoutOidc = read(noOidc)
    readsRefused = read(refused)
    readsWithoutConnector = read(noConnector)
  }, 180_000)

  afterAll(() => {
    for (const dir of [logs, noOidc, refused, hosted, noConnector, batchedOnVercel, batchedExcluded, batchedLongLived]) rmSync(dir, { recursive: true, force: true })
  })

  it('names each turn with the mount\'s service, also when the host app initialised evlog first', () => {
    expect(events.map(event => event.service)).toEqual(events.map(() => 'refund-agent'))
    expect(hostedEvents.map(event => event.service)).toEqual(['refund-agent'])
  })

  // The fixture's host batch waits 60 seconds and the eval process exits with process.exit,
  // so the turn reaches the files only when the hook delivered it before the turn moved on.
  it('delivers the turn through a batched drain the host app owns before a serverless function ends', () => {
    expect(batchedOnVercelEvents.filter(event => !event.audit).map(event => event.order?.id)).toEqual(['9001'])
    expect(batchedOnVercelEvents.filter(event => event.audit).map(event => event.audit?.target.id)).toEqual(['9001'])
  })

  it('delivers the audits of an excluded turn through that batch too', () => {
    expect(batchedExcludedEvents.map(event => event.audit?.target.id)).toEqual(['9001'])
  })

  it('leaves a host app\'s batch to its interval on a long-lived server', () => {
    expect(batchedLongLivedEvents).toEqual([])
  })

  const byOrder = (id: string) => {
    const event = events.find(e => e.order?.id === id)
    expect(event, `no event for order ${id}`).toBeDefined()
    return event!
  }

  it('emits one event per turn, keyed by session and turn', () => {
    expect(events).toHaveLength(8)
    for (const event of events) {
      expect(event.requestId).toBe(`${event.eve.sessionId}:${event.eve.turnId}`)
      expect(event.idempotencyKey).toBe(event.requestId)
      expect(event.gen_ai.conversation.id).toBe(event.eve.sessionId)
      expect(event.gen_ai.operation.name).toBe('invoke_agent')
    }
  })

  const spansOf = (event: TurnEvent) => {
    const segments = join(fixture, '.eve/traces/v1', event.traceId ?? 'missing', 'segments')
    return readdirSync(segments).flatMap(file =>
      (JSON.parse(readFileSync(join(segments, file), 'utf8')) as OtlpTrace).resourceSpans
        .flatMap(resource => resource.scopeSpans.flatMap(scope => scope.spans)))
  }

  it('carries the trace and invoke_agent span eve recorded for the turn', () => {
    for (const event of events) {
      const spans = spansOf(event)
      // A subagent's turn adds its own invoke_agent span to the same trace.
      const root = spans.find(span => span.name === 'invoke_agent evlog-eve-fixture')
      expect(root?.spanId).toBe(event.spanId)
      expect(root?.attributes).toContainEqual({ key: 'agent.turn.id', value: { stringValue: event.eve.turnId } })
    }
  })

  it('reports one finish reason per model call and the tool calls', () => {
    const event = byOrder('9001')
    expect(event.gen_ai.calls).toBe(2)
    expect(event.gen_ai.response.finish_reasons).toEqual(['tool-calls', 'stop'])
    expect(event.gen_ai.usage.total_tokens).toBe(event.gen_ai.usage.input_tokens + event.gen_ai.usage.output_tokens)
    expect(event.gen_ai.tools).toEqual([expect.objectContaining({ name: 'issue_refund', success: true })])
    expect(event.level).toBe('info')
    expect(event.error).toBeUndefined()
  })

  it('records each audit a tool adds as its own event, tied to its turn', () => {
    const turn = byOrder('9001')
    expect(turn.audit).toBeUndefined()
    const refunds = audits.filter(event => event.audit?.target.id === '9001')
    expect(refunds).toHaveLength(1)
    expect(refunds[0]).toMatchObject({
      service: 'refund-agent',
      requestId: turn.requestId,
      audit: { action: 'refund.issued', target: { id: '9001' }, context: { requestId: turn.requestId } },
    })
  })

  it('redacts the fields a tool adds, in development too', () => {
    expect(byOrder('9001').customer.email).toBe('j***@***.com')
  })

  it('keeps the catalog fields of an error the tool threw', () => {
    const event = byOrder('bad')
    expect(event.error).toMatchObject({
      code: 'REFUND_DECLINED',
      status: 402,
      why: 'The card issuer rejected the reversal',
      fix: 'Ask the customer for another payment method',
    })
    // The stack is the tool's, not the hook's that wrote the event.
    expect(event.error!.stack).toMatch(/^\s*at (Object\.)?execute \(/m)
    expect(event.error!.stack).not.toContain('emitTurn')
    expect(event.gen_ai.tools).toEqual([
      expect.objectContaining({
        name: 'issue_refund',
        success: false,
        code: 'REFUND_DECLINED',
        why: 'The card issuer rejected the reversal',
        fix: 'Ask the customer for another payment method',
      })
    ])
  })

  it('names each tool call by the id on its execute_tool span', () => {
    for (const event of events.filter(e => e.gen_ai.tools)) {
      const ids = spansOf(event)
        .filter(span => span.name.startsWith('execute_tool '))
        .flatMap(span => span.attributes.filter(a => a.key === 'gen_ai.tool.call.id').map(a => (a.value as { stringValue: string }).stringValue))
      expect(event.gen_ai.tools.map(tool => tool.call_id).sort()).toEqual(ids.sort())
    }
  })

  // The logs-errors eval gates on the tool's output: this session's declined refund, and only it.
  it('reads the session back through the logs tool on its next turn', () => {
    const read = events.find(e => e.gen_ai.tools.some(tool => tool.name === 'evlog__logs' && tool.success))
    expect(read?.eve.turnId).toBe('turn_1')
    expect(read?.gen_ai.tools).toEqual([expect.objectContaining({ name: 'evlog__logs', success: true })])
    expect(events.filter(e => e.eve.sessionId === read?.eve.sessionId).map(e => e.error?.code)).toEqual(['REFUND_DECLINED', undefined])
  })

  it('writes a recovered plain Error as the error block, so the errors view lists the turn', () => {
    const event = byOrder('plain')
    expect(event.level).toBe('warn')
    expect(event.status).toBe(200)
    expect(event.error).toEqual({ name: 'Error', message: 'Refund service timed out' })
    expect(event.gen_ai.tools).toEqual([expect.objectContaining({ name: 'issue_refund', success: false, error: 'Refund service timed out' })])
    expect(isError(event as never)).toBe(true)
  })

  it('leaves out per-call codes when two failed calls share a message and the errors behind them differ', () => {
    const event = events.find(e => e.gen_ai.tools?.length === 2)
    expect(event, 'no event for the two declined refunds').toBeDefined()
    expect(event!.gen_ai.tools).toHaveLength(2)
    for (const tool of event!.gen_ai.tools) {
      expect(tool).toMatchObject({ success: false, error: 'Refund declined' })
      expect(tool).not.toHaveProperty('code')
      expect(tool).not.toHaveProperty('why')
    }
  })

  it('records a logs call\'s shape and counts with diagnostics on, and none of what it returned', () => {
    const read = events.find(e => e.gen_ai.tools.some(tool => tool.name === 'evlog__logs' && tool.success))!
    const [callId] = read.gen_ai.tools.map(tool => tool.call_id)
    const recorded = (read as { evlog?: { logs?: Record<string, Record<string, unknown>> } }).evlog?.logs?.[callId!]
    expect(recorded).toMatchObject({ source: 'files', view: 'errors', input: { view: 'errors', where: [expect.any(String)] }, matched: 1, returned: 1, complete: true })
    expect(JSON.stringify(recorded)).not.toContain('ops@clearbill.dev')
    expect(recorded).not.toHaveProperty('rows')
    expect(JSON.stringify(read)).not.toContain('The card issuer rejected the reversal')
  })

  const recordedCall = (from: TurnEvent[]) => {
    const turn = from.find(e => e.gen_ai.tools?.some(tool => tool.name === 'evlog__logs'))
    expect(turn, 'no turn called the logs tool').toBeDefined()
    const call = turn!.gen_ai.tools.find(tool => tool.name === 'evlog__logs')!
    return { turn: turn!, call, recorded: (turn as { evlog?: { logs?: Record<string, Record<string, unknown>> } }).evlog?.logs?.[call.call_id] }
  }

  it('records a logs call the source refused before reading, and keeps the read\'s own error', () => {
    const { call, recorded } = recordedCall(events.filter(e => JSON.stringify(e).includes('"expect"')))
    expect(call).toMatchObject({ success: false, error: expect.stringMatching(/\(files, development\), not production$/) })
    expect(recorded).toMatchObject({ source: 'files', view: 'errors', input: { expect: { environment: 'production' } }, failed: true })
  })

  it('records a logs call on Vercel with no connector configured as failed, instead of reading local files', () => {
    const { call, recorded } = recordedCall(readsWithoutConnector)
    expect(call).toMatchObject({ success: false, error: 'Vercel logs are not set up: logs.vercel.connector is not set' })
    expect(recorded).toMatchObject({ source: 'vercel', view: 'errors', failed: true })
  })

  it('records a logs call that found no OIDC token to read Vercel with', () => {
    const { call, recorded } = recordedCall(readsWithoutOidc)
    expect(call).toMatchObject({ success: false, error: 'No VERCEL_OIDC_TOKEN in this process' })
    expect(recorded).toMatchObject({ source: 'vercel', view: 'errors', failed: true })
  })

  it('records a logs call Vercel Connect refused, without the token', () => {
    const { turn, call, recorded } = recordedCall(readsRefused)
    expect(call).toMatchObject({ success: false, error: 'Vercel Connect issued no token for vercel/evlog (403)' })
    expect(recorded).toMatchObject({ source: 'vercel', view: 'errors', failed: true })
    expect(JSON.stringify(turn)).not.toContain('fixture-signature')
  })

  // eve's view keeps background task calls, subagent calls and skill loads as
  // calls of their turn, so the turn event lists them like any tool call.
  it('records background tasks, subagents and skill loads as the turn\'s calls', () => {
    const event = events.find(e => e.gen_ai.tools?.some(tool => tool.name === 'deploy'))
    expect(event, 'no event for the background tasks').toBeDefined()
    expect(event!.gen_ai.tools.map(({ name, kind, success }) => ({ name, kind, success }))).toEqual([
      { name: 'triage', kind: 'skill', success: true },
      { name: 'deploy', kind: 'tool', success: true },
      { name: 'deploy', kind: 'tool', success: false },
      { name: 'researcher', kind: 'agent', success: true },
    ])
    expect(event!.gen_ai.tools[2]).toMatchObject({ outcome: 'failed', error: 'Deploy failed' })
    expect(event!.eve).toMatchObject({ outcome: 'completed', failedCalls: 1 })
    expect(event!.level).toBe('warn')
  })

  it('records tool inputs and outputs as redacted previews with their size', () => {
    const event = events.find(e => e.gen_ai.tools?.some(tool => tool.name === 'deploy'))!
    const [skill, deployed, broken, researcher] = event.gen_ai.tools as Array<Record<string, unknown>>
    // 'full': the whole skill body, longer than the default preview.
    expect(skill!.output).toEqual(expect.stringContaining('40. Confirm the payment settled'))
    expect(skill).toMatchObject({ output_size: (skill!.output as string).length })
    expect(skill!.output_size).toBeGreaterThan(2000)
    expect(skill).not.toHaveProperty('output_truncated')
    // A value within its limit keeps its shape.
    expect(deployed).toMatchObject({ input: { service: 'api' }, input_size: 17 })
    expect(broken).toMatchObject({ input: { service: 'broken' }, input_size: 20 })
    expect(broken).not.toHaveProperty('output')
    // { maxLength: 20 } cuts inside the email, which was masked before the cut.
    expect(deployed).toMatchObject({ output: '{"contact":"o***@***…', output_truncated: true })
    expect(JSON.stringify(event)).not.toContain('ops@clea')
    expect(deployed!.output_size).toBe(JSON.stringify({ contact: 'o***@***.dev', url: 'https://api.example.invalid', note: 'TASK-OUTPUT-MARKER' }).length)
    // true: the subagent's reply, cut to the default 2,000 characters.
    expect(researcher).toMatchObject({ output_truncated: true, output_size: 4023 })
    expect(researcher!.output).toMatch(/^RESEARCH-OUTPUT-MARKER /)
    expect(researcher!.output).toHaveLength(2001)
  })

  it('marks a completed turn with a failed call as a warning', () => {
    const event = byOrder('bad')
    expect(event.eve.outcome).toBe('completed')
    expect(event.eve.failedCalls).toBe(1)
    expect(event.status).toBe(200)
    expect(event.level).toBe('warn')
  })
})
