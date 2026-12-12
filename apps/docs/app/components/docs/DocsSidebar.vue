<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { holds, trail, type SidebarItem, type Trail } from '~/composables/useDocsSidebar'

const router = useRouter()
const nuxtApp = useNuxtApp()
const content = useDocsContent()
const { versions, current } = useDocsVersions()
const released = computed(() => releasedVersion(versions, current.value))
const blocks = inject<ReturnType<typeof useDocsSidebar>>('docs-sidebar')!
const routeBase = computed(() => content.value.routeBase)

const nav = useTemplateRef<HTMLElement>('nav')
// The router confirms a destination before Nuxt waits for its article to render.
const active = computed(() => router.currentRoute.value.path)

function isCurrent(item: SidebarItem) {
  return active.value === item.path
}

function isWithin(item: SidebarItem) {
  return holds(item, active.value)
}

// Under Integrations, a framework's page is listed for the reader who chose that framework, wherever
// they are. Every framework's row is rendered and the global `data-fw-item` CSS shows the chosen one
// before first paint; the page being read is always shown.
const frameworkOf = computed(() => new Map(
  Object.entries(frameworkPages).map(([id, page]) => [prefixLink(page, routeBase.value), id]),
))

const rows = computed(() => blocks.value.map(block => ({
  ...block,
  source: block,
  current: block.items.some(isWithin) && active.value,
  items: block.items.map((item) => {
    const children = flattenPages(listedChildren(item, active.value, child => frameworkOf.value.has(child.path)))
    return { item, children, currentIndex: children.findIndex(isCurrent) }
  }),
})))

function frameworkItem(child: SidebarItem) {
  return isCurrent(child) ? undefined : frameworkOf.value.get(child.path)
}

// The event's path is drawn from where its rows are, so the line meets every stop and elbow exactly.
const path = shallowRef<Trail>()

function centre(link: Element, frame: DOMRect) {
  const box = link.getBoundingClientRect()
  return Math.round(box.top + box.height / 2 - frame.top) + 0.5
}

function drawPath() {
  const list = nav.value?.querySelector<HTMLElement>('.d-steps')
  if (!list) return (path.value = undefined)
  const frame = list.getBoundingClientRect()
  path.value = trail([...list.children].map(row => ({
    y: centre(row.querySelector(':scope > a')!, frame),
    current: row.querySelector(':scope > a')!.getAttribute('href') === active.value,
    children: [...row.querySelectorAll(':scope > ul > li > a')].filter(link => link.getClientRects().length).map(link => ({
      y: centre(link, frame),
      end: Math.round(link.getBoundingClientRect().left - frame.left),
      current: link.getAttribute('href') === active.value,
    })),
  })))
}

// Folding the tree moves rows under a stationary pointer. Only actual movement
// or keyboard focus signals that the reader might open a page.
const openings = inject(DOCS_OPENINGS)!
let hovered: HTMLAnchorElement | null = null
function prefetch(event: PointerEvent | FocusEvent) {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="/"]')
  if (event.type === 'pointermove') {
    if (link === hovered) return
    hovered = link
    if (!routeBase.value) return openings.hover(link?.pathname)
  }
  if (link) nuxtApp.callHook('link:prefetch', link.pathname)
}

function onClick(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="/"]')
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  router.push(link.pathname + link.search + link.hash)
}

// The sidebar is longer than the screen: a page reached from search or a link shows its entry.
function reveal() {
  const scroller = nav.value?.closest<HTMLElement>('.d-scroll')
  const current = nav.value?.querySelector('a[aria-current="page"]')
  if (!scroller || !current) return
  const first = current.nextElementSibling?.firstElementChild
  scroller.scrollTop += revealDistance(scroller.getBoundingClientRect(), current.getBoundingClientRect(), first?.getBoundingClientRect().bottom)
}

// Measure once the route and the article have both had a chance to update the layout.
watch(active, () => {
  const frame = requestAnimationFrame(() => {
    drawPath()
    reveal()
  })
  onWatcherCleanup(() => cancelAnimationFrame(frame))
})

useResizeObserver(nav, drawPath)
onMounted(reveal)
</script>

<template>
  <nav
    ref="nav"
    aria-label="Documentation"
    class="flex flex-col gap-6 text-[14px]/5"
    @click="onClick"
    @pointermove="prefetch"
    @pointerleave="hovered = null; openings.hover()"
    @focusin="prefetch"
  >
    <div
      v-for="(block, index) in rows"
      :key="block.label ?? index"
      v-memo="[block.source, block.current, block.steps && path]"
      :class="block.steps ? 'relative' : ''"
    >
      <svg v-if="block.steps && path" class="d-trail" aria-hidden="true">
        <path :d="path.line" />
        <path v-if="path.lit" class="d-trail-lit" :d="path.lit" />
        <template v-for="(stop, i) in path.stops" :key="i">
          <circle v-if="stop.state === 'here'" class="d-trail-halo" cx="6.5" :cy="stop.y" r="8" />
          <circle :class="`d-trail-stop is-${stop.state}`" cx="6.5" :cy="stop.y" r="4.5" />
          <path :class="`d-trail-fill is-${stop.state}`" :d="stop.fill" />
        </template>
      </svg>
      <p v-if="block.label" :id="`docs-nav-${index}`" class="mb-2 text-[12px]/4 font-medium text-dimmed">
        {{ block.label }}
      </p>

      <ul :aria-labelledby="block.label ? `docs-nav-${index}` : undefined" :class="block.steps ? 'd-steps' : ''">
        <li
          v-for="{ item, children, currentIndex } in block.items"
          :key="item.path"
        >
          <a
            :href="item.to"
            :aria-current="isCurrent(item) ? 'page' : undefined"
            class="-mx-2.5 block rounded-(--d-r-md) px-2.5 py-1 aria-[current=page]:bg-(--d-raised-strong) motion-safe:transition-colors motion-safe:duration-100"
            :class="isWithin(item) ? 'text-highlighted' : 'text-muted hover:text-highlighted'"
          >
            {{ item.title }}
          </a>

          <!-- The tree evlog prints its events with: the way to the current page is lit. -->
          <ul v-if="children.length" class="d-rail" :data-fw-list="children.every(frameworkItem) || undefined">
            <li
              v-for="(child, i) in children"
              :key="child.path"
              :data-fw-item="frameworkItem(child)"
              :data-lit="isCurrent(child) || undefined"
              :data-path="i < currentIndex || undefined"
            >
              <a
                :href="child.to"
                :aria-current="isCurrent(child) ? 'page' : undefined"
                class="-mr-2.5 -ml-2 block rounded-(--d-r-md) py-[3px] pr-2.5 pl-2 text-[13px]/5 motion-safe:transition-colors motion-safe:duration-100"
                :class="isCurrent(child) ? 'bg-(--d-raised-strong) text-highlighted' : 'text-muted hover:text-highlighted'"
              >
                {{ child.title }}
              </a>
            </li>
          </ul>
        </li>
      </ul>
    </div>

    <p v-if="current && released" class="text-[13px]/5 text-dimmed">
      These are the docs for evlog {{ current.label.slice(1) }}{{ current.prerelease ? ', in beta' : '' }}.
      <NuxtLink :to="versionLink(released)" class="text-muted underline decoration-(--d-line-strong) underline-offset-4 hover:text-highlighted">
        Read the evlog {{ released.label.slice(1) }} docs
      </NuxtLink>
    </p>
  </nav>
</template>
