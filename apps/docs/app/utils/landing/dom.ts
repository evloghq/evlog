// Before first paint, on <html>: `mo` lets the sections animate (not under reduced motion or automation), `still` drops
// every transition, and --k scales the hero's model in a viewport shorter than 900 px so the poster paints where the
// model will be. The page inlines its source as a head script, so `document` and `navigator` arrive as arguments: the
// server bundle replaces those globals wherever the function is compiled.
export function landingFlags(doc: Document, nav: Navigator) {
  const html = doc.documentElement
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  html.classList.toggle('mo', !reduced && !nav.webdriver)
  html.classList.toggle('still', reduced)
  if (innerWidth > 860) html.style.setProperty('--k', String(Math.min(1, Math.max(720, innerHeight) / 900)))
}

export function clearLandingFlags() {
  const html = document.documentElement
  html.classList.remove('mo', 'still')
  html.style.removeProperty('--k')
}

// spaces a terminal or a code line aligns with, which the template compiler would otherwise collapse
export const spaces = (n: number) => ' '.repeat(n)

// A box with a fractional width puts every edge after it between device pixels; widened to the next whole pixel, it and
// what follows stay on the grid.
export function wholeWidth(els: Iterable<HTMLElement>) {
  for (const el of els) {
    el.style.width = ''
    const w = el.getBoundingClientRect().width
    if (w) el.style.width = `${Math.ceil(w)}px`
  }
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
