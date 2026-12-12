import type { TocLink } from '~/composables/useDocsPage'

export const TOC_NOTCH = 10

export interface TocRow extends TocLink {
  x: number
  from?: number
}

export interface TocBox {
  top: number
  bottom: number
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

export function tocRail(rows: TocRow[], boxes: TocBox[]) {
  if (!rows.length || boxes.length !== rows.length) return undefined
  const height = boxes.at(-1)!.bottom
  if (!height) return undefined
  let d = `M${rows[0]!.x + 0.5} 0`
  rows.forEach((row, i) => {
    if (row.from === undefined) return
    const { top } = boxes[i]!
    d += ` V${top - 6} L${row.x + 0.5} ${top + 6}`
  })
  return { d: `${d} V${height}`, height }
}
