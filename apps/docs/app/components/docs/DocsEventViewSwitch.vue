<script setup lang="ts">
import type { EventView } from '~/composables/useEventRail'

const props = defineProps<{ compare: boolean }>()
const view = defineModel<EventView>({ required: true })

const options = [
  { id: 'pretty', label: 'Terminal' },
  { id: 'json', label: 'JSON' },
  { id: 'changes', label: 'Changes' },
] as const
</script>

<template>
  <div role="group" aria-label="Show the event as" class="relative grid auto-cols-fr grid-flow-col items-center">
    <span
      aria-hidden="true"
      class="absolute h-6 rounded-(--d-r-md) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-[240ms] motion-safe:ease-(--d-ease)"
      :class="props.compare ? 'w-1/3' : 'w-1/2'"
      :style="{ transform: `translateX(${options.findIndex(option => option.id === view) * 100}%)` }"
    />
    <button
      v-for="option in props.compare ? options : options.slice(0, 2)"
      :key="option.id"
      type="button"
      class="relative h-7 rounded-(--d-r-md) px-1 text-[12px] transition-colors duration-150 sm:px-2 sm:text-[12.5px]"
      :class="view === option.id ? 'text-highlighted' : 'text-dimmed hover:text-default'"
      :aria-pressed="view === option.id"
      @click="view = option.id"
    >
      {{ option.label }}
    </button>
  </div>
</template>
