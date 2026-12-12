// The overlay's geometry: the projected outline of a part, and the tests that keep a label or a leader off the model,
// the type and each other.
import type { Vec2 } from './scene'

export type Rect = [x0: number, y0: number, x1: number, y1: number]

export interface Light { at: number, intensity: number, col: readonly number[], length: number, dir?: number }

export function hull(input: Vec2[]): Vec2[] {
  const pts = input.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: Vec2[] = []
  const up: Vec2[] = []
  for (const p of pts) {
    while (lo.length > 1 && cr(lo.at(-2)!, lo.at(-1)!, p) <= 0) lo.pop()
    lo.push(p)
  }
  for (const p of pts.slice().reverse()) {
    while (up.length > 1 && cr(up.at(-2)!, up.at(-1)!, p) <= 0) up.pop()
    up.push(p)
  }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}

// a rectangle against a convex polygon, by separating axes
export function hits(r: Rect, poly: Vec2[]): boolean {
  const R: Vec2[] = [
    [r[0], r[1]],
    [r[2], r[1]],
    [r[2], r[3]],
    [r[0], r[3]],
  ]
  const axes: Vec2[] = [
    [1, 0],
    [0, 1],
  ]
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    axes.push([b[1] - a[1], a[0] - b[0]])
  }
  for (const [ax, ay] of axes) {
    const pr = (ps: Vec2[]): Vec2 => {
      let lo = Infinity
      let hi = -Infinity
      for (const p of ps) {
        const d = p[0] * ax + p[1] * ay
        lo = Math.min(lo, d)
        hi = Math.max(hi, d)
      }
      return [lo, hi]
    }
    const [a0, a1] = pr(R)
    const [b0, b1] = pr(poly)
    if (a1 <= b0 || b1 <= a0) return false
  }
  return true
}

export const boxHit = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

export const SVG_NS = 'http://www.w3.org/2000/svg'
export function svgEl(parent: SVGElement, tag: string, attrs: Record<string, string | number>): SVGElement {
  const n = document.createElementNS(SVG_NS, tag)
  for (const k in attrs) n.setAttribute(k, String(attrs[k]))
  parent.append(n)
  return n
}

// a label or the event, placed on whole pixels
export function placeAt(el: HTMLElement, x: number, y: number) {
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  el.dataset.placed = ''
}

export const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`)

// evlog blue: the hex the page's --accent holds, and the linear colours the lamps and lines are lit with
export const ACCENT = { glow: [0.16, 0.33, 1.0] as [number, number, number] }
