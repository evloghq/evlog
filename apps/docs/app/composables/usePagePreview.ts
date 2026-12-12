import { onScopeDispose, shallowRef, type InjectionKey } from 'vue'
import { extractPreview, localPagePath, type PagePreview } from '../utils/preview'

export const DOCS_PREVIEW: InjectionKey<ReturnType<typeof usePagePreview>['events']> = Symbol('docs-preview')

export function usePagePreview(base: string, read: (path: string) => Promise<unknown>) {
  const preview = shallowRef<PagePreview & { href: string, anchor: HTMLAnchorElement }>()
  const open = shallowRef(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  function close() {
    clearTimeout(timer)
    timer = undefined
    open.value = false
  }

  function enter(event: FocusEvent | PointerEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return
    const anchor = event.currentTarget as HTMLAnchorElement
    if (open.value && preview.value?.anchor === anchor) return clearTimeout(timer)
    close()
    const href = anchor.getAttribute('href')
    if (!href) return
    const path = localPagePath(href, base)
    if (!path) return
    const intent = setTimeout(async () => {
      const page = await read(path).catch(() => undefined)
      if (timer !== intent) return
      const data = extractPreview(page)
      if (!data) return
      preview.value = { ...data, href, anchor }
      open.value = true
    }, 160)
    timer = intent
  }

  // Give the pointer time to cross the gap between the anchor and the floating card.
  function leave() {
    if (!open.value) return close()
    clearTimeout(timer)
    timer = setTimeout(close, 120)
  }

  onScopeDispose(close)
  return {
    preview, open, close, leave,
    keep: () => clearTimeout(timer),
    events: { pointerenter: enter, pointerleave: leave, focus: enter, blur: leave, click: close },
  }
}
