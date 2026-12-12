import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { usePagePreview } from '../app/composables/usePagePreview'
import { extractPreview, localPagePath, previewSectionHref } from '../app/utils/preview'

describe('the article preview', () => {
  it('ignores a late page and stays open while moving from the next link to the card', async () => {
    vi.useFakeTimers()
    const scope = effectScope()
    try {
      const slow = Promise.withResolvers<unknown>()
      const read = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ data: { title: 'Errors' } })
      const card = scope.run(() => usePagePreview('', read))!
      const link = (href: string) => ({ currentTarget: { getAttribute: () => href } }) as FocusEvent

      card.events.focus(link('/passing'))
      card.events.blur()
      await vi.runAllTimersAsync()
      expect(read).not.toHaveBeenCalled()

      card.events.focus(link('/events'))
      await vi.advanceTimersByTimeAsync(160)
      card.events.blur()
      card.events.focus(link('/errors#catalogs'))
      await vi.advanceTimersByTimeAsync(160)
      expect(read).toHaveBeenLastCalledWith('/errors')
      slow.resolve({ data: { title: 'Events' } })
      card.events.pointerleave()
      await vi.advanceTimersByTimeAsync(80)
      card.keep()
      await vi.runAllTimersAsync()
      expect(card.open.value).toBe(true)
      expect(card.preview.value?.title).toBe('Errors')
      card.leave()
      await vi.runAllTimersAsync()
      expect(card.open.value).toBe(false)
    } finally {
      scope.stop()
      vi.useRealTimers()
    }
  })
})

describe('localPagePath', () => {
  it('shares a page across fragments and queries, never across versions or hosts', () => {
    expect(localPagePath('/events/?tab=1#example', '')).toBe('/events')
    expect(localPagePath('/v2/events#example', '/v2')).toBe('/events')
    expect(localPagePath('/v2/events', '')).toBeUndefined()
    expect(localPagePath('/v20/events', '/v2')).toBeUndefined()
    expect(localPagePath('//example.org/events', '')).toBeUndefined()
    expect(localPagePath('#example', '')).toBeUndefined()
  })
})

describe('extractPreview', () => {
  it('extracts title, description, excerpt, reading time, and navigable section anchors', () => {
    const preview = extractPreview({
      data: {
        title: 'Sampling',
        description: 'Keep every error and sample the rest.',
      },
      nodes: [
        ['p', {}, 'Head sampling draws against a fixed rate per level before building the event.'],
        ['pre', {}, 'const ignored = true'],
      ],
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
      excerpt: 'Head sampling draws against a fixed rate per level before building the event.',
      readingMinutes: 1,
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
