import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerWorker, type IIIClient } from 'iii-sdk'
import { type WebSocket, WebSocketServer } from 'ws'
import { initLogger } from '../../src/logger'
import { createDrainPipeline } from '../../src/pipeline'
import { composeDrains } from '../../src/shared/compose'
import type { DrainContext } from '../../src/types'
import { createError } from '../../src/error'
import { createIIIDrain, useLogger, withEvlog, type EvlogIIIOptions } from '../../src/iii/index'
import { createPipelineSpies, findEventViaDrain, waitForDrainCalls } from '../helpers/framework'
import { defined } from '../helpers/defined'
import { makeContext, makeWideEvent } from '../helpers/events'

interface InvocationResult {
  invocationId: string
  result?: unknown
  error?: { code: string, message: string }
}

type Outcome = Omit<InvocationResult, 'invocationId'>

interface EngineLogCall {
  function_id: string
  payload: { message: string, data: Record<string, unknown>, service_name?: string, trace_id?: string, span_id?: string }
}
type Settle = (outcome: Outcome) => void

interface OtlpSpan {
  traceId: string
  spanId: string
  name: string
}

interface OtlpLogRecord {
  timeUnixNano?: string
  traceId?: string
  spanId?: string
  severityText: string
  body: { stringValue: string }
  attributes: Array<{ key: string, value: { kvlistValue?: { values: Array<{ key: string }> } } }>
}

/**
 * The engine's side of the worker protocol, enough to invoke a function: it
 * accepts the worker and confirms each function it registers with local
 * dispatch on, sends `invokefunction` and answers with the worker's
 * `invocationresult`. A call the worker sends to the engine is routed back to
 * the worker, with its trace and caller, and the callee's result returned to
 * the caller. The SDK's OpenTelemetry exporters connect on `/otel`,
 * and their `LOGS` frames are kept so the drain's records can be read back.
 */
class FakeEngine {
  readonly logRecords: OtlpLogRecord[] = []
  /** The spans the worker exported. */
  readonly spans: OtlpSpan[] = []
  /** The `engine::log::*` calls the worker made. */
  readonly engineLogs: EngineLogCall[] = []
  private readonly pending = new Map<string, Settle>()
  /** Routed call id to the id the calling worker is waiting on. */
  private readonly routed = new Map<string, string>()
  /** The `registerfunction` frames the worker sent, by function id. */
  readonly registered = new Map<string, Record<string, unknown>>()
  routedCalls = 0
  private worker: WebSocket | undefined

  private constructor(private readonly server: WebSocketServer) {
    server.on('connection', (socket: WebSocket, request: IncomingMessage) => {
      if (request.url?.startsWith('/otel')) {
        socket.on('message', raw => this.onTelemetry(Buffer.from(raw as Buffer)))
        return
      }
      this.worker = socket
      socket.send(JSON.stringify({ type: 'workerregistered', worker_id: 'worker-1', features: ['observe.v1', 'observe.v2', 'observe.capture', 'local-dispatch.v1'] }))
      socket.on('message', raw => this.onWorkerMessage(String(raw)))
    })
  }

  static async start(): Promise<FakeEngine> {
    const server = new WebSocketServer({ port: 0 })
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    return new FakeEngine(server)
  }

  get url(): string {
    const address = this.server.address()
    if (address === null || typeof address === 'string') throw new Error('engine is not listening on a port')
    return `ws://127.0.0.1:${address.port}`
  }

  async invoke(functionId: string, data: unknown, extra: Record<string, unknown> = {}): Promise<InvocationResult> {
    await vi.waitFor(() => expect(this.worker?.readyState).toBe(1), WAIT)
    const invocationId = randomUUID()
    const result = new Promise<Outcome>(resolve => this.pending.set(invocationId, resolve))
    defined(this.worker).send(JSON.stringify({ type: 'invokefunction', function_id: functionId, invocation_id: invocationId, data, ...extra }))
    return { ...(await result), invocationId }
  }

  /** Wait until the worker has registered `functionId` and been told it may run calls to it in-process. */
  async confirmed(functionId: string): Promise<void> {
    await vi.waitFor(() => expect(this.registered.has(functionId)).toBe(true), WAIT)
  }

  registration(functionId: string): Record<string, unknown> | undefined {
    return this.registered.get(functionId)
  }

