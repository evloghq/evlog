<script setup lang="ts">
import { useEventListener, useIntersectionObserver, useTimeoutFn } from '@vueuse/core'
import { joinURL } from 'ufo'
import type { NavigationItem } from 'comark-content'

definePageMeta({
  path: '/:slug(.+)',
})

const navigation = inject<Ref<NavigationItem[]>>('navigation')
const content = useDocsContent()

const { data: page } = await useDocsPage()
if (!page.value) {
  // A directory without an index page redirects to its first page. So does a version without a landing,
  // read from its own navigation: right after a version switch, the shared one is still the other's.
  const start = content.value.path === '/' ? firstPage(await content.value.client.navigation()) : undefined
  const firstLeaf = start
    ? prefixLink(start, content.value.routeBase)
    : findFirstLeaf(navigation?.value, prefixLink(content.value.path, content.value.routeBase))
  if (firstLeaf) {
    await navigateTo(firstLeaf, { redirectCode: 302 })
  } else {
    throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
  }
}

const selfPath = computed(() => prefixLink(content.value.path, content.value.routeBase))
// A page's `::product-facts` is drawn by the header, not where it sits in the body.
const split = computed(() => takeFacts(page.value?.nodes ?? []))
const route = useRoute()
const fromTop = import.meta.client && !import.meta.dev && !useNuxtApp().isHydrating && !route.hash && !route.meta.restoringScroll
const openings = inject(DOCS_OPENINGS)!
const prepared = openings.claim(fromTop ? page.value : undefined)
const parts = computed(() => {
  if (prepared) return prepared.parts
  if (!page.value) return undefined
  const nodes = prefixTreeLinks(split.value.nodes, content.value.routeBase)
  return pageParts({ ...page.value, nodes }, fromTop)
})
const complete = prepared?.complete ?? ref(!parts.value?.rest)
const article = useTemplateRef<HTMLElement>('article')
const followLink = usePageEngagement('docs', () => complete.value ? article.value : null)
const opening = useTemplateRef<HTMLElement>('opening')
let frame = 0

// Leave one paint for the opening. Measuring it to fit the viewport forces layout before that paint.
onMounted(() => {
  if (prepared) opening.value!.append(prepared.target)
  if (complete.value) return
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      complete.value = true
    })
  })
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

const fm = computed<Record<string, any>>(() => page.value?.data ?? {})
const blocks = inject<ReturnType<typeof useDocsSidebar>>('docs-sidebar')!
// The configured sidebar sets the reading order; a version it was not written for (v2) keeps its files' order.
const surround = computed(() => (blocks.value.some(block => block.steps) && surroundOf(blocks.value, selfPath.value))
  || findSurroundLinks(navigation?.value, selfPath.value))

if (import.meta.client && !import.meta.dev) {
  const prefetch = inject(DOCS_PREFETCH)!
  const initial = useNuxtApp().isHydrating
  const router = useRouter()
  const own = route.path
  // Don't compete with the reader's next click while they're skimming guides.
  let idle: number | undefined
  const { start } = useTimeoutFn(() => {
    idle = requestIdleCallback(() => {
      if (router.currentRoute.value.path !== own) return
      const pages = upcomingPages(blocks.value, own)
      if (!pages.length && surround.value[1]) pages.push(surround.value[1].path)
      if (initial) {
        const related = [...document.querySelectorAll<HTMLAnchorElement>('article .comark-content a[href^="/"]')]
          .find(link => !link.hash && link.pathname !== own && !pages.includes(link.pathname))
        if (related) pages.push(related.pathname)
      }
      for (const path of pages) void prefetch(path)
    })
  }, 400, { immediate: false })
  onMounted(start)
  onBeforeUnmount(() => {
    if (idle !== undefined) cancelIdleCallback(idle)
  })
}

