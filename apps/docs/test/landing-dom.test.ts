// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, watch } from 'vue'
import { afterFonts, clearLandingFlags, landingFlags, observeFigure, revealInView, wholeWidth } from '../app/utils/landing/dom'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  document.documentElement.className = ''
})

it.each([
  { reduced: false, webdriver: false, flags: ['dark', 'mo'] },
  { reduced: false, webdriver: true, flags: ['dark'] },
  { reduced: true, webdriver: false, flags: ['dark', 'still'] },
])('sets and clears motion flags for reduced=$reduced, webdriver=$webdriver', ({ reduced, webdriver, flags }) => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)' }))
  vi.spyOn(navigator, 'webdriver', 'get').mockReturnValue(webdriver)
  const html = document.documentElement
  html.classList.add('dark', 'mo', 'still')
  landingFlags(document, navigator)
  expect([...html.classList]).toEqual(flags)
  clearLandingFlags()
  expect([...html.classList]).toEqual(['dark'])
})

it('measures the entire row at natural width before rounding up visible boxes', () => {
  const row = [12.1, 29, 0].map(width => {
    const el = document.createElement('span')
    el.style.width = '70px'
    vi.spyOn(el, 'getBoundingClientRect').mockImplementation(() => {
      expect(row.map(item => item.style.width)).toEqual(['', '', ''])
      return new DOMRect(0, 0, width, 10)
    })
    return el
  })
  wholeWidth(row.values())
  expect(row.map(el => el.style.width)).toEqual(['13px', '29px', ''])
})

it('only remeasures figures still mounted when fonts finish loading', async () => {
  const fonts = Promise.withResolvers<void>()
  vi.stubGlobal('document', { fonts: { ready: fonts.promise } })
  const removed = vi.fn()
  const live = vi.fn()
  const cancel = afterFonts(removed)
  afterFonts(live)
  cancel()
  expect(live).not.toHaveBeenCalled()
  fonts.resolve()
  await fonts.promise
  expect(removed).not.toHaveBeenCalled()
  expect(live).toHaveBeenCalledOnce()
})

it('remeasures after a mode change and disconnects when the figure leaves', async () => {
  const mode = ref(true)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useState', (key: string) => key === 'landing-technical' ? mode : undefined)
  const observe = vi.spyOn(ResizeObserver.prototype, 'observe')
  const disconnect = vi.spyOn(ResizeObserver.prototype, 'disconnect')
  const figure = document.createElement('div')
  const measure = vi.fn()
  const scope = effectScope()
  const stop = scope.run(() => observeFigure(figure, measure))!
  expect(observe).toHaveBeenCalledWith(figure)
  mode.value = false
  expect(measure).not.toHaveBeenCalled()
  await nextTick()
  expect(measure).toHaveBeenCalledOnce()
  stop()
  scope.stop()
  expect(disconnect).toHaveBeenCalledOnce()
  mode.value = true
  await nextTick()
  expect(measure).toHaveBeenCalledOnce()
})

it('does not observe entrances when motion is off', () => {
  const observe = vi.spyOn(IntersectionObserver.prototype, 'observe')
  const root = document.createElement('section')
  const stop = revealInView(root, root, 0.5)
  stop()
  expect(observe).not.toHaveBeenCalled()
  expect(root.classList.contains('in')).toBe(false)
})

it.each([true, false])('reveals the figure on first intersection (wait two frames: %s)', (frames) => {
  vi.useFakeTimers()
  document.documentElement.classList.add('mo')
  const root = document.createElement('section')
  const target = root.appendChild(document.createElement('div'))
  const observe = vi.fn()
  const disconnect = vi.fn()
  let notify: (entries: { isIntersecting: boolean }[]) => void
  vi.stubGlobal('IntersectionObserver', class {
    observe = observe
    disconnect = disconnect
    constructor(callback: typeof notify, options: IntersectionObserverInit) {
      notify = callback
      expect(options.threshold).toBe(0.35)
    }
  })
  revealInView(root, target, 0.35, frames)
  expect(observe).toHaveBeenCalledWith(target)
  notify!([{ isIntersecting: false }])
  expect(disconnect).not.toHaveBeenCalled()
  expect(root.classList.contains('in')).toBe(false)
  notify!([{ isIntersecting: true }])
  expect(disconnect).toHaveBeenCalledOnce()
  if (frames) {
    vi.advanceTimersToNextFrame()
    expect(root.classList.contains('in')).toBe(false)
    vi.advanceTimersToNextFrame()
  }
  expect(root.classList.contains('in')).toBe(true)
})
