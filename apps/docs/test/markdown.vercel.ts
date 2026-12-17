// Run with `node --test test/markdown.vercel.ts` after `NITRO_PRESET=vercel pnpm build` in apps/docs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { versions } from '../versions.ts'

interface Condition { key: string, value: string }
interface Route {
  src: string
  continue?: boolean
  has?: Condition[]
  missing?: Condition[]
  dest?: string
  headers?: { Location?: string }
}

// Nitro alone cannot catch a redirect that Vercel issues before invoking the function.
const { routes }: { routes: Route[] } = JSON.parse(readFileSync(new URL('../.vercel/output/config.json', import.meta.url), 'utf8'))
function firstRoute(path: string, accept: string) {
  const matches = ({ key, value }: Condition) => key === 'accept' && new RegExp(`^(?:${value})$`).test(accept)
  return routes.find(route => route.src && !route.continue && new RegExp(route.src).test(path)
    && (!route.has || route.has.every(matches)) && !route.missing?.some(matches))
}

for (const path of ['/', '/start/introduction']) {
  test(`${path} leaves quality comparisons to Nitro without bypassing the plain Markdown redirect`, () => {
    assert.equal(firstRoute(path, 'text/html, text/markdown;q=0.1')?.dest, '/__server')
    assert.equal(firstRoute(path, 'text/markdown;q=0.8, text/html;q=0.5')?.dest, '/__server')
    assert.match(firstRoute(path, 'text/markdown')?.headers?.Location ?? '', /^\/raw\//)
    assert.match(firstRoute(path, 'text/html')?.dest ?? '', /__isr_route/)
  })
}

for (const version of versions.filter(version => version.url)) {
  test(`Markdown follows the same ${version.id} redirects as HTML`, () => {
    for (const path of [`/${version.id}`, `/${version.id}/start/quick-start`]) {
      const html = firstRoute(path, 'text/html')
      assert.ok(html?.headers?.Location?.startsWith(`${version.url}/`))
      assert.equal(firstRoute(path, 'text/markdown'), html)
      for (const alias of [`${path}.md`, `/raw${path}.md`]) {
        assert.ok(firstRoute(alias, '*/*')?.headers?.Location?.startsWith(`${version.url}/`), alias)
      }
    }
  })
}
