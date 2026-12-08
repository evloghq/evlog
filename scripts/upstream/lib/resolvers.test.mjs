import { afterEach, describe, expect, it, vi } from 'vitest'

const lsRemote = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({
  execFile: (_cmd, args, _options, callback) => {
    try {
      callback(null, { stdout: lsRemote(args.at(-1)) })
    } catch (error) {
      callback(error)
    }
  },
}))

const { doc, locked, npm, published, ref, rename } = await import('./upstream.mjs')

/** Answers each request from `routes` by exact URL; anything else is a 404. */
function serve(routes) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const route = routes[url]
    if (route === undefined) return new Response('not found', { status: 404 })
    if (typeof route === 'number') return new Response('error', { status: route })
    return new Response(typeof route === 'string' ? route : JSON.stringify(route), { status: 200 })
  }))
}

const registry = pkg => `https://registry.npmjs.org/${encodeURIComponent(pkg)}`

afterEach(() => {
  vi.unstubAllGlobals()
  lsRemote.mockReset()
})

describe('npm', () => {
  it.each([
    ['repo-git-plus', { url: 'git+https://github.com/getsentry/sentry-javascript.git', directory: 'packages/core' }, 'getsentry/sentry-javascript'],
    ['repo-ssh', { url: 'git@github.com:DataDog/datadog-api-client-typescript.git' }, 'DataDog/datadog-api-client-typescript'],
    ['repo-shorthand', 'github:vercel/eve', 'vercel/eve'],
    ['repo-bare', 'axiomhq/axiom-js', 'axiomhq/axiom-js'],
    ['repo-gitlab', { url: 'https://gitlab.com/owner/repo.git' }, null],
  ])('reads the GitHub repository of %s', async (pkg, repository, expected) => {
    serve({ [registry(pkg)]: { 'repository': repository, 'dist-tags': { latest: '2.1.0' } } })

    expect(await npm(pkg)).toEqual({ repo: expected, latest: '2.1.0' })
  })
})

describe('ref', () => {
  it('uses the gitHead npm recorded for the version, without listing tags', async () => {
    serve({ [registry('ref-githead')]: { 'versions': { '1.0.0': { gitHead: 'abc123' } }, 'dist-tags': { latest: '1.0.0' } } })

    expect(await ref('ref-githead', '1.0.0')).toBe('abc123')
    expect(lsRemote).not.toHaveBeenCalled()
  })

  it('falls back to the scoped tag a monorepo publishes when npm recorded no gitHead', async () => {
    serve({ [registry('@scope/ref-tag')]: { 'repository': 'github:owner/mono', 'versions': { '3.2.1': {} }, 'dist-tags': { latest: '3.2.1' } } })
    lsRemote.mockReturnValue('aaa\trefs/tags/v3.2.0\nbbb\trefs/tags/@scope/ref-tag@3.2.1\n')

    expect(await ref('@scope/ref-tag', '3.2.1')).toBe('@scope/ref-tag@3.2.1')
    expect(lsRemote).toHaveBeenCalledWith('https://github.com/owner/mono.git')
  })

  it('throws when neither a gitHead nor a matching tag exists', async () => {
    serve({ [registry('ref-none')]: { 'repository': 'github:owner/none', 'versions': { '1.0.0': {} }, 'dist-tags': { latest: '1.0.0' } } })
    lsRemote.mockReturnValue('aaa\trefs/tags/v0.9.0\n')

    await expect(ref('ref-none', '1.0.0')).rejects.toThrow('ref-none@1.0.0: no gitHead and no matching tag in owner/none')
  })
})

describe('HTTP failures', () => {
  it('reads a missing published file as null and throws on a server error', async () => {
    serve({ 'https://cdn.jsdelivr.net/npm/pkg-fail@1.0.0/broken.js': 503 })

    expect(await published('pkg-fail', '1.0.0', 'gone.js')).toBeNull()
    await expect(published('pkg-fail', '1.0.0', 'broken.js')).rejects.toThrow('HTTP 503')
  })

  it('reads an unreachable doc page as null, and a reachable one as its visible text', async () => {
    serve({ 'https://docs.example.com/ok': '<p>Use the requester&rsquo;s IP</p><script>x()</script>', 'https://docs.example.com/down': 500 })

    expect(await doc('https://docs.example.com/ok')).toBe('Use the requester’s IP')
    expect(await doc('https://docs.example.com/down')).toBeNull()
  })
})

describe('rename', () => {
  it('returns the new path of the renamed file only, or null when the comparison is missing', async () => {
    serve({
      'https://api.github.com/repos/owner/repo/compare/v1...v2': { files: [
        { status: 'copied', previous_filename: 'src/a.ts', filename: 'src/a-copy.ts' },
        { status: 'renamed', previous_filename: 'src/old.ts', filename: 'src/new.ts' },
      ] },
    })

    expect(await rename('owner/repo', 'v1', 'v2', 'src/old.ts')).toBe('src/new.ts')
    expect(await rename('owner/repo', 'v1', 'v2', 'src/a.ts')).toBeNull()
    expect(await rename('owner/repo', 'v0', 'v2', 'src/old.ts')).toBeNull()
  })
})

describe('locked', () => {
  it('returns the version the workspace lockfile resolves, and null for a package it does not install', () => {
    expect(locked('vitest')).toMatch(/^\d+\.\d+\.\d+/)
    expect(locked('a-package-no-importer-installs')).toBeNull()
  })
})
