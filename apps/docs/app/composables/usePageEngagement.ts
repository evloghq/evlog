import type { NavigationItem } from 'comark-content'
import { useDocumentVisibility } from '@vueuse/core'
import { inject, watch, type ComputedRef } from 'vue'
import { trackEvent, trackingReady } from '~/utils/track'
import { configuredVersions, versionLink } from '~/utils/versions'

export function articleSection(element: Element | null) {
  const article = element?.closest('article')
  if (!article || !element) return
  return [...article.querySelectorAll('h2[id]')].findLast(heading =>
    heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)?.id
}

export function usePageEngagement(surface: 'landing' | 'docs', root: () => HTMLElement | null) {
  const pages = inject<ComputedRef<Map<string, NavigationItem>>>('docs-pages')!
  const versions = configuredVersions()
  const visibility = useDocumentVisibility()
  const seen = new Set<string>()

  watch([root, trackingReady, visibility], ([page, ready, state], _, cleanup) => {
    if (!page || !ready || state !== 'visible') return
    const timers = new Map<Element, ReturnType<typeof setTimeout>>()
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        const section = target.getAttribute('data-section') ?? target.id
        clearTimeout(timers.get(target))
        if (!isIntersecting || seen.has(section)) continue
        timers.set(target, setTimeout(() => {
          if (!target.isConnected || seen.has(section)) return
          seen.add(section)
          trackEvent('section_viewed', { section, surface })
        }, 1000))
      }
    }, { rootMargin: '-64px 0px -64px' })

    const selector = surface === 'docs' ? 'h2[id], [data-section]' : 'section[data-section]'
    page.querySelectorAll(selector).forEach(element => observer.observe(element))
    cleanup(() => {
      observer.disconnect()
      timers.forEach(timer => clearTimeout(timer))
    })
  }, { flush: 'post' })

  function followLink(event: MouseEvent) {
    const link = (event.target as Element).closest('a')
    if (!link) return
    const section = link.closest<HTMLElement>('[data-section]')?.dataset.section
    if (link.origin !== location.origin) {
      if (section !== 'landing-header') return
      const version = versions.find(item => versionLink(item) === link.href)
      if (version) trackEvent('landing_docs_clicked', { section, destination: link.pathname, version: version.id })
      return
    }
    if (surface === 'landing') {
      const target = link.hash && document.getElementById(link.hash.slice(1))
      if (link.pathname === '/' && target) {
        trackEvent('landing_section_clicked', { section, destination: target.id })
      } else if (link.pathname === '/now/changelog') {
        if (section === 'landing-header') trackEvent('landing_releases_clicked', { section })
      } else if (pages.value.has(link.pathname) && link.pathname !== '/') {
        trackEvent('landing_docs_clicked', { section, destination: link.pathname, cta: !!link.closest('.actions') })
      }
    } else if (pages.value.has(link.pathname) && link.pathname !== location.pathname) {
      trackEvent('docs_link_clicked', { source: link.dataset.direction ?? 'article', destination: link.pathname, section: section ?? articleSection(link) })
    }
  }

  return followLink
}
