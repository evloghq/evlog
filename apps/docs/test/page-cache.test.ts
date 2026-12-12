import { MarkdownDocument } from '@comark/vue'
import type { Node, NodeTransform } from 'comark'
import type { ContentFile } from 'comark-content'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, effectScope, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createBuildContentInstance } from '../utils/factory'
import { useDocsOpenings } from '../app/composables/useDocsPage'
import { createPageCache, createPageIntent, pageComponents, pageParts } from '../app/utils/pageCache'

describe('docs page cache', () => {
  it('starts a hover immediately and skips crossed rows and cancelled destinations', () => {
    vi.useFakeTimers()
    try {
      const load = vi.fn()
      const intent = createPageIntent(load)
      intent.hover('/events')
      expect(load.mock.calls).toEqual([['/events']])
      intent.hover('/errors')
      vi.advanceTimersByTime(50)
      intent.hover('/drains')
      vi.advanceTimersByTime(50)
      expect(load).toHaveBeenCalledTimes(1)
      vi.runAllTimers()
      expect(load.mock.calls).toEqual([['/events'], ['/drains']])

      intent.hover('/start/installation')
      intent.hover('/start/quick-start')
      intent.cancel()
      vi.runAllTimers()
      expect(load.mock.calls.slice(2)).toEqual([['/start/installation']])
    } finally {
      vi.useRealTimers()
    }
  })

  it('discards stale hovers but keeps a claimed example until its page unmounts', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('document', { createElement: () => ({}) })
    const shell = effectScope()
    const article = effectScope()
    try {
      const page: ContentFile = {
        path: '/events', data: {}, nodes: [['p', {}, 'Example'], ['wide-event-collapse', {}], 'More'],
        meta: { kind: 'document', type: 'text/markdown', key: 'events.md', source: 'docs', stem: 'events', extension: '.md', partial: false },
      }
      const slow = Promise.withResolvers<ContentFile>()
      const read = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValue(page)
      const openings = shell.run(() => useDocsOpenings(read))!
      openings.hover('/slow')
      await vi.advanceTimersByTimeAsync(100)
      openings.hover(page.path)
      slow.resolve({ ...page, path: '/slow' })
      await vi.runAllTimersAsync()
      expect([...openings.entries].map(entry => entry.page.path)).toEqual(['/events'])
      expect(openings.claim({ ...page })).toBeUndefined()
      expect(openings.entries.size).toBe(0)

      openings.hover(page.path)
      await vi.runAllTimersAsync()
      const claimed = article.run(() => openings.claim(page))
      expect(claimed?.parts.opening.nodes).toEqual(page.nodes.slice(0, 2))
      openings.hover('/other')
      await vi.runAllTimersAsync()
      expect(openings.entries.size).toBe(2)
      openings.hover()
      expect([...openings.entries]).toEqual([claimed])
      article.stop()
      expect(openings.entries.size).toBe(0)
    } finally {
      article.stop()
      shell.stop()
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })

  it('keeps the whole document for scroll restoration and preserves block order on a fresh visit', () => {
    const page = { nodes: Array.from({ length: 10 }, (_, i) => String(i)), data: { title: 'Events' } }
    expect(pageParts(page, false)).toEqual({ opening: page })
    const { opening, rest } = pageParts(page, true)
    expect(opening.nodes.length).toBeGreaterThan(0)
    expect(rest?.data).toEqual(page.data)
    expect([...opening.nodes, ...rest!.nodes]).toEqual(page.nodes)
    expect(pageParts({ nodes: ['Short'] }, true)).toEqual({ opening: { nodes: ['Short'] } })
  })

  it('keeps a code example with its output and defers the following demo', () => {
    const { opening, rest } = pageParts({ nodes: [
      'Intro',
      ['emits', {}, ['pre', {}, 'log.emit()']],
      ['head-sampling-plinko', {}],
    ] }, true)
    expect(opening.nodes).toEqual(['Intro', ['emits', {}, ['pre', {}, 'log.emit()']]])
    expect(rest?.nodes).toEqual([['head-sampling-plinko', {}]])
  })

  it('stops at the first demo even when a code example follows it', () => {
    const { opening, rest } = pageParts({ nodes: [
      'Intro',
      ['wide-event-collapse', {}],
      ['h2', {}, 'Example'],
      ['emits', {}],
    ] }, true)
    expect(opening.nodes).toEqual(['Intro', ['wide-event-collapse', {}]])
    expect(rest?.nodes).toEqual([['h2', {}, 'Example'], ['emits', {}]])
  })

  it('keeps the last heading of the opening with its first block without changing the cached page', () => {
    const page = { nodes: ['a', 'b', 'c', 'd', 'e', ['h2', {}, 'Example'], 'First', 'Second'] satisfies Node[] }
    const { opening, rest } = pageParts(page, true)
    expect(opening.nodes.slice(-2)).toEqual([['h2', {}, 'Example'], 'First'])
    expect(rest?.nodes).toEqual(['Second'])
    expect(page.nodes).toEqual([...opening.nodes, ...rest!.nodes])
  })

  it('renders highlighted tokens only for the selected framework inside an example', async () => {
    const tabs: Node = [
      'framework-tabs',
      {},
      ['pre', { filename: 'Nuxt' }, ['code', {}, ['span', {}, 'defineEventHandler']]],
      ['pre', { filename: 'Hono' }, ['code', {}, ['span', {}, 'app.post']]],
    ]
    const page = { nodes: [['emits', {}, tabs]] satisfies Node[] }
    const { opening } = pageParts(page, true)
    const visited: string[] = []
    const transformNode: NodeTransform = ({ tag, node }) => {
      if (tag === 'span') visited.push(String(node[2]))
    }
    const components = {
      FrameworkTabs: defineComponent((_, { slots }) => () => slots.default!().find(tab => tab.props?.filename === 'Hono')),
      ProsePre: defineComponent((_, { slots }) => () => h('pre', slots.default!())),
    }
    const html = await renderToString(h(MarkdownDocument, { value: opening, components, transformNode }))
    expect(html).toContain('<code><span>app.post</span></code>')
    expect(visited).toEqual(['app.post'])

    visited.length = 0
    await renderToString(h(MarkdownDocument, { value: page, components, transformNode }))
    expect(visited).toEqual(['defineEventHandler', 'app.post'])
  })

  it('finds nested guide components once without walking highlighted tokens', () => {
    expect(pageComponents([
      ['emits', {}, ['framework-tabs', {}, ['pre', {}, ['code', {}, ['span', {}, 'log.emit()']]]]],
      ['emits', {}, 'Output'],
    ])).toEqual(['Emits', 'FrameworkTabs'])
  })

  it('lists nested example components before the client requests a guide body', async () => {
    const guide = `---
navigation:
  icon: example
---
Intro

::emits
:::framework-tabs
\`\`\`ts
log.emit()
\`\`\`
:::
::

::drain-timeline
::`
    const files = new Map([
      ['guide.md', guide],
      ['hidden.md', '---\nnavigation: false\n---\n::drain-timeline\n::'],
    ])
    const source = {
      keys: () => [...files.keys()],
      getItem: (key: string) => files.get(key)!,
      getItemRaw: (key: string) => files.get(key),
    }
    const content = createBuildContentInstance({ source }, { name: 'plain' }).withRef('snapshot')
    await content.init({ partial: false })
    expect(await content.navigation()).toMatchObject([{ path: '/guide', icon: 'example', components: ['Emits', 'FrameworkTabs'] }])
  })

  it('shares a pending preview with navigation and reuses it on Back until it expires', async () => {
    vi.useFakeTimers()
    try {
      const read = createPageCache<string>()
      const fetch = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('updated')
      const preview = read('/events', fetch)
      const click = read('/events', fetch)
      expect(await Promise.all([preview, click])).toEqual(['first', 'first'])
      expect(await read('/events', fetch)).toBe('first')
      expect(fetch).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(300_000)
      expect(await read('/events', fetch)).toBe('updated')
    } finally {
      vi.useRealTimers()
    }
  })

  it('retries failed and missing previews without evicting another version', async () => {
    const read = createPageCache<string>()
    const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(null).mockResolvedValueOnce('current')
    await read('/v2/events', () => Promise.resolve('older'))
    await expect(read('/events', fetch)).rejects.toThrow('offline')
    expect(await read('/events', fetch)).toBeNull()
    expect(await read('/events', fetch)).toBe('current')
    expect(await read('/v2/events', fetch)).toBe('older')
  })
})
