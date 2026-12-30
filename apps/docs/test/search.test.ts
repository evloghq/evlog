// @vitest-environment happy-dom
import { setImmediate } from 'node:timers/promises'
import { defineShortcuts } from '@nuxt/ui/composables/defineShortcuts'
import { expect, it, vi } from 'vitest'
import { defineAsyncComponent, defineComponent, h, nextTick, ref, Suspense } from 'vue'
import App from '../app/app.vue'
import AppSearch from '../app/components/AppSearch.vue'
import ErrorPage from '../app/error.vue'
import { useSearchIntent, useSearchShortcut } from '../app/composables/useSearchIntent'
import { useFocusReading, useReadingHistory, useShortcutsModal } from '../app/composables/useDocsUX'
import { useDocsReading, useDocsSections } from '../app/composables/useDocsReading'
import { nowPosts, withoutNow } from '../app/utils/now'
import { closestPages, pageIndex } from '../app/utils/navigation'
import { prefixNavigation } from '../app/utils/routing'
import { firstPage } from '../app/utils/versions'
import { mount } from './mount'

function shortcut() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
}

it.each(['landing', 'now', 'docs', 'error'])('hands the first shortcut to the lazy palette on the %s page', async (page) => {
  const open = ref(false)
  const currentRoute = ref({ name: { landing: 'index', now: 'now-post' }[page] ?? 'docs' })
  const navigation = [{ title: 'Learn', path: '/learn', children: [{ title: 'Wide Events', path: '/learn/wide-events' }] }]
  const track = vi.fn()
  const imports = {
    trackEvent: track,
    defineShortcuts, useSearchShortcut, useSearchIntent, useFocusReading, useReadingHistory, useShortcutsModal,
    useDocsReading, useDocsSections, closestPages, pageIndex, prefixNavigation, firstPage,
    nowPosts, withoutNow,
    useRouter: () => ({ currentRoute }),
    useRoute: () => ({ path: '/missing' }),
    useContentSearch: () => ({ open }),
    useDocsContent: () => ref({ routeBase: '' }),
    useDocsVersions: () => ({ current: ref({ label: 'v2' }) }),
    useAsyncData: () => ({ data: ref(navigation) }),
    useState: (_key: string, init: () => unknown) => ref(init()),
    useAppConfig: () => ({ ui: { icons: { file: 'file' } } }),
    useSearch: () => ({ search: vi.fn(), status: ref('idle') }),
    extendLocale: vi.fn(),
    useHead: vi.fn(),
    useSeoMeta: vi.fn(),
  }
  for (const [name, value] of Object.entries(imports)) vi.stubGlobal(name, value)

  const loading = Promise.withResolvers<typeof AppSearch>()
  const paletteShortcut = vi.fn(() => {
    open.value = !open.value
  })
  const palette = defineComponent({
    inheritAttrs: false,
    props: ['groups'],
    setup(props) {
      defineShortcuts({ meta_k: paletteShortcut })
      return () => open.value && h('div', { role: 'dialog' }, props.groups.map((group: { label: string }) => group.label).join(' '))
    },
  })
  const shell = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) })
  const error = Object.assign(new Error('Not found'), {
    status: 404, fatal: true, unhandled: false,
    toJSON: () => ({ statusCode: 404, message: 'Not found' }),
  })
  const root = mount(() => h(Suspense, null, {
    default: () => page === 'error' ? h(ErrorPage, { error }) : h(App),
  }), {}, {
    UApp: shell,
    DocsShell: shell,
    ClientOnly: shell,
    NuxtLoadingIndicator: () => null,
    NuxtPage: () => null,
    LazyAppSearch: defineAsyncComponent({ loader: () => loading.promise, suspensible: false }),
    LazyUContentSearch: palette,
  })
  await setImmediate()
  shortcut()
  expect(open.value).toBe(true)
  expect(root.querySelector('[role=dialog]')).toBeNull()
  loading.resolve(AppSearch)
  await setImmediate()
  const groups = () => root.querySelector('[role=dialog]')?.textContent
  const surface = page === 'error' ? 'docs' : page
  const expected = surface === 'docs' ? 'Actions Learn' : 'Learn'
  expect(groups()).toBe(expected)
  shortcut()
  await nextTick()
  expect(groups()).toBeUndefined()
  expect(track.mock.calls).toEqual([
    ['docs_search_opened', { surface }],
    ['docs_search_closed', { surface, scope: 'browse', outcome: 'dismissed' }],
  ])
  shortcut()
  await nextTick()
  expect(paletteShortcut).toHaveBeenCalledTimes(2)
  expect(groups()).toBe(expected)
  if (page === 'landing') {
    currentRoute.value = { name: 'docs' }
    await nextTick()
    expect(groups()).toBe('Actions Learn')
  }
})

