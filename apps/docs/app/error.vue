<script setup lang="ts">
import type { NavigationItem } from 'comark-content'
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const notFound = computed(() => props.error.status === 404)

useHead({ htmlAttrs: { lang: 'en' } })
useSeoMeta({ title: () => (notFound.value ? 'Page not found' : 'Something went wrong') })

const route = useRoute()
const content = useDocsContent()
const { current } = useDocsVersions()
const { open: openSearch } = useContentSearch()

const { data: navigation } = await useAsyncData('navigation', () => content.value.client.navigation(), {
  watch: [() => content.value.routeBase],
})
const prefixed = computed<NavigationItem[]>(() => prefixNavigation(navigation.value ?? [], content.value.routeBase))
provide('navigation', prefixed)
const { data: sha } = useAsyncData(
  () => `content-head:${content.value.apiBase}`,
  () => $fetch<{ sha: string | null }>(`${content.value.apiBase}/head`).then(({ sha }) => sha),
  { server: false, watch: [() => content.value.apiBase] }
)
provide('sha', sha)

const pages = computed(() => {
  const flat = (items: NavigationItem[]): NavigationItem[] => items.flatMap(item => [item, ...flat(item.children ?? [])])
  // A section and its index page share a path; the section's title is the one the sidebar shows.
  return [...new Map(flat(prefixed.value).filter(item => item.page !== false).reverse().map(item => [item.path, item])).values()].reverse()
})

const requested = computed(() => {
  const base = content.value.routeBase
  return base && route.path.startsWith(base) ? route.path.slice(base.length) || '/' : route.path
})

const closest = computed(() => closestPages(requested.value, pages.value))
// When nothing is like the address, the first pages of the docs.
const suggestions = computed(() => closest.value.length ? closest.value : pages.value.filter(page => !page.children?.length).slice(0, 3))

const introduction = computed(() => firstPage(prefixed.value) ?? prefixLink('/', content.value.routeBase))
const version = computed(() => [current.value?.label, current.value?.badge].filter(Boolean).join(' '))
</script>

<template>
  <UApp :scroll-body="false">
    <DocsShell>
      <div class="mx-auto max-w-[44rem] px-6 pt-20 pb-24 lg:pt-28">
        <p class="font-mono text-[13px] text-dimmed">
          {{ error.status }}
        </p>
        <h1 class="mt-3 text-[28px]/[1.2] font-semibold tracking-[-0.02em] text-balance text-highlighted">
          {{ notFound ? 'No page at this address' : 'Something went wrong' }}
        </h1>
        <p class="mt-4 text-[15px]/7 text-pretty text-muted">
          {{ notFound ? 'evlog logs a failed request as one event that says why it failed and how to fix it. This is yours.' : 'The page failed to load. This is the error it threw.' }}
        </p>

        <figure class="not-prose mt-8 overflow-hidden rounded-(--d-r-lg) border border-(--d-line) bg-(--d-raised)">
          <pre class="overflow-x-auto px-4 py-3.5 font-mono text-[12.5px]/[1.75]" aria-label="The error as evlog logs it"><span class="text-(--d-out-error)">ERROR</span> <span class="text-(--d-out-key)">[evlog-docs]</span> GET <span class="text-highlighted">{{ route.path }}</span> <span class="text-(--d-out-error)">{{ error.status }}</span>
  <span class="text-dimmed">├─</span> <span class="text-(--d-out-key)">error:</span> <span class="font-medium text-(--d-out-error)">{{ notFound ? 'Page not found' : error.statusMessage || 'Server error' }}</span>
  <span class="text-dimmed">│</span>     <span class="text-(--d-out-warn)">Why:</span> {{ notFound ? `No ${version || 'docs'} page lives at ${requested}` : error.message }}
  <span class="text-dimmed">│</span>     <span class="text-(--d-out-key)">Fix:</span> {{ notFound ? 'Open one of the pages below, or search the docs' : 'Reload the page, or open another one' }}
  <span class="text-dimmed">└─</span> <span class="text-(--d-out-key)">version:</span> {{ version || 'docs' }}</pre>
        </figure>

        <template v-if="notFound && suggestions.length">
          <h2 class="mt-12 text-[13px] text-dimmed">
            {{ closest.length ? 'Pages like this address' : 'Start here' }}
          </h2>
          <ul class="mt-3 -mx-3">
            <li v-for="page in suggestions" :key="page.path">
              <NuxtLink
                :to="page.path"
                class="group flex items-baseline justify-between gap-6 rounded-(--d-r-md) px-3 py-2.5 transition-colors duration-150 hover:bg-(--d-raised-strong)"
              >
                <span class="text-[15px] text-highlighted">{{ page.title }}</span>
                <span class="truncate font-mono text-[12.5px] text-dimmed group-hover:text-muted">{{ page.path }}</span>
              </NuxtLink>
            </li>
          </ul>
        </template>

        <div class="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button
            type="button"
            class="inline-flex h-9 items-center gap-2.5 rounded-(--d-r-md) border border-(--d-line-strong) px-3.5 text-[14px] text-highlighted transition-[background-color,transform] duration-150 hover:bg-(--d-raised-strong) active:scale-[0.97]"
            @click="openSearch = true"
          >
            Search the docs
            <kbd class="font-sans text-[11px] text-dimmed">⌘K</kbd>
          </button>
          <NuxtLink :to="introduction" class="text-[14px] text-muted underline decoration-(--d-line-strong) underline-offset-4 hover:text-highlighted hover:decoration-current">
            Go to the introduction
          </NuxtLink>
        </div>
      </div>
    </DocsShell>

    <ClientOnly>
      <AppSearch :navigation="prefixed" />
    </ClientOnly>
  </UApp>
</template>
