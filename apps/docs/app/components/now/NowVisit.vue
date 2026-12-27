<script setup lang="ts">
import { useDocumentVisibility, useElementVisibility, useIntervalFn } from '@vueuse/core'
import type { TocLink } from '~/composables/useDocsPage'

const props = defineProps<{ path: string, sections: TocLink[] }>()

const reading = useDocsReading()
const visibility = useDocumentVisibility()
const card = useTemplateRef<HTMLElement>('card')
const inView = useElementVisibility(card, { threshold: 0.6 })

// Seconds spent in each section, counted while the tab is visible.
const spent = reactive(new Map<string, number>())
const seconds = ref(0)
const emitted = ref(false)

const { pause } = useIntervalFn(() => {
  if (visibility.value !== 'visible') return
  seconds.value++
  if (reading.value) spent.set(reading.value, (spent.get(reading.value) ?? 0) + 1)
}, 1000)

watch(inView, (visible) => {
  if (!visible) return
  emitted.value = true
  pause()
})

const slowest = computed(() => {
  const [id, time] = [...spent].sort((a, b) => b[1] - a[1])[0] ?? []
  const section = props.sections.find(link => link.id === id)
  return section && time ? { text: section.text, time } : undefined
})

function clock(value: number) {
  return value < 60 ? `${value}s` : `${Math.floor(value / 60)}m ${value % 60}s`
}

const rows = computed(() => [
  { key: 'read', value: emitted.value ? `sections=${spent.size} of=${props.sections.length}` : '' },
  { key: 'slowest', value: !emitted.value ? '' : slowest.value ? `"${slowest.value.text}" ${clock(slowest.value.time)}` : 'none' },
  { key: 'next', value: emitted.value ? '/start/quick-start' : '', to: '/start/quick-start' },
])
</script>

<template>
  <section ref="card" data-section="now-visit" class="mt-20" aria-labelledby="visit">
    <div class="d-block bg-(--d-raised) px-5 pt-4 pb-5">
      <div class="flex items-baseline justify-between gap-4">
        <p id="visit" class="text-[14px] font-medium text-highlighted">
          This visit, as one wide event
        </p>
        <span class="font-mono text-[12px] transition-colors duration-500" :class="emitted ? 'text-(--d-out-ok)' : 'text-dimmed'">{{ emitted ? 'Emitted' : 'Open' }}</span>
      </div>
      <p class="mt-4 font-mono text-[12.5px]/5 break-words">
        <span class="text-(--d-out-key)">INFO</span>
        <span class="text-highlighted"> GET {{ path }}</span>
        <span class="text-(--d-out-ok)"> 200</span>
        <span class="text-dimmed"> in {{ emitted ? clock(seconds) : '…' }}</span>
      </p>
      <ul class="d-rail mt-1.5 font-mono text-[12.5px]/5">
        <li v-for="(row, i) in rows" :key="row.key" class="visit-row" :data-on="emitted" :style="{ transitionDelay: `${140 + i * 130}ms` }">
          <span class="text-(--d-out-key)">{{ row.key }}:</span>&nbsp;<NuxtLink v-if="row.to && row.value" :to="row.to" class="text-default underline decoration-(--d-rail) underline-offset-4 transition-colors hover:text-highlighted">
            {{ row.value }}
          </NuxtLink><span v-else class="text-default">{{ row.value }}</span>
        </li>
      </ul>
      <p class="mt-4 border-t border-(--d-line) pt-4 text-[14px]/6 text-muted">
        The fields piled up while you read, and the event went out once, at the end. evlog does the same for a request.
      </p>
    </div>
  </section>
</template>

<style scoped>
.visit-row {
  --rail-mid: 14px;
  min-height: 28px;
  padding-block: 4px;
  opacity: 0;
  translate: -6px 0;
  transition: opacity 320ms, translate 420ms var(--d-ease);
}

.visit-row[data-on='true'] {
  opacity: 1;
  translate: none;
}

@media (prefers-reduced-motion: reduce) {
  .visit-row { transition: none; }
}
</style>
