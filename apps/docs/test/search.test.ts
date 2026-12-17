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
import { closestPages, pageIndex } from '../app/utils/navigation'
import { prefixNavigation } from '../app/utils/routing'
import { firstPage } from '../app/utils/versions'
import { mount } from './mount'

function shortcut() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
}

it.each(['landing', 'docs', 'error'])('hands the first shortcut to the lazy palette on the %s page', async (page) => {
  const open = ref(false)
  const currentRoute = ref({ name: page === 'landing' ? 'index' : 'docs' })
  const navigation = [{ title: 'Learn', path: '/learn', children: [{ title: 'Wide Events', path: '/learn/wide-events' }] }]
  const imports = {
    defineShortcuts, useSearchShortcut, useSearchIntent, useFocusReading, useReadingHistory, useShortcutsModal,
    useDocsReading, useDocsSections, closestPages, pageIndex, prefixNavigation, firstPage,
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
  const expected = page === 'landing' ? 'Learn' : 'Actions Learn'
  expect(groups()).toBe(expected)
  shortcut()
  await nextTick()
  expect(groups()).toBeUndefined()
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
