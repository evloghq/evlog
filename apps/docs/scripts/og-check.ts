import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { siteUrl } from '../versions.ts'

const [, , origin] = process.argv
if (!origin) throw new Error('Pass the origin of the running docs build')

async function get(path: string) {
  const response = await fetch(new URL(path, origin), { headers: { 'User-Agent': 'Twitterbot/1.0' }, redirect: 'error' })
  assert(response.ok, `${path}: HTTP ${response.status}`)
  return response
}

const pages: { path: string }[] = await (await get('/api/content/list')).json()
const paths = pages.map(page => page.path).filter(path => !path.endsWith('.navigation'))
assert(paths.includes('/') && paths.length > 1, 'Expected the landing page and docs')
const dir = mkdtempSync(join(tmpdir(), 'evlog-og-'))
const images = new Map<string, string>()
const cards: string[] = []

for (const path of paths) {
  const html = await (await get(path)).text()
  const tags = [...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)]
  const meta = (key: string) => {
    const values = tags.filter(tag => tag[1] === key).map(tag => tag[2])
    assert(values.length === 1 && values[0], `${path}: expected one nonempty ${key}`)
    return values[0]
  }
  const image = path === '/' ? '/og.png' : `/og${path}.png`
  assert.equal(meta('og:url'), siteUrl + path)
  assert(html.includes(`rel="canonical" href="${siteUrl + path}"`), `${path}: wrong canonical URL`)
  meta('og:title')
  meta('og:description')
  assert.equal(meta('og:image'), siteUrl + image)
  assert.equal(meta('twitter:image'), siteUrl + image)
  assert.equal(meta('twitter:card'), 'summary_large_image')
  assert.equal(meta('twitter:image:alt'), meta('og:image:alt'))
  assert.equal(meta('og:image:type'), 'image/png')
  assert.equal(meta('og:image:width'), '1200')
  assert.equal(meta('og:image:height'), '630')

  // Fetch the candidate build, even though its metadata points to the canonical domain.
  const response = await get(image)
  assert.equal(response.headers.get('content-type'), 'image/png', image)
  const png = Buffer.from(await response.arrayBuffer())
  const { format, width, height } = await sharp(png).metadata()
  assert.deepEqual([format, width, height], ['png', 1200, 630], image)
  const hash = createHash('sha256').update(png).digest('hex')
  assert(!images.has(hash), `${path}: duplicate of ${images.get(hash)}`)
  images.set(hash, path)

  const file = `${images.size}.png`
  writeFileSync(join(dir, file), png)
  cards.push(`<a href="${file}">${encodeURI(path)}<img src="${file}" loading="lazy" width="1200" height="630" alt="${meta('og:image:alt')}"></a>`)
}

writeFileSync(join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>evlog social previews</title><style>
body{background:#111;color:#ccc;font:14px system-ui;margin:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:24px;max-width:1488px;margin-inline:auto;padding-inline:16px}
a{color:inherit;text-decoration:none;overflow-wrap:anywhere}img{display:block;width:100%;height:auto;margin-top:8px;border-radius:10px}
</style>${cards.join('\n')}`)
console.log(`${images.size} pages with distinct 1200 × 630 PNGs. Review: ${join(dir, 'index.html')}`)
