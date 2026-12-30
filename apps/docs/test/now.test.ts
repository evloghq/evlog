import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseReleases } from '../app/utils/releases'
import { nowPosts, formatDay, withoutNow } from '../app/utils/now'

const root = resolve(import.meta.dirname, '..')
const dir = resolve(root, 'content/now')

const post = (name: string, date: string) => ({ path: `/now/${name}`, title: name, description: '', date, cover: 'dock' })
const navigation = [
  { path: '/start', title: 'Start', children: [{ path: '/start/quick-start', title: 'Quick start' }] },
  { path: '/now', title: 'Now', children: [{ path: '/now', title: 'Now' }, post('older', '2026-12-09'), post('newest', '2027-01-18'), post('middle', '2026-12-27')] },
]

describe('/now', () => {
  it('lists posts newest first, without its own index page', () => {
    expect(nowPosts(navigation).map(({ path }) => path)).toEqual(['/now/newest', '/now/middle', '/now/older'])
  })

  it('has no posts on a branch without posts', () => {
    expect(nowPosts(navigation.slice(0, 1))).toEqual([])
  })

  it('stays out of the docs navigation', () => {
    expect(withoutNow(navigation).map(({ path }) => path)).toEqual(['/start'])
  })

  it('prints the day a post was dated, in any time zone', () => {
    expect(formatDay('2027-01-01')).toBe('January 1, 2027')
  })
})

describe('a list of articles that failed to load', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('answers with its own error, since a 404 would replace the cached page', async () => {
    const { useNowPosts } = await import('../app/composables/useNowPosts')
    vi.stubGlobal('createError', (error: object) => error)
    vi.stubGlobal('inject', () => ({ posts: { value: [] }, error: { value: { statusCode: 503, statusMessage: 'Content lookup failed' } } }))
    expect(() => useNowPosts()).toThrow(expect.objectContaining({ statusCode: 503 }))
  })
})

describe('releases', () => {
  const release = (tag: string, published: string, body = '### Bug Fixes 🐞\n* One by @a in https://github.com/evloghq/evlog/pull/1') =>
    ({ tag_name: tag, draft: false, published_at: published, body, prerelease: tag.includes('beta'), html_url: `https://github.com/evloghq/evlog/releases/${tag}` })

  it('keeps evlog and its betas, newest first', () => {
    const versions = parseReleases([release('evlog@2.40.1', '2026-12-10T09:00:00Z'), release('@evlog/cli@0.14.0', '2026-12-18T09:00:00Z'), release('evlog@3.0.0-beta.6', '2026-12-18T09:00:00Z')])
    expect(versions.map(({ version, beta, date }) => [version, beta, date])).toEqual([['3.0.0-beta.6', true, '2026-12-18'], ['2.40.1', false, '2026-12-10']])
  })

  it('leaves out a draft, which has no date yet', () => {
    const draft = { ...release('evlog@2.42.0', ''), draft: true, published_at: null as unknown as string }
    expect(parseReleases([draft, release('evlog@2.41.0', '2026-12-18T09:00:00Z')]).map(({ version }) => version)).toEqual(['2.41.0'])
  })

  it('reads a change as prose, whatever its commit looked like', () => {
    const body = [
      '## What\'s Changed',
      '### Features 🚀',
      '* feat(better-auth): accept a lazy auth instance by @HugoRCD in https://github.com/evloghq/evlog/pull/1308',
      '* feat(repo): add pnpm health by @HugoRCD in https://github.com/evloghq/evlog/pull/1288',
      '* `evlog/ai` follows up on [#1348](https://github.com/evloghq/evlog/issues/1348) by @HugoRCD in https://github.com/evloghq/evlog/pull/1350',
      '### Bug Fixes 🐞',
      '* - fix: keep `log.audit()` by @evlogai[bot] in https://github.com/evloghq/evlog/pull/9',
      '* - fix(docs): correct the guide by @HugoRCD in https://github.com/evloghq/evlog/pull/10',
      '## New Contributors',
      '* @onmax made their first contribution in https://github.com/evloghq/evlog/pull/1375',
      '### Dependency Updates 📦',
      '* chore(deps): bump nitro by @dependabot[bot] in https://github.com/evloghq/evlog/pull/1343',
      '**Full Changelog**: https://github.com/evloghq/evlog/compare/a...b',
    ].join('\r\n')
    expect(parseReleases([release('evlog@2.40.1', '2026-12-10T09:00:00Z', body)])[0]!.groups).toEqual([
      { label: 'New', changes: [
        { text: 'better-auth: accept a lazy auth instance', pr: 'https://github.com/evloghq/evlog/pull/1308' },
        { text: '`evlog/ai` follows up on #1348', pr: 'https://github.com/evloghq/evlog/pull/1350' },
      ] },
      { label: 'Fixed', changes: [{ text: 'Keep `log.audit()`', pr: 'https://github.com/evloghq/evlog/pull/9' }] },
    ])
  })
})