// Read from this page's own data, so the list never shows the next page's sections while it loads.
type TocNode = TocLink & { children?: TocNode[] }
const flattenToc = (links: TocNode[]): TocLink[] =>
  links.flatMap(({ id, text, depth, children }) => [{ id, text, depth }, ...flattenToc(children ?? [])])
const toc = computed<TocLink[]>(() =>
  flattenToc((page.value?.meta as { toc?: { links?: TocNode[] } } | undefined)?.toc?.links ?? []))

useDocsScrollSpy(toc)

const reading = useDocsReading()
const section = computed(() => toc.value.find(link => link.id === reading.value))

const { github } = useAppConfig()
const { current } = useDocsVersions()
const editUrl = computed(() => {
  const meta = page.value?.meta as { stem?: string, extension?: string } | undefined
  if (!github?.url || !meta?.stem) return undefined
  const branch = current.value?.branch ?? github.branch ?? 'main'
  const dir = current.value?.contentDir ?? github.contentDir ?? 'content'
  return `${github.url}/edit/${branch}/${dir}/${meta.stem}${meta.extension ?? '.md'}`
})

const site = useSiteConfig()
const canonicalUrl = computed(() =>
  joinURL(site.url, content.value.mode === 'version' ? selfPath.value : content.value.path)
)
const rawPrefix = useRuntimeConfig().public.agentDiscovery?.rawPrefix || '/raw'

// Where the page sits: its parent page when it has one, otherwise the group or section the sidebar
// lists it in. A product's own page sits nowhere but the list.
const place = computed(() => {
  for (const block of blocks.value) {
    for (const item of block.items) {
      if (flattenPages(item.children).some(child => child.path === selfPath.value)) return { label: item.title, to: item.to }
      if (item.path === selfPath.value && item.parent) return { label: item.parent.title, to: item.parent.path }
      if (item.path === selfPath.value) {
        const label = block.label ?? block.section
        return label ? { label } : undefined
      }
    }
  }
  return undefined
})

const pageFramework = computed(() => Object.entries(frameworkPages)
  .find(([, path]) => prefixLink(path, content.value.routeBase) === selfPath.value)?.[0])

// The top bar names the page only once its title has scrolled under the bar.
const title = useTemplateRef<HTMLElement>('title')
const titleGone = ref(false)
useIntersectionObserver(title, ([entry]) => {
  titleGone.value = Boolean(entry) && !entry!.isIntersecting && entry!.boundingClientRect.top < 56
}, { rootMargin: '-56px 0px 0px 0px' })
const copyPage = () => $fetch<string>(`${rawPrefix}${selfPath.value}.md`, { responseType: 'text' })

const focus = useFocusReading()
const shortcutsOpen = useShortcutsModal()
const { open: searchOpen } = useContentSearch()
const history = useReadingHistory()
const router = useRouter()
const pageMap = inject<ComputedRef<Map<string, NavigationItem>>>('docs-pages')!

const surroundMeta = computed(() => {
  const [prev, next] = surround.value
  const describe = (item: { path: string, title: string } | null | undefined) => {
    if (!item) return undefined
    const nav = pageMap.value.get(item.path)
    return {
      path: item.path,
      title: item.title,
      description: (nav?.description as string | undefined) || undefined,
    }
  }
  return [describe(prev), describe(next)] as const
})

onMounted(() => {
  if (fm.value.title) {
    history.record({ path: selfPath.value, title: fm.value.title, section: place.value?.label })
  }
})

