// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, provide, ref } from 'vue'
import { usePageEngagement } from '../app/composables/usePageEngagement'
import * as tracking from '../app/utils/track'
import { mount, unmount } from './mount'

function page(surface: 'landing' | 'docs', html: string) {
  const docsVersions = [{ id: 'v3', url: 'https://v3.evlog.dev', home: '/start/introduction' }]
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { docsVersions } }))
  const child = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null)
      const follow = usePageEngagement(surface, () => root.value)
      return () => h(surface === 'docs' ? 'article' : 'div', {
        ref: root,
        innerHTML: html,
        onClickCapture(event: MouseEvent) {
          event.preventDefault()
          follow(event)
        },
      })
    },
  })
  return mount(defineComponent({
    setup() {
      provide('docs-pages', ref(new Map([['/start', {}]])))
      return () => h(child)
    },
  }))
}

it('counts a section once after a continuous visible second and cancels timers on navigation', async () => {
  vi.useFakeTimers()
  const track = vi.spyOn(tracking, 'trackEvent')
  const ready = ref(false)
  vi.spyOn(tracking, 'trackingReady').mockImplementation(() => ready.value)
  const observe = vi.fn()
  const disconnect = vi.fn()
  let notify: (entries: { target: Element, isIntersecting: boolean }[]) => void
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof notify) {
      notify = callback
    }

    observe = observe
    disconnect = disconnect
  })
  const root = page('docs', '<h2 id="setup"></h2><nav data-section="docs-next-steps"></nav>')
  await nextTick()
  expect(observe).not.toHaveBeenCalled()
  ready.value = true
  await nextTick()
  const target = root.querySelector('h2')!
  const footer = root.querySelector('nav')!
  expect(observe.mock.calls).toEqual([[target], [footer]])
  notify!([{ target, isIntersecting: true }])
  vi.advanceTimersByTime(999)
  notify!([{ target, isIntersecting: false }])
  vi.advanceTimersByTime(1000)
  expect(track).not.toHaveBeenCalled()
  notify!([{ target, isIntersecting: true }])
  vi.advanceTimersByTime(1000)
  notify!([{ target, isIntersecting: false }, { target, isIntersecting: true }])
  vi.advanceTimersByTime(1000)
  notify!([{ target: footer, isIntersecting: true }])
  unmount()
  vi.advanceTimersByTime(1000)
  expect(disconnect).toHaveBeenCalledOnce()
  expect(track.mock.calls).toEqual([['section_viewed', { section: 'setup', surface: 'docs' }]])
})

it('attributes nested link clicks only to known destinations and omits query strings and text', () => {
  const track = vi.spyOn(tracking, 'trackEvent')
  const landing = page('landing', `
    <header data-section="landing-header">
      <a href="https://v3.evlog.dev/start/introduction"><span>Beta</span></a>
      <a href="https://github.com/evloghq/evlog/releases"><span>Latest</span></a>
      <a href="https://other.example/start"><span>Other</span></a>
      <a href="/private"><span>Unknown</span></a>
    </header>
    <section data-section="landing-hero" class="actions">
      <a href="/start?query=private#personal"><span>Private</span></a>
    </section>`)
  landing.querySelectorAll('span').forEach(span => span.click())
  unmount()
  const docs = page('docs', `
    <h2 id="install"></h2><a href="/start#more">Learn more</a><h2 id="more"></h2>
    <nav data-section="docs-next-steps"><a data-direction="next" href="/start">Next</a></nav>`)
  docs.querySelectorAll('a').forEach(link => link.click())
  expect(track.mock.calls).toEqual([
    ['landing_docs_clicked', { section: 'landing-header', destination: '/start/introduction', version: 'v3' }],
    ['landing_releases_clicked', { section: 'landing-header' }],
    ['landing_docs_clicked', { section: 'landing-hero', destination: '/start', cta: true }],
    ['docs_link_clicked', { source: 'article', destination: '/start', section: 'install' }],
    ['docs_link_clicked', { source: 'next', destination: '/start', section: 'docs-next-steps' }],
  ])
})
