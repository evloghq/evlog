import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { icons as lucide } from '@iconify-json/lucide'
import { icons as brands } from '@iconify-json/simple-icons'
import { describe, expect, it } from 'vitest'
import { create } from 'fontkitten'
import sharp from 'sharp'
import { createNowRenderer } from '../server/og/now'
import { panelDisplay, panelView } from '../server/og/panel'
import { createOgRenderer, fitText, fitTitle } from '../server/og/render'

const asset = (file: string) => readFileSync(resolve(import.meta.dirname, '../public/landing', file))
const artDir = resolve(import.meta.dirname, '../server/og')
const art = (file: string) => readFileSync(resolve(artDir, file))
const light = asset('fonts/geist-300.woff')
const wordmark = readFileSync(resolve(import.meta.dirname, '../app/assets/brand/evlog-dark.svg'))
const render = createOgRenderer({ light, regular: asset('fonts/geist-400.woff'), wordmark })

describe('social images', () => {
  const scenes = readdirSync(artDir).filter(file => file.endsWith('.webp'))
  it.each(scenes)('fades %s to transparency on all sides without dimming the center', async (file) => {
    const { data, info: { width, height } } = await sharp(art(file)).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })
    expect([width, height]).toEqual([500, 630])
    const edge = data.filter((_, i) => i < width || i >= width * (height - 1) || i % width === 0 || i % width === width - 1)
    expect(Math.max(...edge)).toBe(0)
    expect(data[315 * width + 270]).toBe(255)
    expect(data.filter(alpha => alpha > 10 && alpha < 245).length).toBeGreaterThan(1000)
  })

  it('changes only the screen when the navigation icon changes', async () => {
    const collections = { 'lucide': () => lucide, 'simple-icons': () => brands }
    const view = panelView('/cli/rules')
    const page = { kind: 'docs' as const, artwork: art(`${view.scene}.webp`), title: 'Rules', description: '' }
    const display = await panelDisplay(view, 'i-lucide-radar', collections)
    const logo = await panelDisplay(view, 'i-simple-icons-nuxtdotjs', collections)
    expect(logo).toBe(await panelDisplay(view, 'i-simple-icons-nuxt', collections))
    const radar = await render({ ...page, display })
    const nuxt = await render({ ...page, display: logo })
    const pixels = (image: Buffer, left: number, width: number) => sharp(image).extract({ left, top: 0, width, height: 630 }).raw().toBuffer()
    expect((await pixels(radar, 0, 890)).equals(await pixels(nuxt, 0, 890))).toBe(true)
    expect((await pixels(radar, 890, 220)).equals(await pixels(nuxt, 890, 220))).toBe(false)
    const book = await panelDisplay(view, 'i-lucide-book-open', collections)
    expect(await panelDisplay(view, undefined, collections)).toBe(book)
    expect(await panelDisplay(view, 'i-lucide-missing-icon', collections)).toBe(book)
  })

  it.each([
    ['/cli/rules', 'scan', 1075, 307],
    ['/learn/redaction', 'display', 1078, 309],
    ['/integrate/frameworks/nuxt', 'scan', 1075, 307],
  ] as const)('projects an off-center mark onto the right of the screen for %s regardless of viewBox origin', async (path, scene, left, top) => {
    const view = panelView(path)
    expect(view.scene).toBe(scene)
    const icons = {
      origin: { body: '<circle cx="21" cy="8" r="1" fill="currentColor"/>' },
      offset: { left: 5, top: -3, body: '<circle cx="26" cy="5" r="1" fill="currentColor"/>' },
    }
    const custom = () => ({ prefix: 'custom', width: 24, height: 16, icons })
    const page = { kind: 'docs' as const, artwork: art(`${scene}.webp`), title: 'Adapter', description: '' }
    const origin = await render({ ...page, display: await panelDisplay(view, 'i-custom-origin', { custom }) })
    const offset = await render({ ...page, display: await panelDisplay(view, 'i-custom-offset', { custom }) })
    expect(offset.equals(origin)).toBe(true)
    const mark = await sharp(origin).extract({ left, top, width: 1, height: 1 }).removeAlpha().raw().toBuffer()
    expect([...mark]).toEqual([189, 214, 254])
  })

  it('keeps a long API name clear of the angled panel', async () => {
    const view = panelView('/use-cases/better-auth/middleware')
    const display = await panelDisplay(view, 'i-lucide-key', { lucide: () => lucide })
    const page = { kind: 'docs' as const, artwork: art(`${view.scene}.webp`), display, description: '' }
    const panel = async (title: string) => sharp(await render({ ...page, title }))
      .extract({ left: 760, top: 0, width: 440, height: 630 }).raw().toBuffer()
    expect((await panel('createAuthMiddleware')).equals(await panel('Auth'))).toBe(true)
  })

  it('keeps a long heading complete to the left of the illustration', () => {
    const title = 'evlog and OpenTelemetry: connect logs to traces'
    const font = create(light)
    if (font.isCollection) throw new Error('Expected a single Geist font')
    const { lines, size } = fitTitle(font, title)
    expect(lines).toEqual(['evlog and OpenTelemetry:', 'connect logs to traces'])
    expect(size).toBeGreaterThanOrEqual(66)
    expect(size).toBeLessThanOrEqual(82)
    for (const line of lines) {
      const units = font.glyphsForString(line).reduce((sum, glyph) => sum + glyph.advanceWidth, 0)
      expect((units / font.unitsPerEm - (line.length - 1) * 0.04) * size).toBeLessThanOrEqual(756)
    }
  })

  it('renders distinct 1200 × 630 PNGs for pages with the same title', async () => {
    const page = { artwork: art('record.webp'), title: 'Recipes', description: 'Replay events from a local file.' }
    const docs = await render({ kind: 'docs', ...page })
    const other = await render({ kind: 'docs', ...page, description: 'Ask a model why checkout failed.' })
    const landing = await render({ ...page, kind: 'landing', artwork: art('rack.webp') })
    for (const image of [docs, other, landing]) {
      expect(image.toString('ascii', 1, 4)).toBe('PNG')
      expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630])
    }
    expect(docs.equals(other)).toBe(false)
  })

  it('keeps "evlog 3" together without a character the font lacks', () => {
    const font = create(light)
    if (font.isCollection) throw new Error('Expected a single Geist font')
    const { lines } = fitText(font, 'Do most of the evlog\u00a03 upgrade on evlog\u00a02', { tracking: -0.04, maxSize: 78, maxHeight: 156, column: 720 })
    expect(lines).toEqual(['Do most of the evlog 3', 'upgrade on evlog 2'])
  })

  it('draws the requested article card, with "evlog 3" on one line', async ({ onTestFinished }) => {
    const dir = mkdtempSync(resolve(tmpdir(), 'evlog-og-'))
    onTestFinished(() => rmSync(dir, { recursive: true }))
    const output = resolve(dir, 'post.png')
    const title = 'Do most of the evlog 3 upgrade'
    const affected = resolve(import.meta.dirname, '../public/now/affected.webp')
    execFileSync(process.execPath, [resolve(import.meta.dirname, '../scripts/og.ts'), output, affected, title])
    const renderNow = createNowRenderer({ light, wordmark })
    const card = await renderNow({ title: title.replace('evlog 3', 'evlog\u00a03'), figure: readFileSync(affected) })
    expect(readFileSync(output).equals(card)).toBe(true)
    expect(card.equals(await renderNow({ title, figure: readFileSync(resolve(import.meta.dirname, '../public/now/bill.webp')) }))).toBe(false)
    expect([card.readUInt32BE(16), card.readUInt32BE(20)]).toEqual([1200, 630])
  })

  it('illustrates events, connected traces and the sample post differently', async () => {
    const copy = { title: 'Logging', description: '' }
    const images = await Promise.all([
      render({ kind: 'landing', artwork: art('rack.webp'), ...copy }),
      render({ kind: 'docs', artwork: art('record.webp'), ...copy }),
      render({ kind: 'docs', artwork: art('traces.webp'), ...copy }),
      render({ kind: 'docs', artwork: art('checkout.webp'), ...copy }),
    ])
    const crops = await Promise.all(images.map(image => sharp(image)
      .extract({ left: 820, top: 100, width: 380, height: 430 }).raw().toBuffer()))
    expect(new Set(crops.map(pixels => pixels.toString('base64'))).size).toBe(4)
  })
})
