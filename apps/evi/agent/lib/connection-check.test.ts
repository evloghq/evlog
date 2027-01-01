import { readdirSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { McpClientConnectionDefinition } from 'eve/connections'
import type { SessionAuthContext } from 'eve/context'
import { initLogger, type WideEvent } from 'evlog'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const post = vi.hoisted(() => vi.fn())
vi.mock('./slack', () => ({ scheduleTarget: () => ({ channelId: 'C0123' }), slackApi: post }))

const { checkConnections, connections } = await import('./connection-check')

const appAuth: SessionAuthContext = { attributes: {}, authenticator: 'app', principalId: 'eve:app', principalType: 'runtime' }
const drain = vi.fn<(ctx: { event: WideEvent }) => void>()
const servers: Server[] = []

interface ServerOptions {
  /** One array of tool names per page. */
  pages: string[][]
  /** Answer over an event stream, which stays open after the reply. */
  stream?: boolean
  token?: string
}

async function readJson(request: IncomingMessage) {
  let body = ''
  for await (const chunk of request) body += chunk
  return JSON.parse(body)
}

/** An MCP server that, like the real ones, needs its session id after `initialize`. */
async function serve({ pages, stream, token }: ServerOptions): Promise<string> {
  const server = createServer(async (request, response) => {
    const { id, method, params } = await readJson(request)
    if (token && request.headers.authorization !== `Bearer ${token}`) return response.writeHead(401).end()
    if (method !== 'initialize' && request.headers['mcp-session-id'] !== 'session-1') return response.writeHead(400).end()
    if (id === undefined) return response.writeHead(202).end()
    const page = Number(params.cursor ?? 0)
    const result = method === 'initialize'
      ? { protocolVersion: params.protocolVersion, capabilities: {}, serverInfo: { name: 'test', version: '1' } }
      : { tools: pages[page]!.map(name => ({ name })), ...(page + 1 < pages.length ? { nextCursor: String(page + 1) } : {}) }
    const message = JSON.stringify({ jsonrpc: '2.0', id, result })
    response.writeHead(200, { 'content-type': stream ? 'text/event-stream' : 'application/json', 'mcp-session-id': 'session-1' })
    if (!stream) return response.end(message)
    response.write(`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/message"}\n\nevent: message\ndata: ${message}\n\n`)
  })
  servers.push(server)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`
}

function connection(url: string, allow: string[], auth?: McpClientConnectionDefinition['auth']): McpClientConnectionDefinition {
  return { url, description: 'test', tools: { allow }, ...(auth ? { auth } : {}) }
}

beforeEach(() => {
  drain.mockClear()
  post.mockReset().mockResolvedValue({ ok: true })
  initLogger({ silent: true, drain })
})

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

describe('checkConnections', () => {
  it('checks every connection Evi has, each with an allowlist', () => {
    const files = readdirSync(new URL('../connections', import.meta.url)).map(file => file.replace(/\.ts$/, ''))
    expect(Object.keys(connections).sort()).toEqual(files.sort())
    for (const { tools } of Object.values(connections)) expect(tools).toHaveProperty('allow')
  })

  it('posts nothing when every allowed tool is served, across pages and response formats', async () => {
    await checkConnections(appAuth, {
      json: connection(await serve({ pages: [['a', 'extra'], ['b']] }), ['a', 'b']),
      stream: connection(await serve({ pages: [['c']], stream: true }), ['c']),
    })

    expect(post).not.toHaveBeenCalled()
    expect(drain.mock.calls[0]![0].event).toMatchObject({ job: 'connections.check', connections: { checked: 2, missing: {}, unreachable: [] } })
  })

  it('names the allowed tools a server no longer serves, and only those', async () => {
    await checkConnections(appAuth, {
      docs: connection(await serve({ pages: [['lookup']] }), ['lookup']),
      linear: connection(await serve({ pages: [['CreateIssue', 'ListIssues']] }), ['save_issue', 'ListIssues']),
    })

    expect(post).toHaveBeenCalledTimes(1)
    const [operation, body] = post.mock.calls[0]!
    expect(operation).toBe('chat.postMessage')
    expect(body.channel).toBe('C0123')
    expect(body.text).toContain('*linear* no longer serves `save_issue` (1 of 2 allowed tools)')
    expect(body.text).not.toContain('docs')
    expect(body.text).not.toContain('ListIssues')
  })

  it('lists tools with the credential the connection grants a scheduled run', async () => {
    const url = await serve({ pages: [['a']], token: 'granted' })
    const auth = vi.fn(() => ({ getToken: () => Promise.resolve({ token: 'granted' }) }))

    await checkConnections(appAuth, { linear: connection(url, ['a'], auth) })

    expect(auth).toHaveBeenCalledWith(expect.objectContaining({ session: { auth: { current: appAuth, initiator: appAuth } } }))
    expect(post).not.toHaveBeenCalled()
  })

  it('reports a server it cannot list and still checks the others', async () => {
    await checkConnections(appAuth, {
      board: connection(await serve({ pages: [['a']], token: 'granted' }), ['a']),
      linear: connection(await serve({ pages: [['CreateIssue']] }), ['save_issue']),
    })

    const [[, { text }]] = post.mock.calls as [[string, { text: string }]]
    expect(text).toContain('*board* could not list its tools: MCP initialize failed (HTTP 401)')
    expect(text).toContain('*linear* no longer serves `save_issue`')
    expect(drain.mock.calls[0]![0].event).toMatchObject({ connections: { missing: { linear: ['save_issue'] }, unreachable: ['board'] } })
  })

  it('fails the run when Slack refuses the post', async () => {
    post.mockResolvedValue({ ok: false, error: 'channel_not_found' })

    await expect(checkConnections(appAuth, { docs: connection(await serve({ pages: [[]] }), ['lookup']) }))
      .rejects.toMatchObject({ code: 'evi.SLACK_REQUEST_FAILED' })
  })
})
