import { createServer } from 'node:http'
import { registerWorker } from 'iii-sdk'
import { createError, initLogger, parseError, type EnrichContext } from 'evlog'
import { createIIIDrain, useLogger, withEvlog } from 'evlog/iii'
import { createPostHogDrain } from 'evlog/posthog'
import { composeDrains } from 'evlog/toolkit'
import { testUI } from './ui'

initLogger({
  env: { service: 'iii-example' },
  pretty: true,
})

const worker = registerWorker(process.env.III_URL, { workerName: 'evlog-example' })

const iii = withEvlog(worker, {
  workerName: 'evlog-example',
  drain: composeDrains([createIIIDrain(worker), createPostHogDrain()]),
  enrich: (ctx: EnrichContext) => {
    ctx.event.runtime = 'node'
    ctx.event.pid = process.pid
  },
})

iii.registerFunction('example::health', () => {
  useLogger().set({ check: 'health' })
  return { ok: true }
})

function loadUser(id: string) {
  const log = useLogger()
  const user = { id, name: 'Alice', plan: 'pro', email: 'alice@example.com' }
  const [local, domain] = user.email.split('@')
  log.set({ user: { id, name: user.name, plan: user.plan, email: `${local[0]}***@${domain}` } })
  return user
}

iii.registerFunction('example::get-user', ({ id }: { id: string }) => {
  const user = loadUser(id)
  const orders = [{ id: 'order_1', total: 4999 }, { id: 'order_2', total: 1299 }]
  useLogger().set({ orders: { count: orders.length, totalRevenue: orders.reduce((sum, o) => sum + o.total, 0) } })
  return { user, orders }
})

iii.registerFunction('example::place-order', async ({ userId, sku }: { userId: string, sku: string }) => {
  const log = useLogger()
  log.set({ order: { sku } })
  const { user } = await iii.call<{ id: string }, { user: { plan: string } }>({
    function_id: 'example::get-user',
    payload: { id: userId },
  })
  log.set({ order: { plan: user.plan, total: 2599 } })
  return { orderId: 'order_3', sku }
})

iii.registerFunction('example::checkout', () => {
  throw createError({
    message: 'Payment failed',
    status: 402,
    why: 'Card declined by issuer',
    fix: 'Try a different card or payment method',
    link: 'https://docs.example.com/payments/declined',
  })
})

const routes: Record<string, (body: Record<string, string>) => { function_id: string, payload: unknown }> = {
  'GET /health': () => ({ function_id: 'example::health', payload: {} }),
  'GET /users/42': () => ({ function_id: 'example::get-user', payload: { id: '42' } }),
  'POST /orders': body => ({ function_id: 'example::place-order', payload: body }),
  'GET /checkout': () => ({ function_id: 'example::checkout', payload: {} }),
}

createServer(async (req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html' }).end(testUI())
    return
  }
  const route = routes[`${req.method} ${req.url}`]
  if (!route) {
    res.writeHead(404).end()
    return
  }
  try {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const result = await iii.call(route(raw ? JSON.parse(raw) : {}))
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result))
  } catch (error) {
    // The client went away mid-request: there is no one to answer.
    if (res.destroyed) return
    // Only the message and the stack cross iii: `why`, `fix` and `link` stay on the callee's wide event.
    const parsed = parseError(error)
    res.writeHead(parsed.status, { 'content-type': 'application/json' }).end(JSON.stringify({ message: parsed.message }))
  }
}).listen(3000)

// Shutting the client down flushes evlog's drains before the connection closes.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void iii.shutdown().then(() => process.exit(0))
  })
}

console.log('iii example started on http://localhost:3000')
