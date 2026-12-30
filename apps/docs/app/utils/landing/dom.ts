// The page inlines this as a head script, so `document` and `navigator` arrive as arguments: the
// server bundle replaces those globals wherever the function is compiled.
export function landingFlags(doc: Document, nav: Navigator) {
  const html = doc.documentElement
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  html.classList.toggle('mo', !reduced && !nav.webdriver)
  html.classList.toggle('still', reduced)
}

export function clearLandingFlags() {
  const html = document.documentElement
  html.classList.remove('mo', 'still')
}

// spaces a terminal or a code line aligns with, which the template compiler would otherwise collapse
export const spaces = (n: number) => ' '.repeat(n)

// A box with a fractional width puts every edge after it between device pixels; widened to the next whole pixel, it and
// what follows stay on the grid.
export function wholeWidth(els: Iterable<HTMLElement>) {
  const elements = [...els]
  for (const el of elements) el.style.width = ''
  const widths = elements.map(el => Math.ceil(el.getBoundingClientRect().width))
  elements.forEach((el, i) => {
    if (widths[i]) el.style.width = `${widths[i]}px`
  })
}

export function afterFonts(fn: () => void) {
  let live = true
  document.fonts.ready.then(() => {
    if (live) fn()
  })
  return () => {
    live = false
  }
}

// Prefer the first visible landmark over the top of a demo that may shrink above the viewport.
export function readingAnchorIndex(tops: number[], mast: number, height: number) {
  const visible = tops.findIndex(y => y >= mast - 1 && y <= height * 0.6)
  return visible >= 0 ? visible : Math.max(0, tops.findLastIndex(y => y < mast))
}

// Measure before restoring the scroll position. ResizeObserver runs after that first layout.
export function observeFigure(element: HTMLElement, measure: () => void) {
  const observer = new ResizeObserver(measure)
  observer.observe(element)
  watch(useState<boolean>('landing-technical'), measure, { flush: 'post' })
  return () => observer.disconnect()
}

/**
 * Adds `in` to `root` once `target` is in view, under motion only: each section's figure plays its entrance once.
 *
 * @param frames Waits two frames in the start state first, so the transitions have somewhere to come from.
 */
export function revealInView(root: HTMLElement, target: Element, threshold: number, frames = true): () => void {
  if (!document.documentElement.classList.contains('mo')) return () => {}
  const io = new IntersectionObserver(
    entries => {
      if (!entries.some(e => e.isIntersecting)) return
      io.disconnect()
      if (frames) requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('in')))
      else root.classList.add('in')
    },
    { threshold },
  )
  io.observe(target)
  return () => io.disconnect()
}
