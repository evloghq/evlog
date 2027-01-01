import { afterEach, beforeEach, describe, expect, expectTypeOf, it, onTestFinished, vi } from 'vitest'
import type { HookContext, HookDefinition, HookEventMap, HookEventType, StreamEventHook } from 'eve/hooks'
import type { InstrumentationModelStartedInput } from 'eve/instrumentation'
import { initLogger } from '../src/logger'
import { createDrainPipeline } from '../src/pipeline'
import type { DrainContext, WideEvent } from '../src/types'
import { defineEvlogHook, evlogRuntimeContext, resetEvlogEveForTests, useLogger } from '../src/eve/index'
// eve binds session state to this container and saves it between steps; neither is a public export.
import { contextStorage } from '../node_modules/eve/dist/src/context/container.js'
import { deserializeContext, serializeContext } from '../node_modules/eve/dist/src/context/serialize.js'
// eve's own list of the v26 keys its hook resolver rejects; not a public export.
import { removedEventKeyMessage } from '../node_modules/eve/dist/src/public/definitions/removed-event-keys.js'
import { createPipelineSpies, findEventViaDrain, waitForDrainCalls } from './helpers/framework'
import { defined } from './helpers/defined'

const SESSION_ID = 'sess_v27'
const TURN_ID = 'turn_0'
const RUN_ID = 'run_0'

function hookContext(overrides: Partial<HookContext> = {}): HookContext {
  return {
    agent: { name: 'test-agent' },
    channel: { kind: 'http' },
    session: { id: SESSION_ID },
    ...overrides,
  } as HookContext
}

/** Calls the hook's handler for `type` the way eve does: the event, its turn in `scope`, and the hook context. */
async function fire<TKey extends HookEventType>(
  hook: HookDefinition,
  type: TKey,
  data: HookEventMap[TKey]['data'],
  options: { turnId?: string, ctx?: HookContext } = {},
): Promise<void> {
  const handler = defined(hook.events?.[type] as StreamEventHook<HookEventMap[TKey], TKey> | undefined, `handler for ${type}`)
  const turnId = options.turnId ?? TURN_ID
  const event = { type, data, scope: { turnId } } as HookEventMap[TKey]
  await handler(event, (options.ctx ?? hookContext()) as HookContext<TKey>)
}

/** One object field of a wide event (`eve`, `ai`), for assertions on its keys. */
function field(event: WideEvent | undefined, key: string): Record<string, unknown> | undefined {
  return event?.[key] as Record<string, unknown> | undefined
}

const usage = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 10, cacheWriteTokens: 0 }

async function startTurn(hook: HookDefinition, turnId = TURN_ID, ctx?: HookContext): Promise<void> {
  await fire(hook, 'turn.started', { turnId, cause: { deliveryId: 'dlv_0' }, follows: null }, { turnId, ctx })
}

async function modelRun(
  hook: HookDefinition,
  options: { runId?: string, modelId?: string, finishReason?: string, costUsd?: number, turnId?: string } = {},
): Promise<void> {
  const runId = options.runId ?? RUN_ID
  const turnId = options.turnId ?? TURN_ID
  await fire(hook, 'model.started', { runId, modelId: options.modelId ?? 'anthropic/claude-sonnet-4.5', attempt: 1 }, { turnId })
  await fire(hook, 'usage.recorded', {
    owner: { runId },
    kind: 'model',
    usage: { ...usage, ...(options.costUsd !== undefined ? { costUsd: options.costUsd } : {}) },
  }, { turnId })
  await fire(hook, 'model.settled', { runId, outcome: 'completed', finishReason: options.finishReason ?? 'stop' }, { turnId })
}

async function settleTurn(
  hook: HookDefinition,
  outcome: HookEventMap['turn.settled']['data']['outcome'] = 'completed',
  options: { turnId?: string, ctx?: HookContext, error?: { code: string, message: string } } = {},
): Promise<void> {
  const turnId = options.turnId ?? TURN_ID
  await fire(hook, 'turn.settled', {
    turnId,
    outcome,
    ...(options.error ? { error: options.error } : {}),
  }, { turnId, ctx: options.ctx })
}