// Single-key reading shortcuts: [, ] for previous/next guide; j, k for section stepping;
// / for search; f for focus reading mode; ? for the shortcuts guide.
if (import.meta.client) {
  useEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
    if (isTypingTarget(event.target) || searchOpen.value) return

    if (event.key === '?') {
      event.preventDefault()
      shortcutsOpen.value = !shortcutsOpen.value
      return
    }
    if (shortcutsOpen.value) return

    if (event.key === '/') {
      event.preventDefault()
      searchOpen.value = true
      return
    }
    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      focus.value = !focus.value
      return
    }
    if (event.key === '[' && surround.value[0]) {
      event.preventDefault()
      trackEvent('docs_link_clicked', { source: 'previous', destination: surround.value[0].path, shortcut: true })
      router.push(surround.value[0].path)
      return
    }
    if (event.key === ']' && surround.value[1]) {
      event.preventDefault()
      trackEvent('docs_link_clicked', { source: 'next', destination: surround.value[1].path, shortcut: true })
      router.push(surround.value[1].path)
      return
    }
    if ((event.key === 'j' || event.key === 'k') && toc.value.length) {
      const idx = toc.value.findIndex(link => link.id === reading.value)
      const targetIdx = event.key === 'j'
        ? Math.min(toc.value.length - 1, idx + 1)
        : Math.max(0, idx <= 0 ? 0 : idx - 1)
      const targetId = toc.value[targetIdx]?.id
      const el = targetId ? document.getElementById(targetId) : null
      if (el) {
        event.preventDefault()
        jumpToSection(el)
      }
    }
  })
}

useRobotsRule(computed(() => (current.value?.prerelease || current.value?.archived ? 'noindex, follow' : 'index, follow')))
useSeoMeta({
  title: () => fm.value.seo?.title || fm.value.title,
  description: () => fm.value.seo?.description || fm.value.description,
  ogTitle: () => fm.value.seo?.title || fm.value.title,
  ogDescription: () => fm.value.seo?.description || fm.value.description,
  ogUrl: canonicalUrl,
})
useShareImage(() => selfPath.value, () => `evlog Docs: ${fm.value.title}`)
useHead({ link: [{ rel: 'canonical', href: canonicalUrl }] })

// Author and publisher come from the site identity. The FAQ is read back from the accordions the page renders.
const faq = computed(() => faqQuestions(page.value?.nodes))
useSchemaOrg(computed(() => [
  defineArticle({
    '@type': 'TechArticle',
    'headline': fm.value.seo?.title || fm.value.title,
    'description': fm.value.seo?.description || fm.value.description,
  }),
  defineBreadcrumb({
    itemListElement: [
      { name: 'Home', item: '/' },
      ...(place.value ? [{ name: place.value.label, item: place.value.to }] : []),
      { name: fm.value.title, item: canonicalUrl.value },
    ],
  }),
  // Questions only attach to the page as `mainEntity` once it is a FAQPage.
  ...(faq.value.length ? [defineWebPage({ '@type': 'FAQPage' })] : []),
  ...faq.value.map(({ question, answer }) => defineQuestion({ name: question, acceptedAnswer: answer })),
]))
</script>

