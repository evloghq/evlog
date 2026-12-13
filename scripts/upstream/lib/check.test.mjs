import { describe, expect, it } from 'vitest'
import { checkMarker, pageText, unmarkedRows } from './check.mjs'

const rows = [
  { files: ['sentry.ts'], package: '@sentry/core', pin: { package: '@sentry/core', version: '1.0.0', sha: 'abc' } },
  { files: ['hyperdx.ts'], package: '@hyperdx/node-logger', pin: null },
]
const marker = { file: 'packages/evlog/src/adapters/sentry.ts', line: 1, kind: 'npm', package: '@sentry/core', path: 'src/limit.ts', symbol: 'limit', pointer: null, quote: null }

/** Upstream repository as `{ ref: { path: text } }`, at versions 1.0.0 (ref r1) and 2.0.0 (ref r2). */
function fakeIo(tree, { renamed = null, locked = null } = {}) {
  return {
    locked: () => locked,
    npm: async () => ({ repo: 'getsentry/sentry-javascript', latest: '2.0.0' }),
    ref: async (_, version) => ({ '1.0.0': 'r1', '2.0.0': 'r2' })[version],
    file: async (_, ref, path) => tree[ref]?.[path] ?? null,
    rename: async () => renamed,
    published: async (_, version, path) => tree[`npm@${version}`]?.[path] ?? null,
    doc: async () => null,
  }
}