it('reports one search outcome per visit without sending terms, snippets or stale hits', async () => {
  const open = ref(false)
  const status = ref('ready')
  const search = vi.fn()
  const track = vi.fn()
  const imports = {
    trackEvent: track,
    useContentSearch: () => ({ open }),
    useSearch: () => ({ search, status }),
    useSearchIntent: () => ref(true),
    useDocsSections: () => ref([{ id: 'install', text: 'Install', depth: 2 }]),
    useDocsReading, useFocusReading, useShortcutsModal, useReadingHistory,
    useState: (_key: string, init: () => unknown) => ref(init()),
    useAppConfig: () => ({ ui: { icons: { file: 'file' } } }),
  }
  for (const [name, value] of Object.entries(imports)) vi.stubGlobal(name, value)
  let submit: (term: string) => Promise<unknown>
  const palette = defineComponent({
    inheritAttrs: false,
    props: ['content', 'search'],
    emits: ['update:searchTerm'],
    setup(props, { emit }) {
      submit = term => {
        emit('update:searchTerm', term)
        return props.search?.(term)
      }
      return () => h('div', props.content, [
        h('a', {
          role: 'option', href: '/start?private=1#hidden',
          onClick(event: Event) {
            event.preventDefault()
            open.value = false
            emit('update:searchTerm', '')
          },
        }, 'private snippet')
      ])
    },
  })
  const navigation = [{ title: 'Start', path: '/start' }]
  const root = mount(AppSearch, { navigation, surface: 'docs' }, { LazyUContentSearch: palette })
  expect(track).not.toHaveBeenCalled()
  open.value = true
  const pending = Promise.withResolvers<unknown[]>()
  search.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([{ id: '/removed' }])
  const first = submit!('stale')
  await submit!('private@example.com')
  pending.resolve([{ id: '/start' }])
  await first
  expect(track).toHaveBeenCalledOnce()
  open.value = false

  open.value = true
  search.mockResolvedValueOnce([{ id: '/start#install', content: 'private snippet' }])
  await submit!('private')
  root.querySelector('a')!.click()

  open.value = true
  status.value = 'loading'
  search.mockResolvedValue([])
  await submit!('not indexed')
  open.value = false
  open.value = true
  status.value = 'error'
  open.value = false
  open.value = true
  await submit!('#private')
  open.value = false

  expect(track.mock.calls.filter(([name]) => name !== 'docs_search_opened')).toEqual([
    ['docs_search_closed', { surface: 'docs', scope: 'docs', outcome: 'no_results', result_count: 0 }],
    ['docs_search_closed', { surface: 'docs', scope: 'docs', outcome: 'page', result_count: 1, destination: '/start' }],
    ['docs_search_closed', { surface: 'docs', scope: 'docs', outcome: 'pending' }],
    ['docs_search_closed', { surface: 'docs', scope: 'docs', outcome: 'error' }],
    ['docs_search_closed', { surface: 'docs', scope: 'page', outcome: 'no_results', result_count: 0 }],
  ])
})
