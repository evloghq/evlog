<script setup lang="ts">
import type { NavigationItem } from 'comark-content'
import { en } from '@nuxt/ui/locale'
import { useEventListener, useNetwork } from '@vueuse/core'

const content = useDocsContent()
const router = useRouter()

const { data: navigation, error: navigationError } = await useAsyncData('navigation', () => content.value.client.navigation(), {
  watch: [() => content.value.routeBase],
})

const navTree = computed<NavigationItem[]>(() => prefixNavigation(navigation.value ?? [], content.value.routeBase))
const pages = computed(() => pageIndex(navTree.value))

provide('navigation', computed(() => withoutNow(navTree.value)))
provide('now', { posts: computed(() => nowPosts(navTree.value)), error: navigationError })
provide('docs-pages', pages)

if (import.meta.client && !import.meta.dev) {
  const { vueApp } = useNuxtApp()
  const { saveData, effectiveType, isOnline } = useNetwork()
  const canPrefetch = () => isOnline.value && !document.hidden && !saveData.value && !effectiveType.value?.includes('2g')
  const load = (names: string[]) => prefetchComponents(names.filter(name => vueApp.component(name)))

  async function prefetch(href: string) {
    const path = localPagePath(href, content.value.routeBase)
    if (!path || path === content.value.path) return
    const item = pages.value.get(prefixLink(path, content.value.routeBase))
    if (!item) return
    const body = readDocsPage(content.value, path)
    if (Array.isArray(item.components)) {
      const [page] = await Promise.all([body, load(item.components)])
      return page
    }
    // A guide updated since the build may have only frontmatter in the index.
    const page = await body
    if (page) await load(pageComponents(page.nodes))
    return page
  }
  const warm = (href: string) => prefetch(href).catch(error => console.warn('Could not prefetch', href, error))
  const speculate = (href: string) => canPrefetch() ? warm(href) : undefined
  provide(DOCS_PREFETCH, speculate)
  const intent = createPageIntent(speculate)
  useRuntimeHook('link:prefetch', intent.hover)
  router.beforeEach((to) => {
    intent.cancel()
    void warm(to.path)
  })
  // Taps have no hover interval. Start the request before the pointer comes up.
  useEventListener('pointerdown', (event) => {
    const href = (event.target as Element).closest('a')?.getAttribute('href')
    if (!href || event.button !== 0 || !canPrefetch()) return
    void warm(href)
  })
}

const locale = extendLocale(en, { messages: { commandPalette: { placeholder: 'Search the docs' } } })

// Nuxt's useRoute updates after the new page mounts. The page needs DocsShell's providers during setup.
const surface = computed(() => {
  const { name } = router.currentRoute.value
  return name === 'index' ? 'landing' : /^now(-|$)/.test(String(name)) ? 'now' : 'docs'
})
const stopShortcut = useSearchShortcut()

useHead({
  htmlAttrs: { lang: 'en' },
  // The browser's own bars, and the canvas before the stylesheet loads, take the page's background.
  meta: [
    { name: 'theme-color', content: '#09090b' },
    { name: 'color-scheme', content: 'dark' },
  ],
})

useSeoMeta({
  titleTemplate: '%s · evlog',
  ogSiteName: 'evlog',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <UApp :locale :scroll-body="false" :toaster="null">
    <NuxtLoadingIndicator :height="1" color="var(--ui-text-highlighted)" />

    <NuxtPage v-if="surface !== 'docs'" />

    <DocsShell v-else>
      <NuxtPage />
    </DocsShell>

    <ClientOnly>
      <LazyAppSearch :navigation="navTree" :surface @ready="stopShortcut" />
    </ClientOnly>
  </UApp>
</template>
