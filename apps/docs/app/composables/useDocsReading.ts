import type { TocLink } from './useDocsPage'

export function useDocsSections() {
  return useState<TocLink[]>('docs-sections', () => [])
}

/** Id of the heading being read, shared between the page and the sidebar marker. */
export function useDocsReading() {
  return useState<string | undefined>('docs-reading', () => undefined)
}

/** Id of the heading the reader has just jumped to, cleared once they have seen where they landed. */
export function useDocsArrived() {
  return useState<string | undefined>('docs-arrived', () => undefined)
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])

let arrival: ReturnType<typeof setTimeout> | undefined
let held = false
let quietTimer: ReturnType<typeof setTimeout> | undefined
let maxHoldTimer: ReturnType<typeof setTimeout> | undefined

function releaseHold() {
  held = false
  clearTimeout(quietTimer)
  clearTimeout(maxHoldTimer)
  quietTimer = undefined
  maxHoldTimer = undefined
}

function extendHold() {
  clearTimeout(quietTimer)
  quietTimer = setTimeout(releaseHold, 140)
}

export function jumpToSection(target: HTMLElement) {
  const { id } = target
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useDocsReading().value = id
  held = true
  extendHold()
  clearTimeout(maxHoldTimer)
  maxHoldTimer = setTimeout(releaseHold, 1200)
  target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  history.replaceState(history.state, '', `#${id}`)
  markArrived(id)
}

function markArrived(id: string) {
  const arrived = useDocsArrived()
  arrived.value = id
  clearTimeout(arrival)
  arrival = setTimeout(() => {
    arrived.value = undefined
  }, 1600)
}

/**
 * Tracks the last heading that has scrolled past the top of the viewport.
 * Above the first heading, nothing is being read and the marker returns to the page entry.
 */
export function useDocsScrollSpy(toc: ComputedRef<TocLink[]>) {
  const sections = useDocsSections()
  const ids = computed(() => toc.value.map(link => link.id))
  const reading = useDocsReading()
  let frame = 0

  function measure() {
    frame = 0
    const list = ids.value
    // A section counts as read once its heading passes the upper third of the viewport.
    const line = window.innerHeight / 3
    const tops = list.map(id => document.getElementById(id)?.getBoundingClientRect().top)
    let at = tops.findLastIndex(top => top !== undefined && top <= line)
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
    if (atEnd && list.length && window.scrollY > 0) at = list.length - 1
    reading.value = list[at]
  }

  function schedule() {
    if (held) return extendHold()
    if (!frame) frame = requestAnimationFrame(measure)
  }

  function onScrollEnd() {
    if (held) releaseHold()
  }

  function onUserInput() {
    if (held) releaseHold()
  }

  function onPointerDown(event: PointerEvent) {
    if (!held) return
    if ((event.target as Element | null)?.closest('nav[aria-label="On this page"]')) return
    releaseHold()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (held && SCROLL_KEYS.has(event.key)) releaseHold()
  }

  onMounted(() => {
    watchEffect(() => {
      sections.value = toc.value
    })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scrollend', onScrollEnd, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    window.addEventListener('wheel', onUserInput, { passive: true })
    window.addEventListener('touchstart', onUserInput, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('keydown', onKeyDown, { passive: true })
    schedule()
    const id = decodeURIComponent(location.hash.slice(1))
    if (id && ids.value.includes(id)) {
      reading.value = id
      markArrived(id)
    }
  })

  watch(ids, () => {
    releaseHold()
    nextTick(measure)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('scrollend', onScrollEnd)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('wheel', onUserInput)
    window.removeEventListener('touchstart', onUserInput)
    window.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('keydown', onKeyDown)
    if (frame) cancelAnimationFrame(frame)
    releaseHold()
    reading.value = undefined
    sections.value = []
  })
}
