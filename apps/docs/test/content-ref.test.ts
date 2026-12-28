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

it.each([403, 404, 500])('reports a lookup GitHub answers with %i as a 503, which the page cache does not store', async (status) => {
  vi.stubGlobal('refCacheDriver', memoryDriver)
  vi.stubGlobal('useRuntimeConfig', () => ({ docs: { github: { owner: 'evloghq', repo: 'evlog' } } }))
  vi.stubGlobal('createError', (input: object) => Object.assign(new Error('lookup failed'), input))
  vi.stubEnv('VERCEL_DEPLOYMENT_ID', `refused-${status}`)
  vi.mocked(fetchLastContentCommit).mockReset()
    .mockRejectedValueOnce(Object.assign(new Error(`GitHub commits query failed with ${status}`), { statusCode: status }))
    .mockResolvedValueOnce('recovered')
  try {
    const { resolveContentSha } = await import('../server/utils/github')
    await expect(resolveContentSha('main', 'apps/docs/content')).rejects.toMatchObject({ statusCode: 503 })
    expect(await resolveContentSha('main', 'apps/docs/content')).toBe('recovered')
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
