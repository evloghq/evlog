import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerWorker, type IIIClient } from 'iii-sdk'
import { type WebSocket, WebSocketServer } from 'ws'
import { initLogger } from '../../src/logger'
import { createIIIDrain, withEvlog } from '../../src/iii/index'
import { createPipelineSpies, findEventViaDrain, waitForDrainCalls } from '../helpers/framework'
import { defined } from '../helpers/defined'

const WAIT = { timeout: 5_000 }

interface EngineLogCall {
  function_id: string
  payload: { message: string, data: Record<string, unknown>, trace_id?: string }
}

// The SDK starts no OpenTelemetry for this worker, so it registers no context manager and
// no logger: the default drain still reaches the engine through its log functions.
describe('createIIIDrain with OpenTelemetry off for the worker', () => {
  const logs: EngineLogCall[] = []
  let worker: WebSocket | undefined
  let server: WebSocketServer
  let client: IIIClient

  beforeAll(async () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    server = new WebSocketServer({ port: 0 })
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    server.on('connection', (socket: WebSocket) => {
      worker = socket
      socket.send(JSON.stringify({ type: 'workerregistered', worker_id: 'worker-1', features: ['observe.v1', 'observe.v2', 'observe.capture', 'local-dispatch.v1'] }))
      socket.on('message', (raw) => {
        const message = JSON.parse(String(raw)) as { type: string, function_id?: string, data: EngineLogCall['payload'] }
        if (message.type === 'invokefunction' && String(message.function_id).startsWith('engine::log::')) logs.push({ function_id: String(message.function_id), payload: message.data })
      })
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('engine is not listening on a port')
    client = registerWorker(`ws://127.0.0.1:${address.port}`, { enableMetricsReporting: false, otel: { enabled: false } })
  })

  afterAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await client.shutdown()
    await new Promise<void>(resolve => server.close(() => resolve()))
    vi.restoreAllMocks()
  })

  it('sends each event to engine::log, without trace ids', async () => {
    initLogger({ env: { service: 'iii-test' }, pretty: false })
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const { drain: seen } = createPipelineSpies()
    withEvlog(client, { drain: (ctx) => {
      seen(ctx)
      return createIIIDrain(client)(ctx)
    } }).registerFunction('orders::untraced', () => null)

    await vi.waitFor(() => expect(worker?.readyState).toBe(1), WAIT)
    defined(worker).send(JSON.stringify({ type: 'invokefunction', function_id: 'orders::untraced', invocation_id: randomUUID(), data: {} }))

    await waitForDrainCalls(seen, 1, WAIT.timeout)
    expect(defined(findEventViaDrain(seen, e => e.path === 'orders::untraced'), 'event')).not.toHaveProperty('traceId')
    await vi.waitFor(() => expect(logs.find(l => l.payload.data.path === 'orders::untraced')).toBeDefined(), WAIT)
    const call = defined(logs.find(l => l.payload.data.path === 'orders::untraced'), 'engine log call')
    expect(call.function_id).toBe('engine::log::info')
    expect(call.payload).not.toHaveProperty('trace_id')
  })
})
