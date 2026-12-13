<script setup lang="ts">
import { useFigureSteps } from '../../composables/useFigure'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsFigureSteps from '../docs/DocsFigureSteps.vue'

interface Line {
  ms: number
  msg: string
  meta: string
  /** The field the line becomes on the wide event. Empty for the lines that fill the header. */
  key?: string
  value?: string
}

const lines: Line[] = [
  { ms: 0, msg: 'request started', meta: '/api/checkout' },
  { ms: 12, msg: 'authenticated', meta: 'user=42', key: 'user', value: 'id=42 plan=pro' },
  { ms: 24, msg: 'cart loaded', meta: 'items=3', key: 'cart', value: 'items=3 total=9999' },
  { ms: 69, msg: 'charge created', meta: 'ch_3Pq', key: 'charge', value: 'id=ch_3Pq amount=9999' },
  { ms: 180, msg: 'order created', meta: 'ord_889', key: 'order', value: 'id=ord_889' },
  { ms: 234, msg: 'response sent', meta: '200' },
]

const fields = lines.filter(line => line.key)
const { root, finished, still, playing, paused, duration, replay, togglePlay, current, inspect, stepBy } = useFigureSteps(lines.length)
const emitted = computed(() => current.value === lines.length - 1)
</script>

<template>
  <DocsFigure
    ref="root"
    data-section="wide-event-collapse"
    caption="Select a line or step through the timeline to see which fields the request has collected so far. Only the last step writes the event."
    :finished
    :still
    :playing
    :paused
    :step="current"
    :total-steps="lines.length"
    :progress="playing ? undefined : current / (lines.length - 1)"
    :duration
    @replay="replay"
    @toggle="togglePlay"
    @prev="stepBy(-1)"
    @next="stepBy(1)"
  >
    <div class="grid min-w-0 grid-cols-1 sm:grid-cols-2">
      <div class="@container border-b border-(--d-line) p-4 sm:border-r sm:border-b-0">
        <p class="mb-2 text-[13px] text-muted">
          Six log lines
        </p>
        <DocsFigureSteps
          v-slot="{ item }"
          :items="lines"
          :current
          aria-label="Checkout log lines"
          class="font-mono text-[11.5px]"
          @select="inspect"
        >
          <span class="w-[5ch] shrink-0 text-right text-dimmed @max-[17rem]:sr-only">{{ item.ms }}ms</span>
          <span class="shrink-0">{{ item.msg }}</span>
          <span class="ml-auto truncate text-dimmed">{{ item.meta }}</span>
        </DocsFigureSteps>
      </div>

      <div class="p-4">
        <p class="mb-2 flex items-center gap-2 text-[13px] text-muted">
          One wide event
          <span class="ml-auto font-mono text-[11.5px]" :class="emitted ? 'text-(--d-out-ok)' : 'text-dimmed'">{{ emitted ? 'Emitted' : 'In progress' }}</span>
        </p>

        <div class="font-mono text-[12px]/7">
          <p class="flex flex-wrap gap-x-2 text-highlighted">
            <span class="text-(--d-out-key)">INFO</span>
            <span>POST /api/checkout</span>
            <span class="d-step text-dimmed" :data-on="emitted"><span class="text-(--d-out-ok)">200</span> in {{ lines.at(-1)!.ms }}ms</span>
          </p>
          <ul class="d-rail py-0!">
            <li
              v-for="field in fields"
              :key="field.key"
              class="d-step"
              :data-on="lines.indexOf(field) <= current"
              :data-lit="lines[current] === field || undefined"
            >
              <span class="block truncate">
                <span class="text-(--d-out-key)">{{ field.key }}:</span>
                <span class="ml-[1ch] text-default">{{ field.value }}</span>
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </DocsFigure>
</template>