describe('evlog/eve on v27 session events (eve 0.84 and later)', () => {
  beforeEach(() => {
    resetEvlogEveForTests()
    initLogger({ env: { service: 'eve-test' } })
  })

  afterEach(() => {
    resetEvlogEveForTests()
  })

  it('registers no v26 event key, which eve refuses to load from 0.84 on', () => {
    const keys = Object.keys(defineEvlogHook().events ?? {})
    expect(keys.flatMap(key => removedEventKeyMessage(key) ?? [])).toEqual([])
  })

  it('emits one wide event when the turn settles', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await modelRun(hook, { finishReason: 'tool-calls', runId: 'run_0' })
    await modelRun(hook, { runId: 'run_1' })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, e => e.path === `/sessions/${SESSION_ID}/turns/${TURN_ID}`)
    expect(event).toMatchObject({ method: 'EVE', status: 200, requestId: `${SESSION_ID}:${TURN_ID}` })
    expect(event?.eve).toMatchObject({ sessionId: SESSION_ID, turnId: TURN_ID })
    expect(event?.ai).toMatchObject({
      calls: 2,
      steps: 2,
      inputTokens: 200,
      outputTokens: 100,
      cacheReadTokens: 20,
      totalTokens: 300,
      model: 'anthropic/claude-sonnet-4.5',
      provider: 'anthropic',
      finishReason: 'stop',
    })
  })

  it('delivers the turn\'s batched event before turn.settled returns on a serverless runtime', async () => {
    vi.stubEnv('VERCEL', '1')
    onTestFinished(() => vi.unstubAllEnvs())
    const send = vi.fn<(batch: DrainContext[]) => void>()
    const drain = createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 60_000 } })(send)
    onTestFinished(() => drain.flush())
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await settleTurn(hook)

    expect(send).toHaveBeenCalledOnce()
    expect(defined(send.mock.calls[0], 'batch')[0].map(ctx => ctx.event.path)).toEqual([`/sessions/${SESSION_ID}/turns/${TURN_ID}`])
  })

  it('leaves the batch to its interval on a long-lived server', async () => {
    vi.stubEnv('VERCEL', '')
    onTestFinished(() => vi.unstubAllEnvs())
    const send = vi.fn<(batch: DrainContext[]) => void>()
    const drain = createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 60_000 } })(send)
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await settleTurn(hook)

    expect(send).not.toHaveBeenCalled()
    await drain.flush()
    expect(send).toHaveBeenCalledOnce()
  })

  it('records the cost eve reports on usage.recorded', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await modelRun(hook, { costUsd: 0.012 })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(findEventViaDrain(drain, () => true)?.ai).toMatchObject({ costUsd: 0.012 })
  })

  it('emits a failed turn as an error wide event with the failure', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await settleTurn(hook, 'failed', { error: { code: 'MODEL_ERROR', message: 'provider unavailable' } })

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event).toMatchObject({ level: 'error', status: 500 })
    expect(field(event, 'eve')?.failure).toEqual({ code: 'MODEL_ERROR', message: 'provider unavailable' })
  })

  it('emits a turn failed by a dynamic tool resolver as an error wide event with the failure', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })
    const error = { code: 'REACTION_FAILED', message: 'memory store unavailable' }

    await startTurn(hook)
    await settleTurn(hook, 'failed', { error })

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event).toMatchObject({ level: 'error', status: 500 })
    expect(field(event, 'eve')?.failure).toEqual(error)
    expect(event?.error).toMatchObject({ name: 'REACTION_FAILED', message: 'memory store unavailable' })
  })

  it('emits a cancelled turn as a non-error wide event', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await settleTurn(hook, 'cancelled')

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event).toMatchObject({ level: 'info', status: 499 })
    expect(event?.eve).toMatchObject({ phase: 'cancelled', cancelled: true })
  })

  it('records failed model attempts on a turn that still completes', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'model.retried', { runId: RUN_ID, attempt: 1, error: { code: 'RATE_LIMITED', message: 'slow down' } })
    await modelRun(hook)
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(findEventViaDrain(drain, () => true)?.eve).toMatchObject({
      failedSteps: 1,
      stepFailures: [{ code: 'RATE_LIMITED', message: 'slow down', stepIndex: 0 }],
    })
  })

  it('records each tool call with its outcome and duration', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'call.requested', { callId: 'call_1', owner: { runId: RUN_ID }, capability: { kind: 'tool', name: 'search' } })
    await fire(hook, 'call.requested', { callId: 'call_2', owner: { runId: RUN_ID }, capability: { kind: 'tool', name: 'fetch_page' } })
    await fire(hook, 'call.settled', { callId: 'call_1', outcome: 'completed' })
    await fire(hook, 'call.settled', { callId: 'call_2', outcome: 'failed', error: { code: 'TIMEOUT', message: 'page timed out' } })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    const tools = field(findEventViaDrain(drain, () => true), 'ai')?.tools
    expect(tools).toEqual([
      { name: 'search', durationMs: expect.any(Number), success: true },
      { name: 'fetch_page', durationMs: expect.any(Number), success: false, error: 'page timed out' },
    ])
  })

  it('records an approval a person accepted', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'call.requested', { callId: 'call_1', owner: { runId: RUN_ID }, capability: { kind: 'tool', name: 'deploy' } })
    await fire(hook, 'interaction.opened', {
      interactionId: 'int_1',
      subject: { callId: 'call_1' },
      request: { kind: 'approval', prompt: 'Deploy to production?' },
    })
    await fire(hook, 'interaction.settled', { interactionId: 'int_1', outcome: 'accepted' })
    await fire(hook, 'call.settled', { callId: 'call_1', outcome: 'completed' })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event?.approval).toEqual({ status: 'approved', tool: 'deploy' })
    expect(field(event, 'eve')?.phase).toBeUndefined()
  })

  it('records an approval a person declined', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'call.requested', { callId: 'call_1', owner: { runId: RUN_ID }, capability: { kind: 'tool', name: 'deploy' } })
    await fire(hook, 'interaction.opened', {
      interactionId: 'int_1',
      subject: { callId: 'call_1' },
      request: { kind: 'approval', prompt: 'Deploy to production?' },
    })
    await fire(hook, 'interaction.settled', { interactionId: 'int_1', outcome: 'declined' })
    await fire(hook, 'call.settled', { callId: 'call_1', outcome: 'rejected' })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event?.approval).toEqual({ status: 'rejected', tool: 'deploy' })
    expect(field(event, 'ai')?.tools).toEqual([{ name: 'deploy', durationMs: expect.any(Number), success: false, error: 'rejected' }])
    expect(field(event, 'eve')?.phase).toBe('rejected')
  })

  it('marks a turn that ended while an approval was open', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'call.requested', { callId: 'call_1', owner: { runId: RUN_ID }, capability: { kind: 'tool', name: 'deploy' } })
    await fire(hook, 'interaction.opened', {
      interactionId: 'int_1',
      subject: { callId: 'call_1' },
      request: { kind: 'approval', prompt: 'Deploy to production?' },
    })
    await settleTurn(hook, 'failed', { error: { code: 'TIMEOUT', message: 'nobody answered' } })

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event?.approval).toEqual({ status: 'pending', tool: 'deploy' })
    expect(field(event, 'eve')?.phase).toBe('awaiting-approval')
  })

  it('records a connection sign-in and its outcome', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'interaction.opened', {
      interactionId: 'int_1',
      subject: { turnId: TURN_ID },
      request: { kind: 'sign-in', prompt: 'Sign in to Linear', signIn: { name: 'linear' } },
    })
    await fire(hook, 'interaction.settled', { interactionId: 'int_1', outcome: 'declined', reason: 'user said no' })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(field(findEventViaDrain(drain, () => true), 'eve')?.authorizations).toEqual([{ name: 'linear', outcome: 'declined', reason: 'user said no', durationMs: expect.any(Number) },])
  })

  it('marks a turn awaiting a sign-in that never settled', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'interaction.opened', {
      interactionId: 'int_1',
      subject: { turnId: TURN_ID },
      request: { kind: 'sign-in', prompt: 'Sign in to GitHub', signIn: { name: 'github' } },
    })
    await settleTurn(hook, 'cancelled')

    await waitForDrainCalls(drain)
    expect(findEventViaDrain(drain, () => true)?.eve).toMatchObject({
      authorizations: [{ name: 'github' }],
    })
  })

  it('records the user message from delivery.consumed in preview mode, attachments reduced to their type', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain, message: 'preview', messagePreviewLength: 10 })

    await startTurn(hook)
    await fire(hook, 'delivery.consumed', {
      deliveryId: 'dlv_0',
      turnId: TURN_ID,
      parts: [
        { kind: 'text', text: 'Summarize this invoice please' },
        { kind: 'file', mediaType: 'application/pdf', filename: 'invoice-jane-doe.pdf' },
      ],
    })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(findEventViaDrain(drain, () => true)?.message).toEqual({
      received: 'Summarize …',
      parts: [{ type: 'file', mediaType: 'application/pdf' }],
    })
  })

  it('omits the user message by default', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'delivery.consumed', { deliveryId: 'dlv_0', turnId: TURN_ID, parts: [{ kind: 'text', text: 'secret' }] })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(findEventViaDrain(drain, () => true)?.message).toBeUndefined()
  })

  it('records the reply, the reasoning size and the structured result from content.completed', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain, message: 'full' })

    await startTurn(hook)
    await fire(hook, 'content.completed', { partId: 'p_0', runId: RUN_ID, kind: 'reasoning', value: 'thinking it over', phase: 'narration' })
    await fire(hook, 'content.completed', { partId: 'p_1', runId: RUN_ID, kind: 'text', value: 'Let me look.', phase: 'narration' })
    await fire(hook, 'content.completed', { partId: 'p_2', runId: RUN_ID, kind: 'text', value: 'Here is the summary.', phase: 'reply' })
    await fire(hook, 'content.completed', { partId: 'p_3', runId: RUN_ID, kind: 'result', value: { score: 3 }, phase: 'reply' })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event?.message).toEqual({ responseChars: 20, response: 'Here is the summary.' })
    expect(event?.eve).toMatchObject({ reasoning: { blocks: 1, chars: 16 }, result: { score: 3 } })
  })

  it('records compaction and context clearing from context.started and context.settled', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'context.started', { changeId: 'chg_0', kind: 'compaction', turnId: TURN_ID, trigger: { inputTokens: 180000 } })
    await fire(hook, 'context.settled', { changeId: 'chg_0', kind: 'compaction', outcome: 'completed' })
    await fire(hook, 'context.started', { changeId: 'chg_1', kind: 'clear', turnId: TURN_ID })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(findEventViaDrain(drain, () => true)?.eve).toMatchObject({
      compaction: { count: 1, inputTokensAtTrigger: 180000 },
      contextCleared: true,
    })
  })

  it('records a subagent call with its child session', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'call.requested', { callId: 'call_1', owner: { runId: RUN_ID }, capability: { kind: 'agent', name: 'researcher' } })
    await fire(hook, 'child.opened', { sessionId: 'sess_child', owner: { callId: 'call_1' }, name: 'researcher', stream: 'stream_child' })
    await fire(hook, 'call.settled', { callId: 'call_1', outcome: 'completed', output: 'three sources found' })
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(field(findEventViaDrain(drain, () => true), 'eve')?.subagents).toEqual([
      {
        callId: 'call_1',
        name: 'researcher',
        childSessionId: 'sess_child',
        status: 'completed',
        output: 'three sources found',
        durationMs: expect.any(Number),
      }
    ])
  })

  it('records the runtime identity from session.started', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await fire(hook, 'session.started', {
      runtime: { agentId: 'agt_1', eveVersion: '1.0.0-rc.6', build: { gitSha: 'abc123', gitBranch: 'main' } },
    })
    await startTurn(hook)
    await settleTurn(hook)

    await waitForDrainCalls(drain)
    expect(field(findEventViaDrain(drain, () => true), 'eve')?.runtime).toEqual({
      version: '1.0.0-rc.6',
      agentId: 'agt_1',
      gitSha: 'abc123',
      gitBranch: 'main',
    })
  })

  it('flushes the open turn as failed when the session ends with a failure', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await startTurn(hook)
    await fire(hook, 'session.ended', { outcome: 'failed', error: { code: 'WORKFLOW_FAILED', message: 'step crashed' } })

    await waitForDrainCalls(drain)
    const event = findEventViaDrain(drain, () => true)
    expect(event).toMatchObject({ level: 'error', status: 500 })
    expect(field(event, 'eve')?.failure).toEqual({ code: 'WORKFLOW_FAILED', message: 'step crashed' })
  })

  it('emits the session wide event when the session ends and sessionEvent is on', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain, sessionEvent: true })

    await startTurn(hook)
    await modelRun(hook, { costUsd: 0.01 })
    await settleTurn(hook)
    await startTurn(hook, 'turn_1')
    await settleTurn(hook, 'cancelled', { turnId: 'turn_1' })
    await fire(hook, 'session.ended', { outcome: 'completed' })

    await waitForDrainCalls(drain, 3)
    const sessionEvent = findEventViaDrain(drain, e => e.path === `/sessions/${SESSION_ID}`)
    expect(sessionEvent?.eve).toMatchObject({ scope: 'session', turns: 2, cancelledTurns: 1 })
    expect(sessionEvent?.ai).toMatchObject({ calls: 1, inputTokens: 100, costUsd: 0.01 })
  })
})

