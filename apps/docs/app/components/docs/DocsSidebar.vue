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

const history = useReadingHistory()
const recent = computed(() => history.entries.value.filter(entry => entry.path !== active.value).slice(0, 4))

// Gliding active selection pill: tracks the active link's vertical geometry inside `<nav>`
// without moving any text or delaying route changes.
const selection = reactive({ top: 0, left: 0, width: 0, height: 0, visible: false, travels: false })

function measureSelection() {
  const root = nav.value
  const current = root?.querySelector<HTMLElement>('a[aria-current="page"]')
  if (!root || !current) {
    selection.visible = false
    return
  }
  const frame = root.getBoundingClientRect()
  const box = current.getBoundingClientRect()
  if (!box.height) {
    selection.visible = false
    return
  }
  selection.top = Math.round((box.top - frame.top) * 2) / 2
  selection.left = Math.round((box.left - frame.left) * 2) / 2
  selection.width = Math.round(box.width * 2) / 2
  selection.height = Math.round(box.height * 2) / 2
  const firstShow = !selection.visible
  selection.visible = true
  if (firstShow && !selection.travels) {
    requestAnimationFrame(() => {
      selection.travels = true
    })
  }
}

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
    measureSelection()
    reveal()
  })
  onWatcherCleanup(() => cancelAnimationFrame(frame))
})

useResizeObserver(nav, () => {
  drawPath()
  measureSelection()
})
onMounted(() => {
  history.load()
  drawPath()
  measureSelection()
  reveal()
})
</script>

<template>
  <nav
    ref="nav"
    aria-label="Documentation"
    class="relative flex flex-col gap-6 text-[14px]/5"
    @click="onClick"
    @pointermove="prefetch"
    @pointerleave="hovered = null; openings.hover()"
    @focusin="prefetch"
  >
    <!-- Gliding active pill: slides softly between rows while surrounding text stays stationary. -->
    <span
      v-if="selection.visible"
      aria-hidden="true"
      class="d-sidebar-pill pointer-events-none absolute top-0 left-0 rounded-(--d-r-md) bg-(--d-raised-strong)"
      :class="{ 'd-sidebar-pill-glide': selection.travels }"
      :style="{
        transform: `translate3d(${selection.left}px, ${selection.top}px, 0)`,
        width: `${selection.width}px`,
        height: `${selection.height}px`,
      }"
    />

    <div
      v-for="(block, index) in rows"
      :key="block.label ?? index"
      v-memo="[block.source, block.current, block.steps && path, selection.visible]"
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
            class="relative z-[1] -mx-2.5 block rounded-(--d-r-md) px-2.5 py-1 motion-safe:transition-colors motion-safe:duration-150"
            :class="[isWithin(item) ? 'text-highlighted' : 'text-muted hover:text-highlighted', !selection.visible && isCurrent(item) ? 'bg-(--d-raised-strong)' : '']"
          >
            {{ item.title }}
          </a>

          <!-- The tree evlog prints its events with: the way to the current page is lit. -->
          <ul v-if="children.length" class="d-rail d-rail-cascade" :data-fw-list="children.every(frameworkItem) || undefined">
            <template v-for="(child, i) in children" :key="child.path">
              <!-- Grouped pages (the drains) sit under a quiet label: Cloud, OpenTelemetry, Self-hosted... -->
              <li v-if="child.group && child.group !== children[i - 1]?.group" class="d-rail-label" :style="{ '--child-i': i }">
                {{ child.group }}
              </li>
              <li
                :data-fw-item="frameworkItem(child)"
                :data-lit="isCurrent(child) || undefined"
                :data-path="i < currentIndex || undefined"
                :style="{ '--child-i': i }"
              >
                <a
                  :href="child.to"
                  :aria-current="isCurrent(child) ? 'page' : undefined"
                  class="group/child relative z-[1] -mr-2.5 -ml-2 flex items-center gap-2 rounded-(--d-r-md) py-[3px] pr-2.5 pl-2 text-[13px]/5 motion-safe:transition-colors motion-safe:duration-150"
                  :class="[isCurrent(child) ? 'text-highlighted' : 'text-muted hover:text-highlighted', !selection.visible && isCurrent(child) ? 'bg-(--d-raised-strong)' : '']"
                >
                  <UIcon
                    v-if="child.icon"
                    :name="child.icon"
                    aria-hidden="true"
                    class="size-3.5 shrink-0 motion-safe:transition-opacity motion-safe:duration-150"
                    :class="isCurrent(child) ? 'opacity-100' : 'opacity-45 group-hover/child:opacity-100'"
                  />
                  {{ child.title }}
                </a>
              </li>
            </template>
          </ul>
        </li>
      </ul>
    </div>

    <div v-if="recent.length" class="border-t border-(--d-line) pt-4">
      <div class="mb-2 flex items-center justify-between">
        <p class="text-[12px]/4 font-medium text-dimmed">
          Recently visited
        </p>
        <button
          type="button"
          class="text-[11px]/4 text-dimmed transition-colors duration-150 hover:text-highlighted"
          aria-label="Clear reading history"
          @click.stop="history.clear()"
        >
          Clear
        </button>
      </div>
      <ul class="flex flex-col gap-0.5">
        <li v-for="entry in recent" :key="entry.path">
          <a
            :href="entry.path"
            class="group/recent -mx-2.5 flex items-center justify-between gap-2 rounded-(--d-r-md) px-2.5 py-1 text-[13px]/5 text-dimmed transition-colors duration-150 hover:bg-white/[0.03] hover:text-highlighted"
          >
            <span class="truncate">{{ entry.title }}</span>
            <span v-if="entry.section" class="shrink-0 truncate text-[11px] text-dimmed/70 group-hover/recent:text-dimmed">{{ entry.section }}</span>
          </a>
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

<style scoped>
.d-sidebar-pill {
  z-index: 0;
  will-change: transform, height;
}

@media (prefers-reduced-motion: no-preference) {
  .d-sidebar-pill-glide {
    transition:
      transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
      width 200ms var(--d-ease),
      height 200ms var(--d-ease);
  }

  /* Subtle cascading child reveal: children are laid out immediately and stay 100% clickable on frame 1. */
  .d-rail-cascade > li {
    animation: d-child-reveal 180ms var(--d-ease) backwards;
    animation-delay: calc(min(var(--child-i, 0), 6) * 20ms);
  }
}

@keyframes d-child-reveal {
  from {
    opacity: 0.25;
    transform: translateX(-3px);
  }
}
</style>