describe('checkMarker', () => {
  it('compares the pinned release with the latest one, or with the default branch under --head', async () => {
    const tree = {
      r1: { 'src/limit.ts': 'export const limit = 100' },
      r2: { 'src/limit.ts': '// reworded\nexport const limit   = 100' },
      HEAD: { 'src/limit.ts': 'export const limit = 200' },
    }
    expect(await checkMarker(marker, rows, fakeIo(tree))).toEqual({ status: 'unchanged', from: '1.0.0', to: '2.0.0' })
    expect(await checkMarker(marker, rows, fakeIo(tree), { head: true })).toEqual({ status: 'changed', from: '1.0.0', to: 'HEAD' })
  })

  it('reports a file git renamed with its new path, and one that is gone as missing', async () => {
    const tree = { r1: { 'src/limit.ts': 'export const limit = 100' }, r2: {} }
    expect(await checkMarker(marker, rows, fakeIo(tree, { renamed: 'src/limits.ts' }))).toMatchObject({ status: 'moved', movedTo: 'src/limits.ts' })
    expect(await checkMarker(marker, rows, fakeIo(tree))).toMatchObject({ status: 'missing' })
  })

  it('tells a declaration removed upstream from one that never existed at the pin', async () => {
    const removed = { r1: { 'src/limit.ts': 'export const limit = 100' }, r2: { 'src/limit.ts': 'export const max = 100' } }
    const typo = { r1: { 'src/limit.ts': 'export const max = 100' }, r2: { 'src/limit.ts': 'export const max = 100' } }
    expect(await checkMarker(marker, rows, fakeIo(removed))).toMatchObject({ status: 'missing' })
    expect(await checkMarker(marker, rows, fakeIo(typo))).toMatchObject({ status: 'missing-at-pin' })
  })

  it('checks a quote against the latest version of what the marker follows', async () => {
    const tree = { r1: { 'src/limit.ts': 'export const limit = 100 // at most 100' }, r2: { 'src/limit.ts': 'export const limit = 100 // capped' } }
    const quoted = { ...marker, symbol: null, quote: 'at most 100' }
    expect(await checkMarker(quoted, rows, fakeIo(tree))).toMatchObject({ status: 'changed', quoteFound: false })
  })

  it('skips a package the adapter row does not name, and only checks that the target exists when the pin is unset', async () => {
    const tree = { r2: { 'src/limit.ts': 'export const limit = 100' } }
    const unset = { ...marker, file: 'packages/evlog/src/adapters/hyperdx.ts', package: '@hyperdx/node-logger' }
    expect(await checkMarker({ ...marker, package: 'posthog-node' }, rows, fakeIo(tree))).toEqual({ status: 'unpinned', to: '2.0.0' })
    expect(await checkMarker(unset, rows, fakeIo(tree))).toEqual({ status: 'pin-unset', to: '2.0.0' })
    expect(await checkMarker({ ...unset, symbol: 'typo' }, rows, fakeIo(tree))).toEqual({ status: 'missing', to: '2.0.0' })
  })

  it('reads an unpinned target at the default branch under --head, and still checks its quote', async () => {
    const tree = { r2: { 'src/limit.ts': 'export const old = 1' }, HEAD: { 'src/limit.ts': 'export const limit = 100 // capped' } }
    const unset = { ...marker, file: 'packages/evlog/src/adapters/hyperdx.ts', package: '@hyperdx/node-logger' }
    expect(await checkMarker(unset, rows, fakeIo(tree), { head: true })).toEqual({ status: 'pin-unset', to: 'HEAD' })
    expect(await checkMarker({ ...unset, quote: 'at most 100' }, rows, fakeIo(tree), { head: true })).toEqual({ status: 'pin-unset', to: 'HEAD', quoteFound: false })
  })

  it('finds a quote in the JSDoc above the declaration', async () => {
    const tree = { r2: { 'src/limit.ts': '/** at most 100 */\nexport const limit = 100' } }
    const unset = { ...marker, file: 'packages/evlog/src/adapters/hyperdx.ts', package: '@hyperdx/node-logger' }
    expect(await checkMarker({ ...unset, quote: 'at most 100' }, rows, fakeIo(tree))).toMatchObject({ quoteFound: true })
    expect(await checkMarker({ ...unset, quote: 'at most 200' }, rows, fakeIo(tree))).toMatchObject({ quoteFound: false })
  })

  it('pins a marker outside the drain adapters to the installed version, and an adapter to its row', async () => {
    const tree = { r1: { 'src/limit.ts': 'export const limit = 100' }, r2: { 'src/limit.ts': 'export const limit = 200' } }
    const integration = { ...marker, file: 'packages/evlog/src/better-auth/index.ts', package: 'better-auth' }
    expect(await checkMarker(integration, rows, fakeIo(tree, { locked: '1.0.0' }))).toEqual({ status: 'changed', from: '1.0.0', to: '2.0.0' })
    expect(await checkMarker(integration, rows, fakeIo(tree))).toEqual({ status: 'unpinned', to: '2.0.0' })
    // The installed version never overrides an adapter's pin: a drain adapter follows a client evlog does not install.
    expect(await checkMarker(marker, rows, fakeIo(tree, { locked: '2.0.0' }))).toMatchObject({ from: '1.0.0', to: '2.0.0' })
  })

  it('reads a package/ path from the published tarball at the pin and the latest release, even under --head', async () => {
    const tree = {
      'npm@1.0.0': { 'dist/token.d.ts': 'export type Detail = { type: "github_app_installation" }' },
      'npm@2.0.0': { 'dist/token.d.ts': 'export type Detail = { type: "github_app_installation", org?: string }' },
    }
    const integration = { ...marker, file: 'apps/evi/agent/lib/github/credentials.ts', package: '@vercel/connect', path: 'package/dist/token.d.ts', symbol: 'Detail' }
    expect(await checkMarker(integration, rows, fakeIo(tree, { locked: '1.0.0' }), { head: true })).toEqual({ status: 'changed', from: '1.0.0', to: '2.0.0' })
  })

  it('finds a doc quote in the page text across tags, entities, and line breaks', async () => {
    const page = pageText('<p>The <code>X-Sentry-Rate-Limits</code> header\n  may appear in any response, <em>regardless</em> of status&nbsp;code &amp; more, the requester&#x27;s &#39;IP&#39;</p><script>"may appear"</script>')
    const doc = { file: 'sentry.ts', line: 1, kind: 'doc', url: 'https://x', quote: 'header may appear in any response, regardless of status code & more, the requester\'s \'IP\'' }
    expect(await checkMarker(doc, rows, { doc: async () => page })).toEqual({ status: 'ok' })
    expect(await checkMarker({ ...doc, quote: 'should respect' }, rows, { doc: async () => page })).toEqual({ status: 'quote-missing' })
    expect(await checkMarker({ ...doc, quote: 'the requester’s IP' }, rows, { doc: async () => pageText('<p>the requester&rsquo;s IP</p>') })).toEqual({ status: 'ok' })
    expect(await checkMarker(doc, rows, { doc: async () => null })).toEqual({ status: 'unreachable' })
  })
})

describe('unmarkedRows', () => {
  it('lists scanned adapters whose client package no marker follows', () => {
    const dir = 'packages/evlog/src/adapters/'
    const markers = [{ ...marker, kind: 'doc', package: undefined, file: `${dir}hyperdx.ts` }]
    expect(unmarkedRows(rows, markers, [`${dir}sentry.ts`, `${dir}hyperdx.ts`]).map(r => r.files[0])).toEqual(['sentry.ts', 'hyperdx.ts'])
    expect(unmarkedRows(rows, [marker], [`${dir}sentry.ts`])).toEqual([])
    expect(unmarkedRows(rows, [], ['packages/evlog/src/shared/sentry.ts'])).toEqual([])
  })

  it('lists an adapter without a client package until any marker sits in its files', () => {
    const dir = 'packages/evlog/src/adapters/'
    const docOnly = [{ files: ['polylane.ts'], package: null, pin: null }]
    const docMarker = { ...marker, kind: 'doc', package: undefined, file: `${dir}polylane.ts` }
    expect(unmarkedRows(docOnly, [marker], [`${dir}polylane.ts`]).map(r => r.files[0])).toEqual(['polylane.ts'])
    expect(unmarkedRows(docOnly, [docMarker], [`${dir}polylane.ts`])).toEqual([])
  })
})
