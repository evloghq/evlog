<script setup lang="ts">
import NumberFlow from '@number-flow/vue'
import { tailDecisions, tailDefaults, tailOption } from '../../utils/sampling'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsLiveOption from '../docs/DocsLiveOption.vue'

const settings = reactive({ ...tailDefaults })
const rows = computed(() => tailDecisions(settings))
const option = computed(() => tailOption(settings))
const matched = computed(() => rows.value.filter(row => row.rule).length)
const kept = computed(() => rows.value.filter(row => row.kept).length)
const group = useId()
const payment = rows.value.findIndex(row => row.rule === 'path')
const failure = rows.value.findIndex(row => row.rule === 'status')
const slow = rows.value.findIndex(row => row.rule === 'duration')
const selected = ref(payment)
const current = computed(() => rows.value[selected.value]!)
const labels = { status: 'Status', duration: 'Time', path: 'Path' }
const highlight = computed(() => current.value.rule === 'path' ? '/api/payments/**' : current.value.rule ?? 'info')

watch(() => settings.duration, (ms, previous) => {
  const time = current.value.duration
  if (!(ms && time >= ms) && !(previous && time >= previous)) selected.value = slow
}, { flush: 'sync' })

const reason = computed(() => {
  const { rule, duration, status, draw } = current.value
  if (rule === 'path') return 'The path matches /api/payments/**. The rate doesn’t apply.'
  if (rule === 'status') return `Status ${status} meets the 400 cutoff. The rate doesn’t apply.`
  if (rule === 'duration') return `${duration} ms meets the ${settings.duration} ms cutoff. The rate doesn’t apply.`
  return `No rule matches. To keep this draw, the info rate must exceed ${Math.round(draw * 100)}%.`
})

const nextRate = computed(() => current.value.minimum - (current.value.kept ? 1 : 0))

function tryAlternative() {
  const { rule } = current.value
  if (rule === 'duration') settings.duration = 0
  else if (rule) settings[rule] = false
  else settings.info = nextRate.value
}

function reset() {
  Object.assign(settings, tailDefaults)
  selected.value = payment
}
</script>

