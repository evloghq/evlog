import { describe, expect, it } from 'vitest'
import { matchingSections, TOC_NOTCH, tocRail, tocRows } from '../app/utils/toc'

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
  it('centers both turns on the row boundaries even when a nested link wraps', () => {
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
    expect(rail.d).toBe('M0.5 0 V22.85 L10.5 34.85 V99.4 L0.5 111.4 V134.25')
    expect(rail.height).toBe(134.25)
  })

  it('returns undefined when boxes are missing or do not match rows', () => {
    const rows = tocRows([{ id: 'a', text: 'A', depth: 2 }])
    expect(tocRail([], [])).toBeUndefined()
    expect(tocRail(rows, [])).toBeUndefined()
  })
})
