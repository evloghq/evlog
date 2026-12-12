<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { holds, trail, type SidebarItem, type Trail } from '~/composables/useDocsSidebar'

const route = useRoute()
const router = useRouter()
const nuxtApp = useNuxtApp()
const content = useDocsContent()
const { versions, current } = useDocsVersions()
const released = computed(() => releasedVersion(versions, current.value))
const blocks = inject<ReturnType<typeof useDocsSidebar>>('docs-sidebar')!
const routeBase = computed(() => content.value.routeBase)

const nav = useTemplateRef<HTMLElement>('nav')
const active = ref(route.path)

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

// One highlight sits behind the current page. Until it is placed, the current link draws its own, so
// the server's page already shows where the reader is.
const marker = reactive({ x: 0, y: 0, w: 0, h: 0, placed: false, travels: false })
// Move the marker immediately without rendering the tree until the route changes.
let pending: string | undefined
let travelTimer: ReturnType<typeof setTimeout> | undefined

function moveTo(link: HTMLElement) {
  const from = nav.value!.getBoundingClientRect()
  const to = link.getBoundingClientRect()
  Object.assign(marker, { x: to.left - from.left, y: to.top - from.top, w: to.width, h: to.height, placed: true })
}

function currentLink() {
  return [...nav.value?.querySelectorAll<HTMLElement>('a[aria-current="page"]') ?? []]
    .find(link => link.getAttribute('href') === active.value && link.getClientRects().length)
}

// The event's path is drawn from where its rows are, so the line meets every stop and elbow exactly.
const path = shallowRef<Trail>()

function centre(link: Element, frame: DOMRect) {
  const box = link.getBoundingClientRect()
  return Math.round(box.top + box.height / 2 - frame.top) + 0.5
}

// A nested page counts while its row is visible: hidden by the framework choice, or clipped by its list
// opening or closing, it has no elbow yet.
function shown(link: Element) {
  if (!link.getClientRects().length) return false
  const box = link.getBoundingClientRect()
  return box.top + box.height / 2 < link.closest('ul')!.getBoundingClientRect().bottom
}

function drawPath() {
  const list = nav.value?.querySelector<HTMLElement>('.d-steps')
  if (!list) return (path.value = undefined)
  const frame = list.getBoundingClientRect()
  path.value = trail([...list.children].map(row => ({
    y: centre(row.querySelector(':scope > a')!, frame),
    current: row.querySelector(':scope > a')!.getAttribute('href') === active.value,
    children: [...row.querySelectorAll(':scope > ul > li > a')].filter(link => shown(link)).map(link => ({
      y: centre(link, frame),
      end: Math.round(link.getBoundingClientRect().left - frame.left),
      current: link.getAttribute('href') === active.value,
    })),
  })))
}

function place() {
  drawPath()
  const current = currentLink()
  if (current) moveTo(current)
  else marker.placed = false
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
  if (event.detail === 0) return
  pending = link.pathname
  marker.travels = true
  clearTimeout(travelTimer)
  travelTimer = setTimeout(() => {
    marker.travels = false
  }, 400)
  moveTo(link)
}

// A step's nested pages open and close by height. While they do, the rows below move every frame, so
// the highlight and the path are placed every frame instead of sliding on their own.
let following = 0
function follow(ms: number) {
  const until = performance.now() + ms
  const run = following === 0
  following = Math.max(following, until)
  if (!run) return
  marker.travels = false
  const frame = () => {
    if (!pending) place()
    if (performance.now() < following) requestAnimationFrame(frame)
    else following = 0
  }
  requestAnimationFrame(frame)
}

const reduced = import.meta.client ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined
const FOLD = 240

