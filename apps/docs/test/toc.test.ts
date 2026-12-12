import { describe, expect, it } from 'vitest'
import { matchingSections, TOC_NOTCH, TOC_NOTCH_HEIGHT, tocRail, tocRows } from '../app/utils/toc'

describe('search within a page', () => {
  const headings = [
    { id: 'head-sampling', text: 'Head sampling', depth: 2 },
    { id: 'tail-sampling', text: 'Tail sampling', depth: 2 },
    { id: 'tail-sampling-1', text: 'Tail sampling', depth: 3 },
  ]

  it('keeps section numbers and distinct anchors when filtering by title or pasted fragment', () => {
    expect(matchingSections(headings, '#')).toHaveLength(3)
    expect(matchingSections(headings, '# SAMp  tail').map(link => link.position)).toEqual([2, 3])
    expect(matchingSections(headings, '#tail-sampling-1')).toEqual([{ ...headings[2], position: 3 }])
    expect(matchingSections(headings, '#other')).toEqual([])
  })
})

describe('tocRows', () => {
  it('places top-level headings on the outer rail and nested headings one notch in', () => {
    const rows = tocRows([
      { id: 'intro', text: 'Intro', depth: 2 },
      { id: 'sub-a', text: 'Sub A', depth: 3 },
      { id: 'sub-b', text: 'Sub B', depth: 3 },
      { id: 'deep', text: 'Deep', depth: 4 },
      { id: 'outro', text: 'Outro', depth: 2 },
    ])

    expect(rows.map(r => ({ x: r.x, from: r.from }))).toEqual([
      { x: 0, from: undefined },
      { x: TOC_NOTCH, from: 0 },
      { x: TOC_NOTCH, from: undefined },
      { x: TOC_NOTCH, from: undefined },
      { x: 0, from: TOC_NOTCH },
    ])
  })

  it('returns an empty list for empty links', () => {
    expect(tocRows([])).toEqual([])
  })
})

describe('tocRail', () => {
  it('traces a continuous notched path with exact Euclidean segment lengths', () => {
    const rows = tocRows([
      { id: 'h2-a', text: 'A', depth: 2 },
      { id: 'h3-a', text: 'A1', depth: 3 },
      { id: 'h3-b', text: 'A2', depth: 3 },
      { id: 'h2-b', text: 'B', depth: 2 },
    ])
    const boxes = [
      { top: 0, bottom: 28.85 },
      { top: 28.85, bottom: 57.7 },
      { top: 57.7, bottom: 105.4 },
      { top: 105.4, bottom: 134.25 },
    ]

    const rail = tocRail(rows, boxes)!
    const notchLen = Math.hypot(TOC_NOTCH, TOC_NOTCH_HEIGHT)

    expect(rail.d).toBe(
      'M0.5 0 L0.5 28.85 L12.5 36.85 L12.5 57.7 L12.5 105.4 L0.5 113.4 L0.5 134.25',
    )
    expect(rail.height).toBeCloseTo(134.25, 6)
    expect(rail.spans[0]!.start).toBeCloseTo(0, 6)
    expect(rail.spans[0]!.length).toBeCloseTo(28.85, 6)

    // Row 1 starts right after the diagonal notch from x=0 to x=12.
    expect(rail.spans[1]!.start).toBeCloseTo(28.85 + notchLen, 6)
    expect(rail.spans[1]!.length).toBeCloseTo(28.85 - TOC_NOTCH_HEIGHT, 6)

    // Row 2 continues vertically on x=12 with no notch.
    expect(rail.spans[2]!.start).toBeCloseTo(rail.spans[1]!.start + rail.spans[1]!.length, 6)
    expect(rail.spans[2]!.length).toBeCloseTo(105.4 - 57.7, 6)

    // Row 3 returns across the diagonal notch from x=12 to x=0.
    expect(rail.spans[3]!.start).toBeCloseTo(rail.spans[2]!.start + rail.spans[2]!.length + notchLen, 6)
    expect(rail.spans[3]!.length).toBeCloseTo(28.85 - TOC_NOTCH_HEIGHT, 6)
    expect(rail.length).toBeCloseTo(rail.spans[3]!.start + rail.spans[3]!.length, 6)
  })

  it('returns undefined when boxes are missing or do not match rows', () => {
    const rows = tocRows([{ id: 'a', text: 'A', depth: 2 }])
    expect(tocRail([], [])).toBeUndefined()
    expect(tocRail(rows, [])).toBeUndefined()
  })
})
