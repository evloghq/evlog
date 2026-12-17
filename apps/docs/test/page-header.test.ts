import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createRequestClock, documentPhases, drawTime, formatTook, opticalHang, pathSegments, takeFacts, timingRows } from '../app/utils/pageHeader'

const contentDir = resolve(import.meta.dirname, '../content')

describe('the page header', () => {
  it('takes the product facts out of the body and leaves the rest in order', () => {
    const nodes = [['p', {}, 'Before'], ['product-facts', { entry: 'evlog/axiom', status: 'stable' }], ['h2', { id: 'a' }, 'After']]
    expect(takeFacts(nodes)).toEqual({
      facts: { entry: 'evlog/axiom', status: 'stable' },
      nodes: [['p', {}, 'Before'], ['h2', { id: 'a' }, 'After']],
    })
  })

  it('leaves a page without facts as it is', () => {
    const nodes = [['p', {}, 'product-facts']]
    expect(takeFacts(nodes)).toEqual({ nodes })
  })

  it('finds the facts of every page that declares them', () => {
    // The header only reads top-level nodes, so facts nested in another block would not be drawn.
    const nested = readdirSync(contentDir, { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.md'))
      .filter(file => /^[ \t]+:+product-facts|^:{3,}product-facts/m.test(readFileSync(resolve(contentDir, file), 'utf8')))
    expect(nested).toEqual([])
  })

  it('links the segments of a path that are pages, and never the page itself', () => {
    const pages = new Set(['/drains', '/drains/axiom', '/start/quick-start'])
    expect(pathSegments('/drains/axiom', pages)).toEqual([{ name: 'drains', to: '/drains' }, { name: 'axiom', to: undefined }])
    expect(pathSegments('/start/quick-start', pages)).toEqual([{ name: 'start', to: undefined }, { name: 'quick-start', to: undefined }])
  })

  it('prints a duration the way evlog does', () => {
    expect(formatTook(0)).toBe('0ms')
    expect(formatTook(0.2)).toBe('<1ms')
    expect(formatTook(41.6)).toBe('42ms')
    expect(formatTook(999.4)).toBe('999ms')
    expect(formatTook(1234)).toBe('1.23s')
  })

  it('bounds the output replay time between 160 and 600ms', () => {
    expect(drawTime(12)).toBe(160)
    expect(drawTime(283.4)).toBe(283)
    expect(drawTime(4000)).toBe(600)
  })

  it('uses unrounded times to assign shares even when the duration rounds up to the whole request', () => {
    const phases = documentPhases({ requestStart: 0.25, responseStart: 99.75, responseEnd: 100 })
    const rows = timingRows(phases, 100)
    expect(phases[1]).toEqual({ label: 'Wait for first byte', start: 0.25, end: 99.75 })
    expect(rows.map(row => row.share)).toEqual(['<1%', '>99%', '<1%'])
    expect(rows[1]).toEqual({ label: 'Wait for first byte', ticks: 62, share: '>99%', duration: '100ms' })
  })

  it('keeps both sub-pixel phases visible on the ruler without inflating the measured times', () => {
    const phases = documentPhases({ requestStart: 0.001, responseStart: 0.498, responseEnd: 0.5 })
    const rows = timingRows(phases, 0.5)
    expect(rows.map(row => row.ticks)).toEqual([1, 62, 1])
    expect(rows.map(row => row.duration)).toEqual(['<1ms', '<1ms', '<1ms'])
    expect(rows.map(row => row.share)).toEqual(['<1%', '>99%', '<1%'])
  })

  it('uses the same scale whichever phase took longer and gives a zero phase no ticks', () => {
    const clock = createRequestClock()
    for (const elapsed of [0, 1, 3, 4]) {
      clock.start('/events', 0)
      clock.resolve('/events', elapsed)
      const { phases, ms } = clock.finish('/events', 4)!
      expect(timingRows(phases, ms).map(row => row.ticks)).toEqual([elapsed * 16, 64 - elapsed * 16])
    }
  })

  it('does not invent a share of a zero-length navigation', () => {
    const rows = timingRows([{ label: 'Change page', start: 0, end: 0 }], 0)
    expect(rows).toEqual([{ label: 'Change page', share: undefined, duration: '0ms', ticks: 0 }])
  })

  it('splits the browser timing at the request and the first byte, without rounding away short spans', () => {
    expect(documentPhases({ requestStart: 2.5, responseStart: 51, responseEnd: 51.25 })).toEqual([
      { label: 'Before request', start: 0, end: 2.5 },
      { label: 'Wait for first byte', start: 2.5, end: 51 },
      { label: 'Receive HTML', start: 51, end: 51.25 },
    ])
    expect(documentPhases({ requestStart: 20, responseStart: 0, responseEnd: 32 })).toEqual([{ label: 'Load document', start: 0, end: 32 },])
  })

  it('splits a client navigation at the matching route, relative to the start of that navigation', () => {
    const clock = createRequestClock()
    clock.start('/events', 500)
    clock.resolve('/events', 510)
    clock.start('/errors', 520)
    clock.resolve('/errors', 552)
    clock.resolve('/events', 600)
    expect(clock.finish('/errors', 630)).toEqual({
      path: '/errors', ms: 110,
      phases: [
        { label: 'Resolve route', start: 0, end: 32 },
        { label: 'Render page', start: 32, end: 110 },
      ],
    })
  })

  it('times a navigation from its start to the page it asked for', () => {
    const clock = createRequestClock()
    clock.start('/events', 100)
    expect(clock.navigating).toBe(true)
    expect(clock.finish('/events', 400)).toEqual({ path: '/events', ms: 300, phases: [{ label: 'Change page', start: 0, end: 300 }] })
    expect(clock.navigating).toBe(false)
    expect(clock.finish('/events', 900)).toBeUndefined()
  })

  it('still times a navigation when the page being left finishes rendering after it started', () => {
    const clock = createRequestClock()
    clock.start('/events', 100)
    expect(clock.finish('/start/quick-start', 150)).toBeUndefined()
    expect(clock.finish('/events', 400)).toEqual({ path: '/events', ms: 300, phases: [{ label: 'Change page', start: 0, end: 300 }] })
  })

  it('times the page a redirected navigation lands on', () => {
    const clock = createRequestClock()
    clock.start('/integrations', 100)
    clock.resolve('/integrations', 105)
    clock.start('/integrations/overview', 120)
    expect(clock.finish('/integrations/overview', 320)).toEqual({
      path: '/integrations/overview', ms: 200, phases: [{ label: 'Change page', start: 0, end: 200 }],
    })
  })

  it('pulls a title that starts on a stem further left than one that starts on a diagonal', () => {
    expect(opticalHang('Events')).toBeGreaterThan(opticalHang('Sampling'))
    expect(opticalHang('Sampling')).toBeGreaterThan(opticalHang('Axiom'))
    expect(opticalHang('Axiom')).toBe(0)
    expect(opticalHang('evlog map')).toBe(0)
  })

  it('swaps the main documentation article immediately without an entrance animation on page change', () => {
    const slugPage = readFileSync(resolve(import.meta.dirname, '../app/pages/[...slug].vue'), 'utf8')
    const articleOpenTag = slugPage.match(/<article\b[^>]*>/)?.[0] ?? ''
    expect(articleOpenTag).not.toContain('docs-article-arrive')
    expect(slugPage).not.toContain('docs-article-arrive')
    expect(slugPage).not.toMatch(/<style\b/)
  })
})
