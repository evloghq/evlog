import type { ContentFile } from 'comark-content'
import { onScopeDispose, ref, shallowReactive, type InjectionKey, type Ref } from 'vue'
import { createPageIntent, pageComponents, pageParts } from '../utils/pageCache'
import { takeFacts } from '../utils/pageHeader'
import type { DocsActiveContent } from './useDocsContent'
import type { NuxtError } from '#app'

// Nuxt mounts the next page before disposing of the previous page's examples.
export const DOCS_PAGE: InjectionKey<{ scenario: ComputedRef<string | undefined>, complete: Ref<boolean> }> = Symbol('docs-page')
type Prefetch = (href: string) => Promise<ContentFile | null | void> | undefined
export const DOCS_PREFETCH: InjectionKey<Prefetch> = Symbol('docs-prefetch')
export const DOCS_OPENINGS: InjectionKey<ReturnType<typeof useDocsOpenings>> = Symbol('docs-openings')

interface Opening {
  key: symbol
  page: ContentFile
  parts: ReturnType<typeof pageParts<ContentFile>>
  target: HTMLElement
  complete: Ref<boolean>
}

// Only mount prose and examples that can initialize off-document. In particular,
// figures must wait for intersection before starting their timers.
const detached = new Set([
  'P',
  'A',
  'Strong',
  'Em',
  'Code',
  'H2',
  'H3',
  'H4',
  'Callout',
  'Term',
  'CodeGroup',
  'FrameworkTabs',
  'Emits',
  'WideEventCollapse',
  'DrainTimeline',
])

export function useDocsOpenings(prefetch?: Prefetch) {
  const entries = shallowReactive(new Set<Opening>())
  let pending: Opening | undefined

  const intent = prefetch && createPageIntent(prefetch, (page) => {
    const { nodes } = takeFacts(page.nodes)
    const parts = pageParts({ ...page, nodes }, true)
    if (!parts.rest || !pageComponents(parts.opening.nodes).every(name => detached.has(name))) return
    const target = document.createElement('div')
    target.className = 'contents'
    pending = { key: Symbol(), page, parts, target, complete: ref(false) }
    entries.add(pending)
  })

  function discard() {
    if (pending) entries.delete(pending)
    pending = undefined
  }

  function hover(href?: string) {
    discard()
    if (href) intent?.hover(href)
    else intent?.cancel()
  }

  function claim(page: ContentFile | null | undefined) {
    intent?.cancel()
    if (!pending || pending.page !== page) {
      discard()
      return
    }
    const match = pending
    pending = undefined
    onScopeDispose(() => entries.delete(match))
    return match
  }

  onScopeDispose(() => hover())
  return { entries, hover, claim, cancel: intent?.cancel }
}

export interface TocLink {
  id: string
  text: string
  depth: number
}

const cached = import.meta.client && !import.meta.dev ? createPageCache<ContentFile>() : undefined

export function readDocsPage(content: DocsActiveContent, path: string) {
  const load = () => content.client.get(path)
  return cached ? cached(`${content.routeBase}:${path}`, load) : load()
}

export function useDocsPage(path?: string) {
  const content = useDocsContent().value
  path ??= content.path
  if (cached && !useNuxtApp().isHydrating) {
    return readDocsPage(content, path).then(page => ({ data: shallowRef(page), error: shallowRef<NuxtError>() }))
  }
  const key = `${content.routeBase}:${path}`
  const page = useAsyncData(key, () => readDocsPage(content, path))
  const initial = page.data.value
  if (cached && initial) cached(key, () => Promise.resolve(initial))
  return page
}
