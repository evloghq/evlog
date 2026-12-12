<script setup lang="ts">
import NumberFlow from '@number-flow/vue'
import { sampleBatch, sampleRates, samplingOption } from '../../utils/sampling'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsLiveOption from '../docs/DocsLiveOption.vue'

const rates = reactive({ ...sampleRates })
const level = ref<keyof typeof rates>('info')
const option = computed(() => samplingOption(rates))

// Keep the same draws through hydration and while the reader compares rates.
const roll = () => Array.from({ length: 40 }, () => Math.random())
const draws = useState('sampling-draws', roll)
const batch = computed(() => sampleBatch(draws.value, rates[level.value]))
const kept = computed(() => batch.value.filter(event => event.kept).length)
const probe = ref<number>()
const inspected = computed(() => probe.value === undefined ? undefined : batch.value[probe.value])

function inspect(event: PointerEvent) {
  const slider = event.currentTarget as HTMLInputElement
  probe.value = Math.floor(event.offsetX / slider.clientWidth * batch.value.length)
}
</script>

<template>
  <DocsFigure
    data-section="head-sampling-plinko"
    caption="Each dot is a random draw. Drag the line to keep the dots below it. Point to a dot to see the minimum rate that keeps it."
    still
  >
    <div class="flex h-12 items-center justify-between border-b border-(--d-line) px-2 text-[12.5px] text-muted">
      <div role="group" aria-label="Log level" class="flex font-mono">
        <button
          v-for="(_, name) in rates"
          :key="name"
          type="button"
          :aria-pressed="level === name"
          class="h-7 rounded-(--d-r-md) px-2 transition-colors hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted sm:px-3"
          @click="level = name"
        >
          {{ name }}
        </button>
      </div>
      <button
        type="button"
        class="group inline-flex h-8 items-center gap-1.5 rounded-(--d-r-md) px-2 transition-colors hover:bg-(--d-raised-strong) hover:text-highlighted"
        aria-label="New batch"
        @click="draws = roll()"
      >
        <UIcon name="i-lucide-dices" class="size-4 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:rotate-12 motion-safe:group-active:-rotate-45" />
        <span class="hidden sm:inline">New batch</span>
      </button>
    </div>

    <div class="flex items-baseline justify-between px-4 pt-3 text-[13px] text-muted tabular-nums">
      <span><span class="font-mono text-highlighted">{{ rates[level] }}%</span> rate</span>
      <span aria-hidden="true" class="text-xs" :class="inspected ? 'motion-safe:transition-opacity' : 'opacity-0'">
        Min. <span class="font-mono" :class="inspected?.kept ? 'text-(--d-signal-text)' : 'text-default'">{{ inspected?.minimum }}%</span>
      </span>
      <span><NumberFlow :value="kept" class="font-mono text-highlighted" /> of {{ batch.length }} kept</span>
    </div>
    <div class="plot relative mx-4 my-5 h-32" :style="{ '--rate': `${rates[level]}%` }">
      <div class="absolute inset-0 flex" aria-hidden="true">
        <div
          v-for="(event, i) in batch"
          :key="i"
          class="draw relative flex-1"
          :data-kept="event.kept"
          :data-probe="probe === i || undefined"
          :style="{ '--point': `${event.draw * 100}%` }"
        >
          <span />
        </div>
      </div>
      <div class="limit absolute inset-x-0 h-px bg-(--d-signal-text)" aria-hidden="true">
        <span class="absolute top-1/2 left-1/2 grid h-4 w-7 -translate-1/2 place-items-center rounded-full bg-(--d-signal) text-white">
          <UIcon name="i-lucide-chevrons-up-down" class="size-3.5" />
        </span>
      </div>
      <input
        v-model.number="rates[level]"
        type="range"
        min="0"
        max="100"
        class="absolute -top-2 left-0 h-[calc(100%+16px)] w-full cursor-ns-resize touch-pan-x opacity-0 [direction:rtl] [writing-mode:vertical-lr]"
        :aria-label="`${level} sampling rate`"
        :aria-valuetext="`${rates[level]}%, ${kept} of ${batch.length} kept`"
        @pointerdown="inspect"
        @pointermove="inspect"
        @pointerleave="probe = undefined"
      >
    </div>

    <DocsLiveOption :option :highlight="level" :changed="option !== samplingOption(sampleRates)" @reset="Object.assign(rates, sampleRates)" />
  </DocsFigure>
</template>

<style scoped>
.plot {
  background: repeating-linear-gradient(to top, var(--d-line) 0 1px, transparent 1px 25%);
  border-top: 1px solid var(--d-line);
}

.plot::before {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: var(--rate);
  background: color-mix(in srgb, var(--d-signal) 10%, transparent);
}

.draw span {
  position: absolute;
  left: 50%;
  bottom: var(--point);
  translate: -50% 50%;
  width: min(6px, 74%);
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--ui-text-dimmed);
}

.draw[data-kept='true'] span {
  background: var(--d-signal-text);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--d-signal) 24%, transparent);
}

.draw[data-probe]::before {
  content: '';
  position: absolute;
  left: 50%;
  bottom: min(var(--rate), var(--point));
  top: calc(100% - max(var(--rate), var(--point)));
  border-left: 1px dashed var(--ui-text-muted);
}

.draw[data-probe] span {
  scale: 1.35;
  outline: 1px solid var(--ui-text-highlighted);
  outline-offset: 2px;
}

.limit { bottom: var(--rate); }

.plot:has(:focus-visible) .limit > span {
  outline: 2px solid var(--ui-text-highlighted);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: no-preference) {
  .draw span {
    transition: bottom 460ms var(--d-ease), scale 140ms, background-color 140ms, box-shadow 180ms;
  }

  .plot:not(:active)::before { transition: height 260ms var(--d-ease); }
  .plot:not(:active) .limit { transition: bottom 260ms var(--d-ease); }
  .limit > span { transition: transform 200ms var(--d-ease); }
  .plot:hover .limit > span { transform: scale(1.16); }
  .plot:active .limit > span { transform: scale(0.94); }
}
</style>