describe('a turn whose steps run in several processes', () => {
  type ProcessState = Map<symbol, unknown>
  const EVE_STATE = Symbol.for('evlog.eve.state')
  const host = globalThis as unknown as Record<symbol, unknown>
  let checkpoint: Record<string, unknown>

  beforeEach(() => {
    resetEvlogEveForTests()
    initLogger({ env: { service: 'eve-test' } })
    checkpoint = {}
  })

  afterEach(() => {
    vi.useRealTimers()
    resetEvlogEveForTests()
  })

  /** Runs one durable step in `process`, with the session state eve saved after the step before it. */
  async function step(process: ProcessState, fn: () => Promise<void>): Promise<void> {
    if (process.has(EVE_STATE)) host[EVE_STATE] = process.get(EVE_STATE)
    else delete host[EVE_STATE]
    const container = await deserializeContext(JSON.parse(JSON.stringify(checkpoint)))
    await contextStorage.run(container, fn)
    checkpoint = serializeContext(container)
    process.set(EVE_STATE, host[EVE_STATE])
  }

  async function failingCall(hook: HookDefinition, callId: string, name: string): Promise<void> {
    await fire(hook, 'call.requested', { callId, capability: { kind: 'tool', name }, owner: { runId: RUN_ID }, input: {} } as never)
    await fire(hook, 'call.settled', { callId, outcome: 'failed', error: { code: 'FAILED', message: `${name} failed` } } as never)
  }

  const toolNames = (event: WideEvent | undefined) => (field(event, 'ai')?.tools as Array<{ name: string }> | undefined)?.map(tool => tool.name)

  it('emits one complete event when the turn leaves its process and comes back', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })
    const first: ProcessState = new Map()
    const second: ProcessState = new Map()

    await step(first, async () => {
      await startTurn(hook)
      await modelRun(hook)
      await failingCall(hook, 'call_a', 'a')
    })
    await step(second, async () => {
      await modelRun(hook)
      await failingCall(hook, 'call_b', 'b')
    })
    await step(first, async () => {
      await modelRun(hook)
      await failingCall(hook, 'call_c', 'c')
      await settleTurn(hook)
    })

    await waitForDrainCalls(drain)
    expect(drain).toHaveBeenCalledTimes(1)
    const event = findEventViaDrain(drain, e => e.method === 'EVE')
    expect(toolNames(event)).toEqual(['a', 'b', 'c'])
    expect(event?.ai).toMatchObject({ steps: 3, inputTokens: 300 })
  })

  it('emits a turn that settles in a process that never saw it start', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 })
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })

    await step(new Map(), async () => {
      await startTurn(hook)
      useLogger().set({ order: { id: 'o1' } })
      useLogger().warn('slow supplier')
      await fire(hook, 'call.requested', { callId: 'call_a', capability: { kind: 'tool', name: 'refund' }, owner: { runId: RUN_ID }, input: {} } as never)
    })
    vi.setSystemTime(1_060_000)
    await step(new Map(), async () => {
      await fire(hook, 'call.settled', { callId: 'call_a', outcome: 'completed' } as never)
      useLogger().set({ order: { total: 5 } })
      await settleTurn(hook)
    })

    const event = findEventViaDrain(drain, e => e.method === 'EVE')
    expect(event).toMatchObject({ level: 'warn', durationMs: 60_000, order: { id: 'o1', total: 5 }, status: 200 })
    expect(event?.requestLogs).toHaveLength(1)
    expect(toolNames(event)).toEqual(['refund'])
  })

  it('splits the input tokens of a step among tools that ran in another process', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })
    const runWith = (inputTokens: number) => fire(hook, 'usage.recorded', { owner: { runId: RUN_ID }, kind: 'model', usage: { ...usage, inputTokens } })

    await step(new Map(), async () => {
      await startTurn(hook)
      await runWith(100)
      await failingCall(hook, 'call_a', 'a')
    })
    await step(new Map(), async () => {
      await runWith(400)
      await settleTurn(hook)
    })

    const event = findEventViaDrain(drain, e => e.method === 'EVE')
    expect(field(event, 'ai')?.tools).toMatchObject([{ name: 'a', inputTokens: 300 }])
  })

  it('carries fields and the session rollup to a turn that starts in another process', async () => {
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain, sessionEvent: true })

    await step(new Map(), async () => {
      await startTurn(hook)
      useLogger().set({ customer: 'acme' })
      await modelRun(hook)
      await settleTurn(hook)
    })
    await step(new Map(), async () => {
      await startTurn(hook, 'turn_1')
      await modelRun(hook, { turnId: 'turn_1' })
      await settleTurn(hook, 'completed', { turnId: 'turn_1' })
      await fire(hook, 'session.ended', { outcome: 'completed' } as never)
    })

    expect(findEventViaDrain(drain, e => field(e, 'eve')?.turnId === 'turn_1')).toMatchObject({ customer: 'acme', eve: { sessionTurns: 2 } })
    expect(findEventViaDrain(drain, e => field(e, 'eve')?.scope === 'session')).toMatchObject({ eve: { turns: 2 }, ai: { calls: 2 } })
  })

  it('keeps recording in its process when a field cannot be saved', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => error.mockRestore())
    const { drain } = createPipelineSpies()
    const hook = defineEvlogHook({ drain })
    const process: ProcessState = new Map()

    await step(process, async () => {
      await startTurn(hook)
      useLogger().set({ size: 10n })
      await failingCall(hook, 'call_a', 'a')
    })
    await step(process, async () => {
      await failingCall(hook, 'call_b', 'b')
      await settleTurn(hook)
    })

    expect(toolNames(findEventViaDrain(drain, e => e.method === 'EVE'))).toEqual(['a', 'b'])
    expect(error).toHaveBeenCalledWith(expect.stringContaining('could not save'), expect.any(TypeError))
  })
})

describe('evlogRuntimeContext on eve 0.84 and later', () => {
  beforeEach(() => {
    resetEvlogEveForTests()
    initLogger({ env: { service: 'eve-test' } })
  })

  afterEach(() => {
    resetEvlogEveForTests()
  })

  function modelStartedInput(turn?: { id: string }): Parameters<typeof evlogRuntimeContext>[0] {
    return { session: { id: SESSION_ID }, ...(turn ? { turn } : {}) }
  }

  it('accepts the input of an otelIntegration runtimeContext resolver', () => {
    expectTypeOf<InstrumentationModelStartedInput>().toExtend<Parameters<typeof evlogRuntimeContext>[0]>()
  })

  it('links the model attempt to the wide event of its turn', async () => {
    const hook = defineEvlogHook({})
    await startTurn(hook)

    expect(evlogRuntimeContext(modelStartedInput({ id: TURN_ID }))).toEqual({
      'evlog.request_id': `${SESSION_ID}:${TURN_ID}`,
      'evlog.session_id': SESSION_ID,
    })
  })

  it('adds nothing for a model attempt outside a turn', () => {
    expect(evlogRuntimeContext(modelStartedInput())).toBeUndefined()
  })
})