describe('server handlers', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('reads every page of releases, since other packages fill the first one', async () => {
    const page = (tag: string, length: number) => Array.from({ length }, (_, i) => ({
      tag_name: `${tag}${i}`, draft: false, published_at: '2026-05-01T09:00:00Z', prerelease: false, html_url: '', body: '### Bug Fixes\n* One',
    }))
    const pages = [page('@evlog/cli@0.0.', 100), page('evlog@2.0.', 3)]
    vi.stubGlobal('defineCachedEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('githubToken', () => undefined)
    vi.stubGlobal('$fetch', (_url: string, { query }: { query: { page?: number } }) => Promise.resolve(pages[(query.page ?? 1) - 1]))
    const { default: handler } = await import('../server/api/releases.get') as unknown as { default: () => Promise<unknown[]> }
    expect(await handler()).toHaveLength(3)
  })

  it('dates /now by its own page when that changed last', async () => {
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('useRuntimeConfig', () => ({ contentCommitDates: { 'now/index': '2027-02-01' } }))
    vi.stubGlobal('$fetch', () => Promise.resolve([{ date: '2027-01-20' }]))
    vi.stubGlobal('getProdContent', () => ({
      navigation: () => [{ path: '/now', title: 'Now', page: false, children: [{ path: '/now', title: 'Now', stem: 'now/index' }, post('newest', '2027-01-18')] }],
    }))
    const { default: handler } = await import('../server/api/__sitemap__/urls.get') as unknown as { default: (event: object) => Promise<{ loc: string, lastmod?: string }[]> }
    expect((await handler({})).find(({ loc }) => loc === '/now')?.lastmod).toBe('2027-02-01')
  })
})

const posts = existsSync(dir) ? readdirSync(dir).filter(file => file !== 'index.md') : []

describe.runIf(posts.length)('a published post', () => {
  const route = readFileSync(resolve(root, 'server/routes/og/[...path].get.ts'), 'utf8')

  it.each(posts)('%s has a date, a search title that fits, and every file of its image', (file) => {
    const source = readFileSync(resolve(dir, file), 'utf8')
    expect(source).toMatch(/^ {2}date: \d{4}-\d{2}-\d{2}$/m)
    expect(source).toMatch(/^ {2}alt: '.{20,}'$/m)
    const search = source.match(/^seo:\n {2}title: '(.+)'$/m)?.[1]
    expect(`${search} · evlog`.length).toBeLessThanOrEqual(60)
    expect(search).toBeTruthy()
    const [, kind, name] = source.match(/^ {2}(cover|figure): (\w+)$/m)!
    const files = kind === 'cover' ? [`${name}.webp`, `${name}.mp4`, `${name}-start.webp`] : [`${name}.webp`]
    for (const image of files) expect(existsSync(resolve(root, 'public/now', image)), image).toBe(true)
    expect(route.match(new RegExp(`const ${kind}s.*= \\{(.*)\\}`))?.[1]).toMatch(new RegExp(`\\b${name}\\b`))
  })
})
