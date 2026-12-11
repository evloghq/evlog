import { describe, expect, it } from 'vitest'
import { extractPreview, previewSectionHref } from '../app/utils/preview'

describe('extractPreview', () => {
  it('extracts title, description, and navigable section anchors', () => {
    const preview = extractPreview({
      data: {
        title: 'Sampling',
        description: 'Keep every error and sample the rest.',
      },
      meta: {
        toc: {
          links: [
            { id: 'head-sampling', text: 'Head sampling' },
            { id: 'tail-sampling', text: 'Tail sampling' },
            { id: '', text: 'Ignored empty id' },
            { id: 'no-text' },
          ],
        },
      },
    })

    expect(preview).toEqual({
      title: 'Sampling',
      description: 'Keep every error and sample the rest.',
      sections: [
        { id: 'head-sampling', text: 'Head sampling' },
        { id: 'tail-sampling', text: 'Tail sampling' },
      ],
    })
  })

  it('returns undefined when the page has no title', () => {
    expect(extractPreview(undefined)).toBeUndefined()
    expect(extractPreview({ data: {} })).toBeUndefined()
  })
})

describe('previewSectionHref', () => {
  it('appends the section id and replaces any existing fragment', () => {
    expect(previewSectionHref('/learn/sampling', 'tail-sampling')).toBe('/learn/sampling#tail-sampling')
    expect(previewSectionHref('/learn/sampling#old', 'tail-sampling')).toBe('/learn/sampling#tail-sampling')
    expect(previewSectionHref('/v2/learn/sampling', 'keep')).toBe('/v2/learn/sampling#keep')
  })
})