function fold(el: Element, opening: boolean, done: () => void) {
  const list = el as HTMLElement
  if (reduced?.matches) return done()
  const height = list.offsetHeight
  if (!height) return done()
  const animation = list.animate([
    { height: '0px', paddingBlock: '0px', overflow: 'hidden' },
    { height: `${height}px`, overflow: 'hidden' },
  ], {
    duration: FOLD,
    easing: getComputedStyle(list).getPropertyValue('--d-ease'),
    direction: opening ? 'normal' : 'reverse',
  })
  follow(FOLD + 40)
  animation.onfinish = animation.oncancel = () => done()
}

function open(el: Element, done: () => void) {
  fold(el, true, done)
}

function close(el: Element, done: () => void) {
  fold(el, false, done)
}

// The sidebar is longer than the screen: a page reached from search or a link shows its entry.
function reveal() {
  const scroller = nav.value?.closest<HTMLElement>('.d-scroll')
  const current = currentLink()
  if (scroller && current) scroller.scrollTop += revealDistance(scroller.getBoundingClientRect(), current.getBoundingClientRect())
}

// A pointer click already moved the marker. Fold the tree after the article paints.
watch(() => route.path, (next, _, cleanup) => {
  const clicked = pending === next
  pending = undefined
  if (!clicked) {
    active.value = next
    return
  }
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      active.value = next
    })
  })
  cleanup(() => cancelAnimationFrame(frame))
})

watch(active, () => {
  if (!following) place()
  reveal()
}, { flush: 'post' })

// A navigation that does not happen leaves the marker on the entry that was clicked: put it back.
const stopAfterEach = router.afterEach((to, _from, failure) => {
  if (!failure || to.path !== pending) return
  pending = undefined
  place()
})
onBeforeUnmount(() => {
  stopAfterEach()
  clearTimeout(travelTimer)
})

// During a fold the frame loop already measures the same rows.
useResizeObserver(nav, () => {
  if (!following && !pending) place()
})

onMounted(() => {
  place()
  reveal()
})
</script>

<template>
  <nav
    ref="nav"
    aria-label="Documentation"
    class="relative isolate flex flex-col gap-6 text-[14px]/5"
    @click="onClick"
    @pointermove="prefetch"
    @pointerleave="hovered = null; openings.hover()"
    @focusin="prefetch"
  >
    <span
      aria-hidden="true"
      class="pointer-events-none absolute top-0 left-0 -z-10 rounded-(--d-r-md) bg-(--d-raised-strong)"
      :class="[marker.placed ? 'opacity-100' : 'opacity-0', marker.travels ? 'transition-transform duration-[160ms] ease-(--d-ease) motion-reduce:transition-none' : '']"
      :style="{ transform: `translate(${marker.x}px, ${marker.y}px)`, width: `${marker.w}px`, height: `${marker.h}px` }"
    />

    <div
      v-for="(block, index) in rows"
      :key="block.label ?? index"
      v-memo="[block.source, block.current, marker.placed, block.steps && path]"
      :class="block.steps ? 'relative' : ''"
    >
      <svg v-if="block.steps && path" class="d-trail" aria-hidden="true">
        <path :d="path.line" />
        <path v-if="path.lit" :key="active" class="d-trail-lit" :d="path.lit" pathLength="1" />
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
            class="-mx-2.5 block rounded-(--d-r-md) px-2.5 py-1"
            :class="[
              isWithin(item) ? 'text-highlighted' : 'text-muted hover:text-highlighted',
              isCurrent(item) && !marker.placed ? 'bg-(--d-raised-strong)' : '',
            ]"
          >
            {{ item.title }}
          </a>

          <!-- The tree evlog prints its events with: the way to the current page is lit. -->
          <Transition :css="false" @enter="open" @leave="close">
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
                  class="-mr-2.5 -ml-2 block rounded-(--d-r-md) py-[3px] pr-2.5 pl-2 text-[13px]/5"
                  :class="[
                    isCurrent(child) ? 'text-highlighted' : 'text-muted hover:text-highlighted',
                    isCurrent(child) && !marker.placed ? 'bg-(--d-raised-strong)' : '',
                  ]"
                >
                  {{ child.title }}
                </a>
              </li>
            </ul>
          </Transition>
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
