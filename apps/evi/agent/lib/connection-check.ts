import type { McpClientConnectionDefinition } from 'eve/connections'
import type { SessionAuthContext, SessionContext } from 'eve/context'
import { z } from 'zod'
import board from '../connections/board'
import docs from '../connections/docs'
import linear from '../connections/linear'
import telemetry from '../connections/telemetry'
import vercel from '../connections/vercel'
import { eviErrors } from './errors'
import { flattenInline } from './failure'
import { jobLogger } from './job'
import { scheduleTarget, slackApi } from './slack'

/** Every file in `agent/connections/`, by connection name. */
export const connections: Record<string, McpClientConnectionDefinition> = { board, docs, linear, telemetry, vercel }

const PROTOCOL_VERSION = '2025-06-18'

const toolsPage = z.object({ tools: z.array(z.object({ name: z.string() })), nextCursor: z.string().nullish() })

async function bearer({ auth, url }: McpClientConnectionDefinition, caller: SessionAuthContext) {
  if (!auth) return undefined
  const session = { session: { auth: { current: caller, initiator: caller } } } as unknown as SessionContext
  const provider = typeof auth === 'function' ? await auth(session) : auth
  return (await provider.getToken({ principal: { type: 'app' }, connection: { url } })).token
}

const replySchema = z.object({ id: z.unknown().optional(), result: z.unknown().optional() })

/**
 * A Streamable HTTP server answers a request with JSON or with an event stream,
 * whichever it prefers. It may keep the stream open after the reply, so reading
 * stops there.
 */
async function replyTo(id: number, response: Response): Promise<unknown> {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return replySchema.parse(await response.json()).result
  let buffer = ''
  for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
    const events = (buffer + chunk).split(/\r?\n\r?\n/)
    buffer = events.pop()!
    for (const event of events) {
      const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n')
      if (data.trim() === '') continue
      const message = replySchema.parse(JSON.parse(data))
      if (message.id === id) return message.result
    }
  }
  return undefined
}

/** The tool names a connection's server lists for Evi's own credential. */
async function servedTools(connection: McpClientConnectionDefinition, caller: SessionAuthContext): Promise<Set<string>> {
  const token = await bearer(connection, caller)
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/event-stream',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  })
  const signal = AbortSignal.timeout(30_000)
  const post = async (message: Record<string, unknown>) => {
    const response = await fetch(connection.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', ...message }), signal })
    if (!response.ok) throw eviErrors.MCP_REQUEST_FAILED({ method: String(message.method), responseStatus: response.status })
    return response
  }

  const initialized = await post({
    id: 0,
    method: 'initialize',
    params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'evi-connection-check', version: '1' } },
  })
  const negotiated = z.object({ protocolVersion: z.string() }).parse(await replyTo(0, initialized))
  headers.set('MCP-Protocol-Version', negotiated.protocolVersion)
  const sessionId = initialized.headers.get('mcp-session-id')
  if (sessionId) headers.set('Mcp-Session-Id', sessionId)
  await (await post({ method: 'notifications/initialized' })).body?.cancel()

  const names = new Set<string>()
  let cursor: string | undefined
  let id = 1
  do {
    const page = toolsPage.parse(await replyTo(id, await post({ id, method: 'tools/list', params: cursor ? { cursor } : {} })))
    for (const tool of page.tools) names.add(tool.name)
    cursor = page.nextCursor ?? undefined
    id++
  } while (cursor)
  return names
}

/**
 * Compares each connection's `tools.allow` with the tools its server lists and
 * posts the differences to the maintainer's Slack channel; no difference posts
 * nothing. eve drops an allowed name the server no longer serves without an
 * error, so a rename is otherwise invisible until a run needs the tool. A
 * server that cannot be listed is reported too: Evi cannot use it either.
 */
export async function checkConnections(
  caller: SessionAuthContext,
  checked: Record<string, McpClientConnectionDefinition> = connections,
): Promise<void> {
  const target = scheduleTarget()
  const log = jobLogger('connections.check')
  const missing: Record<string, string[]> = {}
  const unreachable: string[] = []
  const findings = await Promise.all(Object.entries(checked).map(async ([name, connection]) => {
    const allowed = connection.tools && 'allow' in connection.tools ? connection.tools.allow : []
    try {
      const served = await servedTools(connection, caller)
      const gone = allowed.filter(tool => !served.has(tool))
      if (gone.length === 0) return []
      missing[name] = gone
      return [`• *${name}* no longer serves ${gone.map(tool => `\`${tool}\``).join(', ')} (${gone.length} of ${allowed.length} allowed tools). Update \`agent/connections/${name}.ts\` and the skills that name them.`]
    } catch (error) {
      unreachable.push(name)
      return [`• *${name}* could not list its tools: ${flattenInline((error as Error).message)}`]
    }
  }))
  log.set({ connections: { checked: Object.keys(checked).length, missing, unreachable } })
  await log.deliver()

  const lines = findings.flat()
  if (lines.length === 0) return
  const response = await slackApi('chat.postMessage', {
    channel: target.channelId,
    text: ['Connection check: Evi has lost access to some of its tools.', ...lines].join('\n'),
  })
  if (!response.ok) throw eviErrors.SLACK_REQUEST_FAILED({ operation: 'chat.postMessage', slackError: response.error ?? 'unknown_error' })
}
