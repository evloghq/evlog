import type { TocLink } from '~/composables/useDocsPage'

export const TOC_NOTCH = 12
export const TOC_NOTCH_HEIGHT = 8

export interface TocRow extends TocLink {
  x: number
  from?: number
}

export interface TocBox {
  top: number
  bottom: number
}

export interface TocSpan {
  start: number
  length: number
}

export interface TocRail {
  d: string
  length: number
  height: number
  spans: TocSpan[]
}

export function matchingSections(links: TocLink[], query: string) {
  const words = query.slice(1).trim().toLowerCase().split(/\s+/)
  return links.flatMap((link, index) => {
    const text = `${link.text} ${link.id}`.toLowerCase()
    return words.every(word => text.includes(word)) ? [{ ...link, position: index + 1 }] : []
  })
}

/** Positions each TOC entry on the outer rail or one notch in for nested headings. */
export function tocRows(links: TocLink[]): TocRow[] {
  if (!links.length) return []
  const top = Math.min(...links.map(link => link.depth))
  return links.map((link, i) => {
    const x = Math.min(link.depth - top, 1) * TOC_NOTCH
    const before = i ? Math.min(links[i - 1]!.depth - top, 1) * TOC_NOTCH : x
    return { ...link, x, from: before === x ? undefined : before }
  })
}

/** Traces one continuous SVG path along the notched TOC rail and returns each row's dash span. */
export function tocRail(rows: TocRow[], boxes: TocBox[]): TocRail | undefined {
  if (!rows.length || boxes.length !== rows.length) return undefined
  let d = ''
  let length = 0
  let cx = 0
  let cy = 0

  const spans = rows.map((row, i) => {
    const { top: y0, bottom: y1 } = boxes[i]!
    const x = row.x + 0.5
    if (!i) {
      cx = x
      cy = y0
      d = `M${cx} ${cy}`
    }
    if (row.from !== undefined) {
      const ny = Math.min(y0 + TOC_NOTCH_HEIGHT, y1)
      length += Math.hypot(x - cx, ny - cy)
      cx = x
      cy = ny
      d += ` L${cx} ${cy}`
    }
    const start = length
    const seg = Math.max(0, y1 - cy)
    length += seg
    cy = y1
    d += ` L${cx} ${cy}`
    return { start, length: seg }
  })

  return { d, length, height: boxes.at(-1)!.bottom, spans }
}
