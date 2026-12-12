<script setup lang="ts">
import { useFigureSteps } from '../../composables/useFigure'
import { pipelineDemo, pipelineDemoDefaults } from '../../utils/pipelineDemo'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsFigureSteps from '../docs/DocsFigureSteps.vue'

defineProps<{ compact?: boolean }>()

const timelineName = useId()
const outage = ref(pipelineDemoDefaults.outage)
const capacity = ref(pipelineDemoDefaults.maxBufferSize)
const steps = computed(() => pipelineDemo(outage.value, capacity.value))
const { root, finished, still, playing, paused, duration, replay, togglePlay, current, inspect, stepBy } = useFigureSteps(steps.value.length)
const step = computed(() => steps.value[current.value]!)

watch([outage, capacity], () => inspect(current.value))

const lanes = [
  { key: 'waiting', label: 'Waiting', color: 'var(--d-signal-text)' },
  { key: 'retrying', label: 'Retrying', color: 'var(--d-warn)' },
  { key: 'delivered', label: 'Delivered', color: 'var(--d-out-ok)' },
  { key: 'dropped', label: 'Dropped', color: 'var(--d-out-error)' },
] as const

const events = computed(() => steps.value.flatMap(item => item.arrivals).map((id) => {
  const row = lanes.findIndex(lane => step.value[lane.key].includes(id))
  const batch = step.value.batches.findIndex(ids => ids.includes(id))
  return { id, row, color: lanes[row]?.color, delay: Math.max(0, batch) * 85 }
}))

function ids(events: number[]) {
  return events.map(id => `#${id}`).join(', ')
}

function outcome(item: typeof step.value, short = false) {
  if (item.status) return item.status
  if (item.overflow.length) return short ? 'Drop' : `Drop ${ids(item.overflow)}`
  if (item.arrivals.length) return short ? 'Wait' : 'Waiting'
}

function tone(item: typeof step.value) {
  if (item.status === 200) return 'text-(--d-out-ok)'
  if (item.status === 503) return 'text-(--d-warn)'
  if (item.overflow.length) return 'text-(--d-out-error)'
}

function detail(item: typeof step.value) {
  if (item.status === 503) return `503. The pipeline retries #3 and #4 in ${item.retry ? '1.5 s' : '750 ms'}.`
  if (item.overflow.length) return `Buffer full. ${ids(item.arrivals)} replaces ${ids(item.overflow)}, the oldest waiting event.`
  if (item.retrying.length) return `The retry uses no buffer slots. ${item.waiting.length} events wait.`
  if (item.dropped.length) return `${item.delivered.length} of 8 delivered. Choose 4 slots to keep all 8.`
  if (item.retry) return 'The third attempt succeeds. All 8 events arrive.'
  if (item.waiting.length) return '#7 waits for #8 to complete the batch.'
  return item.at === 0 ? 'The provider accepts the first batch.' : 'Each batch succeeds on its first attempt.'
}
</script>

