<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { TocLink } from '~/composables/useDocsPage'
import { TOC_NOTCH, tocRail, tocRows, type TocBox, type TocSpan } from '~/utils/toc'

const props = defineProps<{ links: TocLink[] }>()

const reading = useDocsReading()
const index = computed(() => props.links.findIndex(link => link.id === reading.value))
const rows = computed(() => tocRows(props.links))

// The indicator is a lit stretch of one path traced along the whole rail, so it moves along the rail,
// notches included, instead of cutting across them.
const list = useTemplateRef<HTMLElement>('list')
const boxes = ref<TocBox[]>([])

function measure() {
  const ul = list.value
  if (!ul) return
  const origin = ul.getBoundingClientRect().top
  const els = ul.querySelectorAll<HTMLElement>(':scope > li')
  if (els.length !== rows.value.length) return
  boxes.value = [...els].map((el) => {
    const rect = el.getBoundingClientRect()
    return { top: rect.top - origin, bottom: rect.bottom - origin }
  })
}

useResizeObserver(list, measure)

onMounted(() => {
  measure()
  document.fonts?.ready.then(measure)
})

const rail = computed(() => tocRail(rows.value, boxes.value))
const active = computed(() => (rail.value ? rail.value.spans[index.value] : undefined))

// Keep the last dash position so scrolling back above the first heading fades out in place,
// and only slide once visible so first paint or page switches never fly in from a stale spot.
const lastSpan = ref<TocSpan>()
const travels = ref(false)
let travelFrame = 0

function stopTravel() {
  if (!travelFrame) return
  cancelAnimationFrame(travelFrame)
  travelFrame = 0
}

function armTravel() {
  stopTravel()
  travelFrame = requestAnimationFrame(() => {
    travelFrame = requestAnimationFrame(() => {
      travelFrame = 0
      travels.value = true
    })
  })
}

watch(() => props.links, () => {
  travels.value = false
  stopTravel()
  lastSpan.value = undefined
  nextTick(measure)
}, { flush: 'post' })

watch([rail, index], ([nextRail, nextIdx], [prevRail, prevIdx]) => {
  const span = nextRail?.spans[nextIdx]
  if (!span) {
    travels.value = false
    stopTravel()
    return
  }
  lastSpan.value = span
  const appeared = prevIdx === undefined || prevIdx === -1 || !prevRail
  if (appeared) {
    travels.value = false
    armTravel()
  }
  const scroller = list.value?.closest<HTMLElement>('.d-scroll')
  const el = list.value?.querySelectorAll<HTMLElement>(':scope > li')[nextIdx]
  if (scroller && el) scroller.scrollTop += revealDistance(scroller.getBoundingClientRect(), el.getBoundingClientRect())
})

onBeforeUnmount(stopTravel)

const indicator = computed(() => {
  const span = active.value ?? lastSpan.value
  if (!rail.value || !span) return undefined
  return {
    strokeDasharray: `${span.length} ${rail.value.length + 10}`,
    strokeDashoffset: `${-span.start}`,
    opacity: active.value ? '1' : '0',
  }
})

function go(event: MouseEvent, id: string) {
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  readTo(id)
  target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  history.replaceState(history.state, '', `#${id}`)
  markArrived(id)
}
</script>

<template>
  <nav aria-label="On this page" class="text-[13px]/[1.45]">
    <ul ref="list" class="relative">
      <svg
        v-if="rail && indicator"
        aria-hidden="true"
        class="pointer-events-none absolute top-0 left-0 z-10 overflow-visible"
        :width="TOC_NOTCH + 1"
        :height="rail.height"
        fill="none"
      >
        <path
          :d="rail.d"
          stroke="var(--ui-text-highlighted)"
          :class="travels
            ? 'transition-[stroke-dasharray,stroke-dashoffset,opacity] duration-200 ease-(--d-ease) motion-reduce:transition-none'
            : 'transition-opacity duration-150 ease-out motion-reduce:transition-none'"
          :style="indicator"
        />
      </svg>
      <li
        v-for="(row, i) in rows"
        :key="row.id"
        class="relative text-(--d-line-strong) transition-colors duration-150 hover:text-[#62626c]"
      >
        <svg
          v-if="row.from !== undefined"
          aria-hidden="true"
          class="absolute top-0 left-0 h-2 overflow-visible"
          :width="TOC_NOTCH + 1"
          height="8"
          fill="none"
        >
          <path :d="`M${row.from + 0.5} 0 L${row.x + 0.5} 8`" stroke="currentColor" />
        </svg>
        <span
          aria-hidden="true"
          class="absolute bottom-0 w-px bg-current"
          :class="row.from === undefined ? 'top-0' : 'top-2'"
          :style="{ left: `${row.x}px` }"
        />
        <a
          :href="`#${row.id}`"
          class="block py-[5px] pr-1 transition-colors duration-150"
          :class="reading === row.id ? 'text-highlighted' : i < index ? 'text-muted hover:text-highlighted' : 'text-dimmed hover:text-highlighted'"
          :style="{ paddingLeft: `${row.x + 16}px` }"
          :aria-current="reading === row.id ? 'location' : undefined"
          @click="go($event, row.id)"
        >
          {{ row.text }}
        </a>
      </li>
    </ul>
  </nav>
</template>
