<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { TocLink } from '~/composables/useDocsPage'
import { TOC_NOTCH, tocRail, tocRows, type TocBox } from '~/utils/toc'

const props = defineProps<{ links: TocLink[] }>()
const emit = defineEmits<{ navigate: [target: HTMLElement] }>()

const reading = useDocsReading()
const index = computed(() => props.links.findIndex(link => link.id === reading.value))
const rows = computed(() => tocRows(props.links))

const mask = useId()
const list = useTemplateRef<HTMLElement>('list')
const boxes = shallowRef<TocBox[]>([])
const rail = computed(() => tocRail(rows.value, boxes.value))
const active = computed(() => boxes.value[index.value])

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
watch(rows, measure, { flush: 'post' })

watch(active, (box) => {
  if (!box) return
  const scroller = list.value?.closest<HTMLElement>('.d-scroll')
  const el = list.value?.children[index.value]
  if (scroller && el) scroller.scrollTop += revealDistance(scroller.getBoundingClientRect(), el.getBoundingClientRect())
}, { flush: 'post' })

function go(event: MouseEvent, id: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  jumpToSection(target)
  emit('navigate', target)
}
</script>

<template>
  <nav aria-label="On this page" class="relative text-[13px]/[1.45]">
    <svg
      v-if="rail"
      aria-hidden="true"
      class="pointer-events-none absolute top-0 left-0 z-10 h-full"
      :width="TOC_NOTCH + 1"
      :viewBox="`0 0 ${TOC_NOTCH + 1} ${rail.height}`"
      preserveAspectRatio="none"
    >
      <mask :id="mask">
        <path :d="rail.d" stroke="white" fill="none" />
      </mask>
      <g :mask="`url(#${mask})`">
        <rect width="100%" height="100%" fill="var(--d-line-strong)" />
        <rect
          v-if="active"
          width="100%"
          :y="active.top"
          :height="active.bottom - active.top"
          fill="var(--ui-text-highlighted)"
          class="toc-active-bar"
        />
      </g>
    </svg>
    <ul ref="list" v-memo="[rows, reading]">
      <li v-for="(row, i) in rows" :key="row.id">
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

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .toc-active-bar {
    transition:
      y 280ms cubic-bezier(0.22, 1.15, 0.36, 1),
      height 240ms var(--d-ease);
  }
}
</style>
