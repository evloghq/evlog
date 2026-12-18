import type { SessionAuthContext } from 'eve/context'
import type { MemoryScopeContext } from 'eve/memory'
import { defaultNamespace } from 'eve/memory'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const read = { key: 'evlog/maintainer', signal: new AbortController().signal }

async function loadMemory(env: Record<string, string | undefined> = {}) {
  vi.resetModules()
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('EVE_RUN_MODE', undefined)
  vi.stubEnv('EVI_MEMORY_ENABLED', '1')
  vi.stubEnv('EVI_SLACK_TEAM_ID', 'T0123')
  vi.stubEnv('MAINTAINER_SLACK_ID', 'U0HUGO')
  vi.stubEnv('MAINTAINER_GITHUB_ID', '12345')
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  return await import('./memory')
}

beforeEach(() => {
  vi.unstubAllEnvs()
})

function auth(principalId: string, overrides: Partial<SessionAuthContext> = {}): SessionAuthContext {
  return { attributes: {}, authenticator: 'slack-webhook', principalId, principalType: 'user', ...overrides }
}

function context(
  current: SessionAuthContext | null,
  channel: string,
  visibility?: 'public' | 'private',
): MemoryScopeContext {
  return {
    abortSignal: new AbortController().signal,
    session: { id: 'sess', auth: { current, initiator: current } },
    channel: { kind: channel as `channel:${string}`, metadata: {} },
    ...(visibility && {
      conversation: { space: { id: 'slack:T0123:C1', type: visibility === 'private' ? 'direct' : 'shared', visibility } },
    }),
  } as MemoryScopeContext
}

const hugoSlack = auth('slack:T0123:U0HUGO')
const hugoGithub = auth('github:12345', { authenticator: 'github' })
const member = auth('slack:T0123:U0ALICE')

describe('memoryBackend', () => {
  it('ignores the project-wide blob store', async () => {
    const { memoryBackend } = await loadMemory({
      EVE_MEMORY_BLOB_READ_WRITE_TOKEN: '',
      BLOB_STORE_ID: 'store_public',
      BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_public_xxx',
    })
    const backend = memoryBackend()

    expect(await backend.read(read)).toBeNull()
    const written = await backend.write({ ...read, content: 'kept', expectedVersion: null })

    expect(await backend.read(read)).toEqual(written)
  })

  it('uses the memory store when its token is configured', async () => {
    const { memoryBackend } = await loadMemory({ EVE_MEMORY_BLOB_READ_WRITE_TOKEN: 'bogus' })
    const backend = memoryBackend()

    await expect(backend.read(read)).rejects.toThrow('unable to extract store ID')
  })
})

describe('team memory', () => {
  it('reads the document the single memory slot wrote', async () => {
    const { teamNamespace } = await loadMemory()
    const slot = { appRoot: '/app', node: '__root__' }
    expect(teamNamespace({ ...slot, slot: 'team' })).toBe(defaultNamespace({ ...slot, slot: 'memory' }))
  })

  it('is one scope for every maintainer, in public places too, and off for everyone else', async () => {
    const { teamScope } = await loadMemory()
    expect(teamScope(context(hugoSlack, 'channel:slack', 'public'))).toEqual(['evlog', 'maintainer'])
    expect(teamScope(context(member, 'channel:slack', 'private'))).toEqual(['evlog', 'maintainer'])
    expect(teamScope(context(hugoGithub, 'channel:github'))).toEqual(['evlog', 'maintainer'])
    expect(teamScope(context(auth('github:99999', { authenticator: 'github' }), 'channel:github'))).toBeNull()
  })

  it('turns off with the rollback flag', async () => {
    const { teamScope } = await loadMemory({ EVI_MEMORY_ENABLED: undefined })
    expect(teamScope(context(hugoSlack, 'channel:slack', 'private'))).toBeNull()
  })
})

describe('person memory', () => {
  it('merges the maintainer identities into one document', async () => {
    const { personScope } = await loadMemory({ EVI_MAINTAINER_TOKEN: 'tok', MAINTAINER_PHONE: '+33600000000' })
    const maintainer = ['evlog', 'person', 'maintainer']
    expect(personScope(context(hugoSlack, 'channel:slack', 'private'))).toEqual(maintainer)
    expect(personScope(context(auth('imessage:+33600000000', { authenticator: 'photon' }), 'channel:photon', 'private'))).toEqual(maintainer)
    expect(personScope(context(auth('mcp:maintainer', { authenticator: 'mcp' }), 'channel:mcp'))).toEqual(maintainer)
  })

  it('keys every other workspace member by their own principal', async () => {
    const { personScope } = await loadMemory()
    expect(personScope(context(member, 'channel:slack', 'private'))).toEqual(['evlog', 'person', 'slack:T0123:U0ALICE'])
  })

  it('without MAINTAINER_SLACK_ID, keeps the maintainer Slack document apart', async () => {
    const { personScope } = await loadMemory({ MAINTAINER_SLACK_ID: undefined })
    expect(personScope(context(hugoSlack, 'channel:slack', 'private'))).toEqual(['evlog', 'person', 'slack:T0123:U0HUGO'])
  })

  it('follows a person into public Slack channels, and stays out of GitHub and Linear', async () => {
    const { personScope } = await loadMemory()
    expect(personScope(context(member, 'channel:slack', 'public'))).toEqual(['evlog', 'person', 'slack:T0123:U0ALICE'])
    expect(personScope(context(hugoSlack, 'channel:slack'))).toEqual(['evlog', 'person', 'maintainer'])
    expect(personScope(context(hugoGithub, 'channel:github'))).toBeNull()
    expect(personScope(context(auth('linear:abc', { authenticator: 'linear' }), 'channel:linear'))).toBeNull()
  })

  it('is off for scheduled runs, strangers, and the rollback flag', async () => {
    const { personScope } = await loadMemory()
    const scheduled = auth('slack:T0123:U0HUGO', { attributes: { evi_scheduled_task: 'true' } })
    expect(personScope(context(scheduled, 'channel:slack', 'private'))).toBeNull()
    expect(personScope(context(auth('slack:T9999:U0BOB'), 'channel:slack', 'private'))).toBeNull()
    const disabled = await loadMemory({ EVI_MEMORY_ENABLED: undefined })
    expect(disabled.personScope(context(hugoSlack, 'channel:slack', 'private'))).toBeNull()
  })
})