<template>
  <DocsFigure
    data-section="tail-sample-decision"
    caption="Select a request to try a different outcome. Each dot marks a fixed draw for a request that missed every rule."
    still
  >
    <div class="@container text-[12.5px] text-muted tabular-nums">
      <div class="rules flex flex-wrap items-center gap-2 px-4 pt-3" role="group" aria-label="Keep rules">
        <span class="mr-2 text-default">Keep if</span>
        <label :data-on="settings.status">
          <input v-model="settings.status" type="checkbox" @change="selected = failure">
          Status ≥ 400
        </label>
        <label :data-on="!!settings.duration" class="relative">
          <UIcon name="i-lucide-timer" class="size-3.5" />
          {{ settings.duration ? `Time ≥ ${settings.duration} ms` : 'Time off' }}
          <UIcon name="i-lucide-chevron-down" class="size-3" />
          <select
            v-model.number="settings.duration"
            aria-label="Minimum duration to keep"
            class="absolute inset-0 size-full cursor-pointer opacity-0"
          >
            <option :value="0">Off</option>
            <option v-for="ms in [100, 200, 1000, 2300, 3000]" :key="ms" :value="ms">{{ ms }} ms</option>
          </select>
        </label>
        <label :data-on="settings.path">
          <input v-model="settings.path" type="checkbox" @change="selected = payment">
          Payment path
        </label>
      </div>

      <div class="flex h-12 items-center gap-3 px-4">
        <span class="w-[10ch] shrink-0 font-mono">info: <span class="text-highlighted">{{ settings.info }}%</span></span>
        <div class="relative mx-2 h-0.5 flex-1 rounded-full bg-(--d-rail)">
          <div class="h-full origin-left bg-(--d-signal-text)" :style="{ transform: `scaleX(${settings.info / 100})` }" />
          <i
            v-for="(row, i) in rows"
            :key="i"
            class="absolute top-1/2 size-1.5 -translate-1/2 rounded-full ring-2 ring-(--d-raised) motion-safe:transition-[scale,background-color]"
            :class="[row.kept ? 'bg-(--d-signal-text)' : 'bg-(--ui-text-muted)', row.rule ? 'scale-0' : i === selected ? 'scale-150' : '']"
            :style="{ left: `${row.draw * 100}%` }"
          />
          <span class="thumb absolute top-1/2 size-3.5 -translate-1/2 rounded-full bg-white ring-2 ring-(--d-raised) motion-safe:transition-transform" :style="{ left: `${settings.info}%` }" />
          <input
            v-model.number="settings.info"
            type="range"
            min="0"
            max="100"
            aria-label="Info rate with keep rules"
            :aria-valuetext="`${settings.info}%, ${kept} of ${rows.length} kept`"
            class="absolute top-1/2 -left-2 h-10 w-[calc(100%+16px)] -translate-y-1/2 cursor-ew-resize opacity-0"
          >
        </div>
        <span class="whitespace-nowrap" aria-live="polite">
          <span class="@max-lg:sr-only">{{ matched }} by rule + {{ kept - matched }} by rate = </span>
          <NumberFlow :value="kept" class="font-mono text-highlighted" /> of {{ rows.length }} kept
        </span>
      </div>

      <div class="lane headings border-y border-(--d-line) py-2 text-xs" aria-hidden="true">
        <span>Request</span><span>Status</span><span>Time</span><span>Keep rule</span><span class="text-center">Info rate</span><span>Result</span>
      </div>
      <div role="radiogroup" aria-label="Inspect a sampling decision">
        <label
          v-for="(row, i) in rows"
          :key="i"
          class="lane request relative cursor-pointer font-mono text-xs/5 hover:bg-white/4"
          :data-rule="row.rule"
          :data-kept="row.kept"
          :data-selected="selected === i"
        >
          <input v-model="selected" class="sr-only" type="radio" :name="group" :value="i">
          <span class="route"><span class="inline-block w-[5ch] text-muted">{{ row.method }}</span><span class="path">{{ row.path }}</span></span>
          <span class="status">{{ row.status }}</span>
          <span class="duration">{{ row.duration }}ms</span>
          <span class="match font-sans">{{ row.rule ? labels[row.rule] : 'No match' }}</span>
          <span class="wire relative grid h-9 place-items-center">
            <svg
              viewBox="0 0 120 36"
              preserveAspectRatio="none"
              class="absolute inset-0 size-full"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path d="M0 18H14 M106 18H120" />
              <path class="bypass" d="M14 18C23 18 20 5 32 5H88C100 5 97 18 106 18" pathLength="1" />
              <path :key="`${row.rule}:${row.kept}:${selected === i}`" class="pulse" :d="row.rule ? 'M0 18H14C23 18 20 5 32 5H88C100 5 97 18 106 18H120' : 'M0 18H14 M106 18H120'" pathLength="1" />
            </svg>
            <span v-if="row.rule" class="font-sans text-muted">Rate skipped</span>
            <span v-else-if="settings.info === 0 || settings.info === 100">{{ settings.info }}%</span>
            <span v-else>{{ Math.round(row.draw * 100) }}% {{ row.kept ? '&lt;' : '≥' }} {{ settings.info }}%</span>
          </span>
          <span class="verdict flex items-center gap-1.5 pl-2 font-sans">
            <svg
              viewBox="0 0 12 12"
              class="size-3"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M2 6h8" :opacity="row.kept ? 0 : 1" />
              <path class="d-check" d="M1.5 6 4.5 9 10.5 3" pathLength="1" :data-on="row.kept" />
            </svg>
            {{ row.kept ? 'Kept' : 'Dropped' }}
          </span>
        </label>
      </div>
      <div class="explanation flex items-center gap-2 border-t border-(--d-line) px-4 text-default">
        <UIcon name="i-lucide-corner-down-right" class="size-3.5 shrink-0 text-(--d-signal-text) @max-[25rem]:hidden" />
        <span class="text-pretty" aria-live="polite"><span :key="`${selected}:${current.rule}`" class="reason block">{{ reason }}</span></span>
        <button
          type="button"
          class="ml-auto h-8 shrink-0 rounded-(--d-r-md) bg-(--d-raised-strong) px-2.5 text-highlighted ring-1 ring-(--d-line) hover:ring-(--d-rail) motion-safe:transition motion-safe:active:scale-95"
          @click="tryAlternative"
        >
          {{ current.rule ? `Disable ${labels[current.rule].toLowerCase()}` : `${current.kept ? 'Drop' : 'Keep'} at ${nextRate}%` }}
        </button>
      </div>
    </div>
    <DocsLiveOption :option :highlight :changed="option !== tailOption(tailDefaults)" @reset="reset" />
  </DocsFigure>