  close(): Promise<void> {
    return new Promise(resolve => this.server.close(() => resolve()))
  }

  private onWorkerMessage(raw: string): void {
    const message = JSON.parse(raw) as { type: string, invocation_id?: string } & Outcome & Record<string, unknown>
    if (message.type === 'registerfunction' && typeof message.id === 'string') {
      defined(this.worker).send(JSON.stringify({ type: 'functionregistered', id: message.id, revision: 1, local_dispatch: true, observers: [] }))
      this.registered.set(message.id, message)
      return
    }
    if (message.type === 'invokefunction' && String(message.function_id).startsWith('engine::log::')) {
      this.engineLogs.push({ function_id: String(message.function_id), payload: message.data as EngineLogCall['payload'] })
      return
    }
    if (message.type === 'invokefunction' && String(message.function_id).startsWith('engine::')) {
      // The engine answers its own functions. None of them matters to these tests.
      if (message.invocation_id) defined(this.worker).send(JSON.stringify({ type: 'invocationresult', invocation_id: message.invocation_id, result: null }))
      return
    }
    if (!message.invocation_id) return
    if (message.type === 'invokefunction') {
      this.routedCalls++
      const routedId = randomUUID()
      this.routed.set(routedId, message.invocation_id)
      defined(this.worker).send(JSON.stringify({ ...message, invocation_id: routedId }))
      return
    }
    if (message.type !== 'invocationresult') return
    const callerId = this.routed.get(message.invocation_id)
    if (callerId) {
      defined(this.worker).send(JSON.stringify({ type: 'invocationresult', invocation_id: callerId, result: message.result, error: message.error }))
      return
    }
    this.pending.get(message.invocation_id)?.({ result: message.result, error: message.error })
  }

  private onTelemetry(frame: Buffer): void {
    const prefix = frame.subarray(0, 4).toString()
    if (prefix === 'OTLP') {
      const traces = JSON.parse(frame.subarray(4).toString()) as {
        resourceSpans: Array<{ scopeSpans: Array<{ spans: OtlpSpan[] }> }>
      }
      for (const resource of traces.resourceSpans) {
        for (const scope of resource.scopeSpans) this.spans.push(...scope.spans)
      }
      return
    }
    if (prefix !== 'LOGS') return
    const payload = JSON.parse(frame.subarray(4).toString()) as {
      resourceLogs: Array<{ scopeLogs: Array<{ logRecords: OtlpLogRecord[] }> }>
    }
    for (const resource of payload.resourceLogs) {
      for (const scope of resource.scopeLogs) this.logRecords.push(...scope.logRecords)
    }
  }
}

// Real WebSocket and OpenTelemetry export I/O: give it room on a loaded CI runner.
const WAIT = { timeout: 5_000 }
const TRACE_ID = '0af7651916cd43dd8448eb211c80319c'
const PARENT_SPAN_ID = 'b7ad6b7169203331'

