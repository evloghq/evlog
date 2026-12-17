import memoryDriver from 'unstorage/drivers/memory'
import { expect, it, vi } from 'vitest'
import { fetchLastContentCommit } from '../utils/github'

vi.mock('../utils/github', () => ({ fetchLastContentCommit: vi.fn() }))

it('reuses a branch lookup within a deployment but reads fresh content on rollout', async () => {
  vi.stubGlobal('refCacheDriver', memoryDriver)
  vi.stubGlobal('useRuntimeConfig', () => ({ docs: { github: { owner: 'evloghq', repo: 'evlog' } } }))
  vi.mocked(fetchLastContentCommit).mockResolvedValueOnce('old').mockResolvedValueOnce('new')
  try {
    const { resolveContentSha } = await import('../server/utils/github')
    vi.stubEnv('VERCEL_DEPLOYMENT_ID', 'first')
    expect(await resolveContentSha('main', 'apps/docs/content')).toBe('old')
    expect(await resolveContentSha('main', 'apps/docs/content')).toBe('old')
    vi.stubEnv('VERCEL_DEPLOYMENT_ID', 'second')
    expect(await resolveContentSha('main', 'apps/docs/content')).toBe('new')
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