</template>

<style scoped>
.rules label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--d-r-md);
  box-shadow: inset 0 0 0 1px var(--d-line-strong);
  cursor: pointer;
}
.rules label:has(select) { width: 9.5rem; }
.rules label[data-on='true'] { background: var(--d-raised-strong); color: var(--ui-text-highlighted); }
.rules label:hover { box-shadow: inset 0 0 0 1px var(--d-rail); }
.rules input { accent-color: var(--d-signal); cursor: pointer; }
.thumb:has(+ input:focus-visible), label:has(:focus-visible) { outline: 2px solid var(--d-signal-text); outline-offset: -2px; }
.lane {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 10% 11% 4.25rem 20% 5.25rem;
  align-items: center;
  padding-inline: 1rem;
  white-space: nowrap;
}
.request { height: 40px; }
.request[data-selected='true'] {
  box-shadow: inset 2px 0 var(--d-signal-text);
  background: linear-gradient(90deg, color-mix(in srgb, var(--d-signal) 14%, transparent), transparent);
}
.request[data-kept='true'] { color: var(--ui-text); }
[data-rule='status'] .status, [data-rule='duration'] .duration, [data-rule='path'] .path,
.request[data-rule] .match { color: var(--d-signal-text); }
[data-kept='true'] .verdict { color: var(--ui-text-highlighted); }
[data-kept='true'] .verdict svg { color: var(--d-out-ok); }
.wire svg { color: var(--d-rail); }
[data-rule] .wire svg { color: var(--d-signal-text); }
.pulse { opacity: 0; }
.bypass { stroke-dasharray: 1; stroke-dashoffset: 1; }
[data-rule] .bypass { stroke-dashoffset: 0; }
.explanation { height: 52px; }

@container (width < 39rem) {
  .headings { display: none; }
  .request {
    grid-template-columns: auto 1fr auto;
    grid-template-rows: 22px 32px;
    height: 62px;
    border-top: 1px solid var(--d-line);
    column-gap: 8px;
    padding-inline: 12px;
    align-content: center;
  }
  .route { grid-area: 1 / 1 / 2 / 4; }
  .status { grid-area: 1 / 2; justify-self: end; }
  .duration { grid-area: 1 / 3; justify-self: end; }
  .match { grid-column: 1; min-width: 3.5rem; }
  .wire { grid-column: 2; width: min(100%, 9rem); justify-self: center; }
  .verdict { grid-column: 3; width: 4.5rem; padding: 0; }
  .explanation { height: 60px; }
}
@container (width < 33rem) {
  .rules { display: grid; grid-template-columns: 1fr 1fr; }
  .rules label { padding: 0 4px; font-size: 12px; }
  .rules label:has(select) { width: auto; }
  .rules label:has(select) > :first-child { display: none; }
  .explanation { height: 76px; }
}
@container (width < 20rem) {
  .request { font-size: 11px; padding-inline: 8px; column-gap: 4px; }
  .status { grid-column: 3; margin-right: 3rem; }
  .explanation { height: 96px; padding-inline: 8px; }
}

@media (prefers-reduced-motion: no-preference) {
  .rules label, .request, .request span { transition: color 180ms, background-color 180ms, box-shadow 180ms; }
  .thumb:has(+ input:hover) { transform: scale(1.2); }
  .bypass { transition: stroke-dashoffset 300ms var(--d-ease); }
  [data-selected='true'] .pulse, .request:hover .pulse {
    stroke: var(--ui-text-highlighted);
    stroke-dasharray: 0.14 1;
    stroke-width: 1.5;
    animation: pass 540ms ease-out;
  }
  .reason { animation: reveal 220ms var(--d-ease); }
}
@keyframes pass {
  0% { stroke-dashoffset: 0.14; opacity: 0; }
  20%, 70% { opacity: 1; }
  100% { stroke-dashoffset: -1; opacity: 0; }
}
@keyframes reveal {
  from { opacity: 0.3; transform: translateX(-4px); }
}
</style>