<template>
  <div v-if="page" :class="{ 'd-dock-scope': complete }">
    <!-- Meets the sidebar's logo row, so one hairline runs across the whole window. -->
    <div class="sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 border-b border-(--d-line) bg-default/90 px-8 lg:flex" :class="{ 'backdrop-blur-md': complete }">
      <nav aria-label="Breadcrumb" class="flex min-w-0 items-center gap-2 text-[13px]">
        <NuxtLink
          v-if="place?.to"
          :to="place.to"
          class="text-dimmed transition-colors duration-150 hover:text-highlighted"
        >
          {{ place.label }}
        </NuxtLink>
        <span v-else-if="place" class="text-dimmed">{{ place.label }}</span>
        <span v-if="complete" class="d-xfade d-dock flex min-w-0 items-center gap-2" :data-on="titleGone" :aria-hidden="!titleGone">
          <span v-if="place" aria-hidden="true" class="text-(--d-line-strong)">/</span>
          <span class="truncate text-default">{{ fm.title }}</span>
        </span>
        <!-- The path grows with the reader: the section they are in follows the page. -->
        <span v-if="complete" class="d-xfade flex min-w-0 shrink-[99] items-center gap-2" :data-on="titleGone && Boolean(section)" aria-hidden="true">
          <span class="text-(--d-line-strong)">/</span>
          <span class="d-stack min-w-0">
            <Transition name="d-swap">
              <span :key="section?.id" class="min-w-0 truncate text-muted">{{ section?.text }}</span>
            </Transition>
          </span>
        </span>
      </nav>

      <div class="-mr-2 flex shrink-0 items-center gap-1 text-[12.5px]">
        <ClientOnly v-if="toc.length">
          <DocsOutline :links="toc" :title="fm.title" />
        </ClientOnly>
        <button
          type="button"
          class="inline-flex h-7 items-center gap-1.5 rounded-(--d-r-md) px-2 text-dimmed transition-colors duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted"
          :class="{ 'bg-(--d-raised-strong) text-highlighted': focus }"
          :aria-pressed="focus"
          :title="focus ? 'Exit focus mode (F)' : 'Focus reading mode (F)'"
          @click="focus = !focus"
        >
          <svg
            viewBox="0 0 14 14"
            class="size-3.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="1.5" y="2.25" width="11" height="9.5" rx="1.75" />
            <path v-if="!focus" d="M4.75 2.5v9" />
            <path v-else d="M4.5 7h5" />
          </svg>
          <span>{{ focus ? 'Exit focus' : 'Focus' }}</span>
        </button>
        <DocsCopyButton v-if="content.mode === 'prod'" label="Copy page" :source="copyPage" @copied="trackEvent('docs_page_copied')" />
        <NuxtLink
          v-if="editUrl"
          :to="editUrl"
          target="_blank"
          class="inline-flex h-7 items-center rounded-(--d-r-md) px-2 text-dimmed transition-colors duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted"
        >
          Edit
        </NuxtLink>
      </div>

      <span v-if="complete" aria-hidden="true" class="docs-progress" />
    </div>

    <div
      class="mx-auto flex w-full max-w-[74rem] justify-center gap-14 px-5 sm:px-8"
      :class="focus ? 'xl:justify-center' : 'xl:justify-between'"
    >
      <article ref="article" class="w-full max-w-[44rem] min-w-0 pt-10 pb-32 text-[15px]/[1.72] text-muted lg:pt-14" @click.capture="followLink">
        <!-- Below lg the top bar is gone, so the page says where it sits itself. -->
        <p v-if="place" class="mb-3 text-[13px] text-dimmed lg:hidden">
          <NuxtLink v-if="place.to" :to="place.to">
            {{ place.label }}
          </NuxtLink>
          <template v-else>
            {{ place.label }}
          </template>
        </p>
        <h1
          ref="title"
          class="text-[30px]/[1.14] font-[570] tracking-[-0.032em] text-balance text-highlighted sm:text-[36px]/[42px]"
          :class="{ 'd-dock-title': complete }"
          :style="{ marginLeft: `-${opticalHang(fm.title ?? '')}em` }"
        >
          {{ fm.title }}
        </h1>
        <p v-if="fm.description" class="mt-3.5 max-w-[39rem] text-[17px]/[28px] text-pretty text-default/90">
          {{ fm.description }}
        </p>
        <DocsPageEvent :path="selfPath" :facts="split.facts" />
        <DocsFrameworkHint v-if="pageFramework && current?.guided" :framework="pageFramework" />

        <div v-if="prepared" ref="opening" class="contents" />
        <DocsMarkdown v-else-if="parts" :parts :complete />

        <footer v-if="complete" class="mt-20 border-t border-(--d-line) pt-8">
          <nav aria-label="Pages" data-section="docs-next-steps" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NuxtLink
              v-if="surroundMeta[0]"
              data-direction="previous"
              :to="surroundMeta[0].path"
              class="group/prev flex flex-col rounded-(--d-r-lg) border border-(--d-line) px-4 pt-3 pb-3.5 transition-colors duration-200 hover:border-(--d-line-strong) hover:bg-(--d-raised)"
            >
              <span class="flex items-center justify-between text-[12px] text-dimmed">
                <span>Previous</span>
                <kbd class="hidden rounded-(--d-r-sm) px-1 font-mono text-[10.5px] ring-1 ring-(--d-line) ring-inset sm:inline">[</kbd>
              </span>
              <span class="mt-1 flex items-center gap-1.5 text-[14.5px] font-medium text-highlighted">
                <svg viewBox="0 0 12 12" class="size-3 shrink-0 text-dimmed transition-transform duration-300 ease-(--d-ease) group-hover/prev:-translate-x-0.5 group-hover/prev:text-highlighted" fill="none" aria-hidden="true">
                  <path d="M7.5 2.5 4 6l3.5 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span class="truncate">{{ surroundMeta[0].title }}</span>
              </span>
              <span v-if="surroundMeta[0].description" class="mt-1 line-clamp-1 text-[12.5px]/5 text-dimmed">
                {{ surroundMeta[0].description }}
              </span>
            </NuxtLink>
            <span v-else class="hidden sm:block" />
            <NuxtLink
              v-if="surroundMeta[1]"
              data-direction="next"
              :to="surroundMeta[1].path"
              prefetch-on="visibility"
              class="group/next flex flex-col rounded-(--d-r-lg) border border-(--d-line) px-4 pt-3 pb-3.5 text-right transition-colors duration-200 hover:border-(--d-line-strong) hover:bg-(--d-raised)"
            >
              <span class="flex items-center justify-between text-[12px] text-dimmed">
                <kbd class="hidden rounded-(--d-r-sm) px-1 font-mono text-[10.5px] ring-1 ring-(--d-line) ring-inset sm:inline">]</kbd>
                <span>Next</span>
              </span>
              <span class="mt-1 flex items-center justify-end gap-1.5 text-[14.5px] font-medium text-highlighted">
                <span class="truncate">{{ surroundMeta[1].title }}</span>
                <svg viewBox="0 0 12 12" class="size-3 shrink-0 text-dimmed transition-transform duration-300 ease-(--d-ease) group-hover/next:translate-x-0.5 group-hover/next:text-highlighted" fill="none" aria-hidden="true">
                  <path d="M4.5 2.5 8 6 4.5 9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </span>
              <span v-if="surroundMeta[1].description" class="mt-1 line-clamp-1 text-[12.5px]/5 text-dimmed">
                {{ surroundMeta[1].description }}
              </span>
            </NuxtLink>
          </nav>

          <div class="mt-6 flex items-center justify-between gap-4 text-[13px] text-dimmed">
            <NuxtLink
              v-if="content.mode === 'prod'"
              :to="`${rawPrefix}${selfPath}.md`"
              external
              target="_blank"
              class="transition-colors hover:text-highlighted"
            >
              View as Markdown
            </NuxtLink>
            <span v-else />
            <button
              type="button"
              class="hidden items-center gap-1.5 text-[12px] transition-colors hover:text-highlighted lg:inline-flex"
              @click="shortcutsOpen = true"
            >
              <span>Press</span>
              <kbd class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) px-1 font-mono text-[11px] ring-1 ring-(--d-line-strong) ring-inset">?</kbd>
              <span>for shortcuts</span>
            </button>
          </div>
        </footer>
      </article>

      <aside
        v-if="!focus"
        class="sticky top-14 hidden h-[calc(100svh-3.5rem)] w-[13.5rem] shrink-0 flex-col pt-14 xl:flex"
      >
        <template v-if="toc.length">
          <p class="mb-3 text-[12px] font-medium text-dimmed">
            On this page
          </p>
          <div class="d-scroll -ml-2 min-h-0 flex-1 pb-10 pl-2">
            <DocsToc :links="toc" />
          </div>
        </template>
      </aside>
    </div>
  </div>
</template>
