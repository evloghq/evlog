import type { MemoryNamespaceContext, MemoryScopeContext } from 'eve/memory'
import type { MemoryDocumentBackend } from 'eve/memory/file'
import { defaultNamespace } from 'eve/memory'
import { inMemory } from 'eve/memory/file'
import { vercelBlob } from 'eve/memory/file/vercel'
import { MAINTAINER_PRINCIPALS, isMaintainer } from './trust'

/**
 * Storage for the memory documents, named rather than probed.
 *
 * eve's default backend reads credentials from `EVE_MEMORY_BLOB_*` and then
 * falls back to the project-wide `BLOB_*` pair, which points at the public
 * screenshot store. The backend always reads with private access, a public
 * store rejects that, and the rejection escalates to an unrecoverable turn
 * failure instead of an empty slot, so every session dies. The read-write
 * token carries its own store id and never resolves through OIDC, which is
 * scoped per deployment environment; its absence means local development.
 */
export function memoryBackend(): MemoryDocumentBackend {
  const token = process.env.EVE_MEMORY_BLOB_READ_WRITE_TOKEN
  return token ? vercelBlob({ token }) : inMemory()
}

/** `EVI_MEMORY_ENABLED=1` is the whole rollback: unset, both slots vanish and the documents stay in storage. */
function memoryEnabled(): boolean {
  return process.env.EVI_MEMORY_ENABLED === '1'
}

/**
 * The team document lives where the single `memory` slot kept it: eve keys a
 * document by namespace and scope only, so naming the old slot here keeps the
 * existing document without a migration.
 */
export function teamNamespace(context: MemoryNamespaceContext): string {
  return defaultNamespace({ ...context, slot: 'memory' })
}

/** Every maintainer shares one team document; nobody else has one. */
export function teamScope({ session }: MemoryScopeContext): readonly string[] | null {
  if (!memoryEnabled()) return null
  return isMaintainer(session.auth.current) ? ['evlog', 'maintainer'] : null
}

/**
 * Channels whose every reader is on the team: the Slack workspace (its public
 * channels included, since only full members get in), the MCP server, and
 * the web chat. GitHub and Linear threads are readable outside the team.
 */
const TEAM_CHANNELS: ReadonlySet<string> = new Set(['channel:slack', 'channel:mcp', 'channel:eve'])

/**
 * One document per person, recalled wherever only the team reads the reply:
 * any Slack channel or DM, an iMessage chat, the MCP server, the web chat.
 * GitHub and Linear stay out. When another person speaks in the same
 * session, eve recalls their document in place of the previous one.
 *
 * The maintainer's principals (`MAINTAINER_PRINCIPALS`) share one document,
 * so a fact saved from Slack is recalled on iMessage. Every other trusted
 * Slack member is keyed by their own principal.
 */
export function personScope({ session, channel, conversation }: MemoryScopeContext): readonly string[] | null {
  if (!memoryEnabled()) return null
  const auth = session.auth.current
  if (!isMaintainer(auth)) return null
  if (conversation?.space?.visibility !== 'private' && !TEAM_CHANNELS.has(channel.kind)) return null
  const person = auth === null || MAINTAINER_PRINCIPALS.has(auth.principalId) ? 'maintainer' : auth.principalId
  return ['evlog', 'person', person]
}