describe('evlog/iii', () => {
  let engine: FakeEngine
  let client: IIIClient

  beforeAll(async () => {
    // The SDK announces its OpenTelemetry setup on console.debug.
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    engine = await FakeEngine.start()
    client = registerWorker(engine.url, {
      workerName: 'orders',
      enableMetricsReporting: false,
      otel: { enabled: true, metricsEnabled: false, fetchInstrumentationEnabled: false, logsFlushIntervalMs: 10, spansFlushIntervalMs: 10 },
    })
  })

  afterAll(async () => {
    // The SDK reports the closed telemetry socket on console.log.
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await client.shutdown()
    await engine.close()
  })

  beforeEach(() => {
    initLogger({ env: { service: 'iii-test' }, pretty: false })
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function register<TInput>(functionId: string, handler: (data: TInput) => unknown, options: EvlogIIIOptions = {}) {
    return withEvlog(client, { workerName: 'orders', ...options }).registerFunction(functionId, handler)
  }

  it('emits one wide event per invocation with the function, invocation and caller', async () => {
    const { drain } = createPipelineSpies()
    register('orders::create', () => ({ ok: true }), { drain })

    const caller = {
      worker_id: 'w-2',
      worker_name: 'api',
      function_id: 'api::checkout',
      invocation_id: 'inv-parent',
      parent: { worker_name: 'gateway', function_id: 'http::on-request', invocation_id: 'inv-root' },
    }
    const { result, invocationId } = await engine.invoke('orders::create', {}, { caller })

    expect(result).toEqual({ ok: true })
    await waitForDrainCalls(drain, 1, WAIT.timeout)
    expect(drain).toHaveBeenCalledTimes(1)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::create'), 'invocation event')
    expect(event).toMatchObject({
      method: 'III',
      path: 'orders::create',
      requestId: invocationId,
      level: 'info',
      iii: {
        worker: 'orders',
        caller: {
          workerId: 'w-2',
          workerName: 'api',
          functionId: 'api::checkout',
          invocationId: 'inv-parent',
          parent: { workerName: 'gateway', functionId: 'http::on-request', invocationId: 'inv-root' },
        },
      },
    })
  })

  it.each([
    { dispatch: 'auto' as const, path: 'in-process', routed: 0 },
    { dispatch: 'remote' as const, path: 'through the engine', routed: 1 },
  ])('puts a call between functions $path in one trace, with the caller on the callee', async ({ dispatch, routed }) => {
    const { drain } = createPipelineSpies()
    const iii = withEvlog(client, { workerName: 'orders', drain })
    iii.registerFunction(`orders::reserve-${dispatch}`, () => {
      useLogger().set({ stock: { reserved: true } })
      return { reserved: true }
    })
    iii.registerFunction(`orders::place-${dispatch}`, async () => {
      const reserved = await iii.call({ function_id: `orders::reserve-${dispatch}`, payload: {}, dispatch })
      useLogger().set({ order: { placed: true } })
      return reserved
    })
    await engine.confirmed(`orders::reserve-${dispatch}`)
    const routedBefore = engine.routedCalls

    const { result, invocationId } = await engine.invoke(`orders::place-${dispatch}`, {}, { traceparent: `00-${TRACE_ID}-${PARENT_SPAN_ID}-01` })

    expect(result).toEqual({ reserved: true })
    expect(engine.routedCalls - routedBefore).toBe(routed)
    await waitForDrainCalls(drain, 2, WAIT.timeout)
    const place = defined(findEventViaDrain(drain, e => e.path === `orders::place-${dispatch}`), 'caller event')
    const reserve = defined(findEventViaDrain(drain, e => e.path === `orders::reserve-${dispatch}`), 'callee event')
    expect(reserve.traceId).toBe(TRACE_ID)
    expect(place.traceId).toBe(TRACE_ID)
    expect(reserve.spanId).not.toBe(place.spanId)
    expect(reserve.iii).toMatchObject({ caller: { functionId: `orders::place-${dispatch}`, invocationId } })
    // Each invocation keeps its own fields, even when the callee runs in-process inside the caller.
    expect(reserve).toMatchObject({ stock: { reserved: true } })
    expect(reserve).not.toHaveProperty('order')
    expect(place).toMatchObject({ order: { placed: true } })
    expect(place).not.toHaveProperty('stock')
  })

  it('records the observer activation an invocation belongs to', async () => {
    const { drain } = createPipelineSpies()
    register('orders::on-created', () => null, { drain })

    await engine.invoke('orders::on-created', {}, { activation: { observer_id: 'obs-1', activation_id: 'act-1' } })

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::on-created'), 'activation event')
    expect(event.iii).toMatchObject({ activation: { observerId: 'obs-1', activationId: 'act-1' } })
  })

  it('puts the event in the trace of the SDK execute span', async () => {
    const { drain } = createPipelineSpies()
    register('orders::traced', () => null, { drain })

    await engine.invoke('orders::traced', {}, { traceparent: `00-${TRACE_ID}-${PARENT_SPAN_ID}-01` })

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::traced'), 'traced event')
    expect(event.traceId).toBe(TRACE_ID)
    await vi.waitFor(() => expect(engine.spans.find(s => s.name === 'execute orders::traced')).toBeDefined(), WAIT)
    const execute = defined(engine.spans.find(s => s.name === 'execute orders::traced'), 'execute span')
    expect(execute.traceId).toBe(TRACE_ID)
    expect(event.spanId).toBe(execute.spanId)
  })

  it('returns the invocation logger from useLogger() across async boundaries', async () => {
    const { drain } = createPipelineSpies()
    register('orders::lookup', async (input: { sku: string }) => {
      useLogger().set({ order: { sku: input.sku } })
      await Promise.resolve()
      useLogger().set({ order: { found: true } })
      return { found: true }
    }, { drain })

    await engine.invoke('orders::lookup', { sku: 'sku_1' })

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::lookup'), 'lookup event')
    expect(event.order).toEqual({ sku: 'sku_1', found: true })
  })

  it('throws from useLogger() outside an invocation', () => {
    expect(() => useLogger()).toThrow('[evlog] useLogger() was called outside of an evlog iii function handler')
  })

  it('records a thrown error on the event and still fails the invocation', async () => {
    const { drain } = createPipelineSpies()
    register('orders::fail', () => {
      throw createError({ message: 'Out of stock', status: 409, why: 'No units left' })
    }, { drain })

    const { error } = await engine.invoke('orders::fail', {})

    expect(defined(error, 'invocation error').message).toContain('Out of stock')
    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::fail'), 'failed event')
    expect(event.level).toBe('error')
    expect(event.status).toBe(409)
    expect(event.error).toMatchObject({ message: 'Out of stock', why: 'No units left' })
  })

  it('gives each forked event its own iii fields', async () => {
    const { drain } = createPipelineSpies()
    register('orders::two-forks', () => {
      const { fork } = useLogger()
      defined(fork, 'fork')('first', () => {})
      defined(fork, 'fork')('second', () => {})
      return null
    }, {
      drain,
      enrich: ({ event }) => {
        if (event.operation === 'first') (event.iii as Record<string, unknown>).touched = true
      },
    })

    await engine.invoke('orders::two-forks', {})

    await vi.waitFor(() => expect(findEventViaDrain(drain, e => e.operation === 'second')).toBeDefined(), WAIT)
    expect(findEventViaDrain(drain, e => e.operation === 'first')?.iii).toEqual({ worker: 'orders', touched: true })
    expect(findEventViaDrain(drain, e => e.operation === 'second')?.iii).toEqual({ worker: 'orders' })
  })

  it('records a thrown value that is not an Error as a failed invocation', async () => {
    const { drain } = createPipelineSpies()
    register('orders::reject', () => Promise.reject(0), { drain })

    const { error } = await engine.invoke('orders::reject', {})

    expect(error).toBeDefined()
    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::reject'), 'failed event')
    expect(event.level).toBe('error')
    expect(event.error).toMatchObject({ message: '0' })
  })

  it('keeps the fields of a thrown error-like object', async () => {
    const { drain } = createPipelineSpies()
    register('orders::refuse', () => Promise.reject({ message: 'Out of stock', status: 409, why: 'No units left' }), { drain })

    await engine.invoke('orders::refuse', {})

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::refuse'), 'failed event')
    expect(event.level).toBe('error')
    expect(event.status).toBe(409)
    expect(event.error).toMatchObject({ message: 'Out of stock', why: 'No units left' })
  })

  it('records a thrown object without a message, or without a prototype, with its fields', async () => {
    const { drain } = createPipelineSpies()
    register('orders::gone', () => Promise.reject({ status: 404, why: 'gone' }), { drain })
    register('orders::bare', () => Promise.reject(Object.assign(Object.create(null), { status: 410 })), { drain })

    await engine.invoke('orders::gone', {})
    await engine.invoke('orders::bare', {})

    await waitForDrainCalls(drain, 2, WAIT.timeout)
    expect(findEventViaDrain(drain, e => e.path === 'orders::gone')).toMatchObject({ level: 'error', status: 404, error: { why: 'gone' } })
    expect(findEventViaDrain(drain, e => e.path === 'orders::bare')).toMatchObject({ level: 'error', status: 410 })
  })

  it('records a thrown function without turning it into a string', async () => {
    const { drain } = createPipelineSpies()
    const thrown = Object.assign(() => {}, {
      [Symbol.toPrimitive]: () => {
        throw new Error('no primitive')
      },
    })
    register('orders::odd', () => Promise.reject(thrown), { drain })

    // What the caller receives is the SDK's account of the value; evlog re-throws it unchanged.
    await engine.invoke('orders::odd', {})

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::odd'), 'failed event')
    expect(event).toMatchObject({ level: 'error', status: 500 })
    expect(event.error).toBeDefined()
  })

  it('runs a function left out by exclude without an event', async () => {
    const { drain } = createPipelineSpies()
    const handler = vi.fn(() => 'pong')
    register('orders::ping', handler, { drain, exclude: ['orders::ping'] })

    const { result } = await engine.invoke('orders::ping', {})

    expect(result).toBe('pong')
    expect(handler).toHaveBeenCalledTimes(1)
    expect(drain).not.toHaveBeenCalled()
  })

  it('records an audit from a function left out by exclude', async () => {
    const { drain } = createPipelineSpies()
    register('orders::refund', () => {
      useLogger().audit({ action: 'order.refund', actor: { type: 'user', id: 'u_1' }, outcome: 'success' })
      return null
    }, { drain, exclude: ['orders::refund'] })

    await engine.invoke('orders::refund', {})

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    const event = defined(findEventViaDrain(drain, e => e.path === 'orders::refund'), 'audit event')
    expect(event.audit).toMatchObject({ action: 'order.refund', outcome: 'success' })
  })

  it('applies routes service overrides to function ids', async () => {
    const { drain } = createPipelineSpies()
    register('billing::charge', () => null, { drain, routes: { 'billing::*': { service: 'billing' } } })

    await engine.invoke('billing::charge', {})

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    expect(findEventViaDrain(drain, e => e.path === 'billing::charge')?.service).toBe('billing')
  })

  it('lets keep force an event that sampling drops, and runs enrich before drain', async () => {
    initLogger({ env: { service: 'iii-test' }, pretty: false, sampling: { rates: { info: 0 } } })
    const { drain, enrich, keep } = createPipelineSpies()
    enrich.mockImplementation(({ event }) => {
      event.enriched = true
    })
    keep.mockImplementation((ctx) => {
      if (ctx.path === 'orders::kept') ctx.shouldKeep = true
    })
    register('orders::kept', () => null, { drain, enrich, keep })
    register('orders::sampled-out', () => null, { drain, enrich, keep })

    await engine.invoke('orders::sampled-out', {})
    await engine.invoke('orders::kept', {})

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    expect(keep).toHaveBeenCalledWith(expect.objectContaining({ path: 'orders::kept', method: 'III' }))
    expect(drain).toHaveBeenCalledOnce()
    expect(findEventViaDrain(drain, e => e.path === 'orders::kept')?.enriched).toBe(true)
  })

  it('keeps the invocation result when the drain throws', async () => {
    const drain = vi.fn(() => {
      throw new Error('drain down')
    })
    register('orders::resilient', () => 'done', { drain })

    const { result } = await engine.invoke('orders::resilient', {})

    expect(result).toBe('done')
    expect(drain).toHaveBeenCalledTimes(1)
  })

  it('exposes log.fork() for work that outlives the invocation', async () => {
    const { drain } = createPipelineSpies()
    register('orders::forked', () => {
      defined(useLogger().fork, 'fork')('reindex', () => {
        useLogger().set({ reindexed: true })
      })
      return null
    }, { drain })

    const { invocationId } = await engine.invoke('orders::forked', {})

    await vi.waitFor(() => expect(findEventViaDrain(drain, e => e.operation === 'reindex')).toBeDefined(), WAIT)
    const child = defined(findEventViaDrain(drain, e => e.operation === 'reindex'), 'forked event')
    expect(child.reindexed).toBe(true)
    expect(child._parentRequestId).toBe(invocationId)
    expect(child.iii).toEqual({ worker: 'orders' })
  })

  it('passes the caller metadata and the registration options through', async () => {
    withEvlog(client).registerFunction('orders::metadata', (_data: unknown, metadata) => metadata, { description: 'Echoes metadata' })
    await engine.confirmed('orders::metadata')

    const { result } = await engine.invoke('orders::metadata', {}, { metadata: { tenant: 't1' } })

    expect(result).toEqual({ tenant: 't1' })
    expect(engine.registration('orders::metadata')).toMatchObject({ description: 'Echoes metadata' })
  })

  it('passes other methods through to the client', () => {
    const invocation = { function_id: 'orders::x', invocation_id: 'inv-1', observe_depth: 0 }
    const currentInvocation = vi.spyOn(client, 'currentInvocation').mockReturnValue(invocation)

    const wrapped = withEvlog(client)
    expect(wrapped.currentInvocation()).toBe(invocation)
    expect(currentInvocation).toHaveBeenCalledTimes(1)
    expect(wrapped.currentInvocation).toBe(wrapped.currentInvocation)
  })

  it('keeps a chained registerFunction on the wrapped client', async () => {
    const { drain } = createPipelineSpies()
    const wrapped = withEvlog(client, { drain })
    const chained = wrapped.onObserverAdded('orders::chained', () => {})
    expect(chained).toBe(wrapped)
    chained.registerFunction('orders::chained', () => null)

    await engine.invoke('orders::chained', {})

    await waitForDrainCalls(drain, 1, WAIT.timeout)
    expect(findEventViaDrain(drain, e => e.path === 'orders::chained')).toBeDefined()
  })

  it('flushes buffering drain pipelines before the client shuts down', async () => {
    const send = vi.fn()
    register('orders::buffered', () => null, {
      drain: createDrainPipeline<DrainContext>({ batch: { size: 100, intervalMs: 600_000 } })(send),
    })
    await engine.invoke('orders::buffered', {})
    expect(send).not.toHaveBeenCalled()

    const sentBeforeShutdown: number[] = []
    const stub = {
      registerFunction: client.registerFunction,
      currentInvocation: client.currentInvocation,
      shutdown: () => {
        sentBeforeShutdown.push(send.mock.calls.length)
        return Promise.resolve()
      },
    }
    await withEvlog(stub).shutdown()

    expect(sentBeforeShutdown).toEqual([1])
  })

  it('registers an HTTP invocation config unchanged', () => {
    const registerFunction = vi.spyOn(client, 'registerFunction')
    const config = { url: 'https://example.com/fn', method: 'POST' as const }

    withEvlog(client).registerFunction('orders::external', config)

    expect(registerFunction).toHaveBeenCalledWith('orders::external', config, undefined)
  })

  describe('createIIIDrain', () => {
    const logOf = (path: string) => engine.engineLogs.find(l => l.payload.data.path === path)
    const logsOf = (path: string) => engine.engineLogs.filter(l => l.payload.data.path === path)

    it('calls engine::log for the event level, in the event trace, with its timestamp and level in the data', async () => {
      const { drain: seen } = createPipelineSpies()
      register('orders::shipped', () => {
        useLogger().set({ shipment: { carrier: 'post', tracking: undefined } })
        return null
      }, { drain: composeDrains([createIIIDrain(client), seen]) })

      await engine.invoke('orders::shipped', {}, { traceparent: `00-${TRACE_ID}-${PARENT_SPAN_ID}-01` })

      await vi.waitFor(() => expect(logOf('orders::shipped')).toBeDefined(), WAIT)
      const call = defined(logOf('orders::shipped'), 'engine log call')
      expect(call.function_id).toBe('engine::log::info')
      expect(call.payload).toMatchObject({ message: 'III orders::shipped', trace_id: TRACE_ID, service_name: 'iii-test' })
      const event = defined(findEventViaDrain(seen, e => e.path === 'orders::shipped'), 'event')
      expect(call.payload.span_id).toBe(event.spanId)
      expect(call.payload.data.timestamp).toBe(event.timestamp)
      expect(call.payload.data).toMatchObject({ path: 'orders::shipped', level: 'info', shipment: { carrier: 'post' } })
      expect(call.payload.data.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(call.payload.data).not.toHaveProperty('traceId')
      expect(call.payload.data).not.toHaveProperty('spanId')
    })

    it('records a failed invocation with engine::log::error, its status in the message', async () => {
      register('orders::refused', () => {
        throw createError({ message: 'Out of stock', status: 409 })
      }, { drain: createIIIDrain(client) })

      await engine.invoke('orders::refused', {})

      await vi.waitFor(() => expect(logOf('orders::refused')).toBeDefined(), WAIT)
      const call = defined(logOf('orders::refused'), 'engine log call')
      expect(call.function_id).toBe('engine::log::error')
      expect(call.payload.message).toBe('III orders::refused (409)')
      expect(call.payload.data).toMatchObject({ level: 'error', status: 409, error: { message: 'Out of stock' } })
    })

    it('records a fatal event with engine::log::error and keeps fatal in the data', async () => {
      await createIIIDrain(client)(makeContext(makeWideEvent({ path: 'orders::fatal', level: 'fatal' })))

      await vi.waitFor(() => expect(logOf('orders::fatal')).toBeDefined(), WAIT)
      const call = defined(logOf('orders::fatal'), 'engine log call')
      expect(call.function_id).toBe('engine::log::error')
      expect(call.payload.data.level).toBe('fatal')
    })

    it('sends a batch from a drain pipeline, each call in the trace of its own event', async () => {
      const drain = createDrainPipeline<DrainContext>({ batch: { size: 2, intervalMs: 600_000 } })(createIIIDrain(client))
      register('orders::batched', () => null, { drain })

      // The batch is sent from inside the second invocation, so the first call only keeps its trace if the drain names it.
      await engine.invoke('orders::batched', {}, { traceparent: `00-${'1'.repeat(32)}-${PARENT_SPAN_ID}-01` })
      await engine.invoke('orders::batched', {}, { traceparent: `00-${'2'.repeat(32)}-${PARENT_SPAN_ID}-01` })

      await vi.waitFor(() => expect(logsOf('orders::batched')).toHaveLength(2), WAIT)
      expect(new Set(logsOf('orders::batched').map(l => l.payload.trace_id))).toEqual(new Set(['1'.repeat(32), '2'.repeat(32)]))
    })

    it('keeps a forked event in the trace of its invocation when another invocation flushes it', async () => {
      const { drain: seen } = createPipelineSpies()
      const toEngine = createDrainPipeline<DrainContext>({ batch: { size: 3, intervalMs: 600_000 } })(createIIIDrain(client))
      const drain = composeDrains([toEngine, seen])
      register('orders::forking', () => {
        defined(useLogger().fork, 'fork')('notify', () => {
          useLogger().set({ notified: true })
        })
        return null
      }, { drain })
      register('orders::later', () => null, { drain })

      await engine.invoke('orders::forking', {}, { traceparent: `00-${'3'.repeat(32)}-${PARENT_SPAN_ID}-01` })
      await vi.waitFor(() => expect(findEventViaDrain(seen, e => e.operation === 'notify')).toBeDefined(), WAIT)
      await engine.invoke('orders::later', {}, { traceparent: `00-${'4'.repeat(32)}-${PARENT_SPAN_ID}-01` })

      await vi.waitFor(() => expect(engine.engineLogs.find(l => l.payload.data.operation === 'notify')).toBeDefined(), WAIT)
      const forked = defined(engine.engineLogs.find(l => l.payload.data.operation === 'notify'), 'forked call')
      expect(forked.payload.trace_id).toBe('3'.repeat(32))
    })

    it('keeps a malformed trace id in the data and names no trace', async () => {
      await createIIIDrain(client)(makeContext(makeWideEvent({ path: 'orders::untraced', level: 'warn', traceId: 'not-a-trace-id' })))

      await vi.waitFor(() => expect(logOf('orders::untraced')).toBeDefined(), WAIT)
      const call = defined(logOf('orders::untraced'), 'engine log call')
      expect(call.function_id).toBe('engine::log::warn')
      expect(call.payload).not.toHaveProperty('trace_id')
      expect(call.payload.data.traceId).toBe('not-a-trace-id')
    })

    it('keeps a span id without a trace id in the data and names neither', async () => {
      await createIIIDrain(client)(makeContext(makeWideEvent({ path: 'orders::traceless', spanId: PARENT_SPAN_ID })))

      await vi.waitFor(() => expect(logOf('orders::traceless')).toBeDefined(), WAIT)
      const call = defined(logOf('orders::traceless'), 'engine log call')
      expect(call.payload).not.toHaveProperty('trace_id')
      expect(call.payload).not.toHaveProperty('span_id')
      expect(call.payload.data.spanId).toBe(PARENT_SPAN_ID)
    })

    it('names the trace of an event that has a trace id but no span id', async () => {
      await createIIIDrain(client)(makeContext(makeWideEvent({ path: 'orders::spanless', traceId: TRACE_ID })))

      await vi.waitFor(() => expect(logOf('orders::spanless')).toBeDefined(), WAIT)
      const call = defined(logOf('orders::spanless'), 'engine log call')
      expect(call.payload.trace_id).toBe(TRACE_ID)
      expect(call.payload).not.toHaveProperty('span_id')
      expect(call.payload.data).not.toHaveProperty('traceId')
    })

    describe('mode opentelemetry', () => {
      it('keeps the event timestamp and a fatal severity on the record', async () => {
        const timestamp = '2026-12-11T08:00:00.000Z'
        await createIIIDrain(client, { mode: 'opentelemetry' })(makeContext(makeWideEvent({ path: 'orders::otel-fatal', level: 'fatal', timestamp })))

        await vi.waitFor(() => expect(engine.logRecords.find(r => r.body.stringValue.includes('orders::otel-fatal'))).toBeDefined(), WAIT)
        const record = defined(engine.logRecords.find(r => r.body.stringValue.includes('orders::otel-fatal')), 'log record')
        expect(record.severityText).toBe('FATAL')
        expect(record.timeUnixNano).toBe(String(Date.parse(timestamp) * 1_000_000))
        expect(record.attributes.map(a => a.key)).not.toContain('level')
        expect(record.attributes.map(a => a.key)).not.toContain('timestamp')
      })

      it.each([
        ['a span id but no trace id', { spanId: 'b'.repeat(16) }],
        ['a malformed trace id', { traceId: 'not-a-trace', spanId: 'c'.repeat(16) }],
      ])('keeps both ids as attributes and joins the active trace for %s', async (name, ids) => {
        const path = `orders::otel-${name.replaceAll(' ', '-')}`
        register(path, () => null, {
          enrich: ({ event }) => {
            delete event.traceId
            Object.assign(event, ids)
          },
          drain: createIIIDrain(client, { mode: 'opentelemetry' }),
        })

        await engine.invoke(path, {}, { traceparent: `00-${TRACE_ID}-${PARENT_SPAN_ID}-01` })

        await vi.waitFor(() => expect(engine.logRecords.find(r => JSON.parse(r.body.stringValue).path === path)).toBeDefined(), WAIT)
        const record = defined(engine.logRecords.find(r => JSON.parse(r.body.stringValue).path === path), 'log record')
        expect(record.traceId).toBe(TRACE_ID)
        expect(record.spanId).not.toBe(ids.spanId)
        expect(record.attributes.map(a => a.key)).toEqual(expect.arrayContaining(Object.keys(ids)))
      })

      it('sends each event through the SDK logger as a record in the event trace', async () => {
        register('orders::otel', () => {
          useLogger().set({ shipment: { carrier: 'post', tracking: undefined } })
          return null
        }, { drain: createIIIDrain(client, { mode: 'opentelemetry' }) })

        await engine.invoke('orders::otel', {}, { traceparent: `00-${TRACE_ID}-${PARENT_SPAN_ID}-01` })

        await vi.waitFor(() => expect(engine.logRecords.find(r => JSON.parse(r.body.stringValue).path === 'orders::otel')).toBeDefined(), WAIT)
        const record = defined(engine.logRecords.find(r => JSON.parse(r.body.stringValue).path === 'orders::otel'), 'log record')
        const event = JSON.parse(record.body.stringValue)
        expect(record.traceId).toBe(TRACE_ID)
        expect(record.spanId).toBe(event.spanId)
        expect(record.severityText).toBe('INFO')
        expect(record.attributes.map(a => a.key)).toEqual(expect.arrayContaining(['path', 'iii', 'shipment']))
        expect(record.attributes.map(a => a.key)).not.toContain('traceId')
        const shipment = defined(record.attributes.find(a => a.key === 'shipment'), 'shipment attribute')
        expect(shipment.value.kvlistValue?.values.map(v => v.key)).toEqual(['carrier'])
      })

      it('keeps each batched record in the trace of its own event', async () => {
        const drain = createDrainPipeline<DrainContext>({ batch: { size: 2, intervalMs: 600_000 } })(createIIIDrain(client, { mode: 'opentelemetry' }))
        register('orders::otel-batched', () => null, { drain })

        await engine.invoke('orders::otel-batched', {}, { traceparent: `00-${'5'.repeat(32)}-${PARENT_SPAN_ID}-01` })
        await engine.invoke('orders::otel-batched', {}, { traceparent: `00-${'6'.repeat(32)}-${PARENT_SPAN_ID}-01` })

        await vi.waitFor(() => expect(engine.logRecords.filter(r => r.body.stringValue.includes('orders::otel-batched'))).toHaveLength(2), WAIT)
        const records = engine.logRecords.filter(r => r.body.stringValue.includes('orders::otel-batched'))
        expect(new Set(records.map(r => r.traceId))).toEqual(new Set(['5'.repeat(32), '6'.repeat(32)]))
      })
    })
  })
})