<template>
  <DocsFigure
    ref="root"
    class="@container"
    data-section="drain-pipeline-batching"
    :caption="compact
      ? 'The provider returns 503 twice for #3 and #4. Once the retry succeeds, the pipeline sends the four waiting events.'
      : 'Select a time to pause. To test overflow, choose 2 slots under Outage. Switch to Healthy to compare.'"
    :finished
    :still
    :playing
    :paused
    :step="current"
    :total-steps="steps.length"
    :progress="playing ? undefined : current / (steps.length - 1)"
    :duration
    @replay="replay"
    @toggle="togglePlay"
    @prev="stepBy(-1)"
    @next="stepBy(1)"
  >
    <div v-if="!compact" class="flex h-12 items-center justify-between border-b border-(--d-line) px-2 text-[12.5px] text-muted">
      <div role="group" aria-label="Log provider" class="relative grid grid-cols-2 items-center">
        <span class="absolute h-7 w-1/2 rounded-(--d-r-md) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--d-ease)" :class="{ 'translate-x-full': outage }" />
        <button
          v-for="(label, i) in ['Healthy', 'Outage']"
          :key="label"
          type="button"
          class="relative h-8 rounded-(--d-r-md) px-2 hover:text-default aria-pressed:text-highlighted motion-safe:transition-colors"
          :aria-pressed="outage === Boolean(i)"
          @click="outage = Boolean(i)"
        >
          {{ label }}
        </button>
      </div>
      <div role="group" aria-label="maxBufferSize" class="flex items-center font-mono text-xs">
        <span class="mr-2 @max-[21rem]:hidden">maxBufferSize</span>
        <span class="mr-1 font-sans @min-[21rem]:hidden">Buffer</span>
        <button
          v-for="size in [2, 3, 4]"
          :key="size"
          type="button"
          class="size-7 rounded-(--d-r-md) hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted motion-safe:transition-colors"
          :aria-pressed="capacity === size"
          @click="capacity = size"
        >
          {{ size }}
        </button>
      </div>
    </div>

    <div class="grid text-[12.5px]" :class="{ '@min-[35rem]:grid-cols-[minmax(15.5rem,2fr)_3fr]': !compact }">
      <div v-if="!compact" class="border-r border-(--d-line) px-4 py-3 @max-[35rem]:hidden">
        <DocsFigureSteps v-slot="{ item }" :items="steps" :current aria-label="Pipeline timeline" @select="inspect">
          <span class="w-[5ch] text-right font-mono text-xs text-dimmed">{{ item.at / 1000 }}s</span>
          <span>{{ item.retry ? 'Retry ' : '' }}{{ ids(item.batches[0] ?? item.arrivals) || 'No retry' }}</span>
          <span class="ml-auto font-mono text-xs" :class="tone(item)">{{ outcome(item) }}</span>
        </DocsFigureSteps>
      </div>
      <div v-if="!compact" role="radiogroup" aria-label="Pipeline timeline" class="grid grid-cols-7 border-b border-(--d-line) p-1 @min-[35rem]:hidden">
        <label
          v-for="(item, i) in steps"
          :key="item.at"
          class="grid h-9 cursor-pointer content-center rounded-(--d-r-md) text-center font-mono text-[11px]/4 text-muted hover:text-highlighted has-checked:bg-(--d-raised-strong) has-checked:text-highlighted has-focus-visible:outline-2 has-focus-visible:outline-(--d-signal-text) motion-safe:transition-colors"
        >
          <input
            type="radio"
            class="sr-only"
            :name="timelineName"
            :value="i"
            :checked="current === i"
            @click="inspect(i)"
          >
          {{ item.at / 1000 }}s
          <span class="h-3 text-[10px]/3" :class="tone(item)">{{ outcome(item, true) }}</span>
        </label>
      </div>

      <div class="grid content-center gap-2 px-3 py-2 @min-[35rem]:px-4 @min-[35rem]:py-3" :aria-live="playing ? 'off' : 'polite'" aria-atomic="true">
        <div class="relative">
          <div v-for="lane in lanes" :key="lane.key" class="flex h-8 items-center text-muted @min-[35rem]:h-9" :class="{ hidden: compact && lane.key === 'dropped' }">
            <span class="w-[4.25rem]">{{ lane.label }}</span>
            <span class="w-8 font-mono text-xs tabular-nums" :style="{ color: step[lane.key].length ? lane.color : undefined }">
              {{ step[lane.key].length }}{{ lane.key === 'waiting' ? `/${capacity}` : '' }}
            </span>
            <span class="sr-only">{{ ids(step[lane.key]) }}</span>
            <div class="grid flex-1 grid-cols-8 place-items-center" aria-hidden="true">
              <span v-for="event in events" :key="event.id" class="size-0.5 rounded-full bg-(--d-rail)" />
            </div>
          </div>
          <div class="absolute inset-y-0 right-0 left-[6.25rem] grid grid-cols-8 overflow-hidden" aria-hidden="true">
            <div
              v-for="event in events"
              :key="event.id"
              class="event grid h-8 place-items-center @min-[35rem]:h-9"
              :class="{ 'opacity-0': event.row < 0 }"
              :style="{ color: event.color, transform: `translateY(${event.row * 100}%)`, '--delay': `${event.delay}ms` }"
            >
              <span class="grid h-6 w-[90%] max-w-8 place-items-center rounded-(--d-r-sm) font-mono text-[11.5px]">#{{ event.id }}</span>
            </div>
          </div>
        </div>
        <div class="d-stack min-h-10 text-[13px]/5 text-pretty text-muted">
          <p v-for="(item, i) in steps" :key="item.at" class="d-xfade" :data-on="current === i" :aria-hidden="current !== i">
            {{ detail(item) }}
          </p>
        </div>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.event span {
  background: color-mix(in srgb, currentColor 10%, var(--d-raised));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 24%, transparent);
}

@media (prefers-reduced-motion: no-preference) {
  .event {
    transition: transform 340ms var(--d-ease), color 220ms, opacity 180ms;
    transition-delay: var(--delay);
  }
}
</style>
