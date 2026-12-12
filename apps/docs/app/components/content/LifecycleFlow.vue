<script setup lang="ts">
import { useFigureSteps } from '../../composables/useFigure'
import { redactionFields } from '../../utils/redaction'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsFigureSteps from '../docs/DocsFigureSteps.vue'

const late = ref(false)
const drop = ref(false)
const stages = computed(() => [
  { name: 'Route filter', outcome: '/api/**', state: 'Route matched' },
  { name: 'Create logger', outcome: 'requestId', state: 'Timer started' },
  { name: 'Accumulate', outcome: 'log.set() ×3', state: 'Collecting fields' },
  { name: 'Request end', outcome: '200 in 234ms', state: 'Response sent' },
  { name: 'Discard and floor', outcome: 'passed', state: 'Level allowed' },
  { name: 'Tail sampling', outcome: 'no keep rule', state: 'Check the rate' },
  { name: 'Head sampling', outcome: drop.value ? 'info: 0%' : 'info: 100%', state: drop.value ? 'Dropped' : 'Kept' },
  { name: 'Build', outcome: 'level, duration', state: 'Sealed' },
  { name: 'Redact', outcome: late.value ? 'no email yet' : 'user.email', state: late.value ? 'No match' : 'Email masked' },
  { name: 'Enrich', outcome: late.value ? 'geo, user.email' : 'geo', state: late.value ? 'Raw email added' : 'Country added' },
  { name: 'Console', outcome: 'JSON', state: 'Printed' },
  { name: 'Drain', outcome: 'Axiom', state: 'Sent to Axiom' },
])

const STAGE = { create: 1, accumulate: 2, end: 3, head: 6, build: 7, redact: 8, enrich: 9, drain: 11 }
const last = computed(() => drop.value ? STAGE.head : STAGE.drain)

const email = redactionFields.find(field => field.key === 'user.email')!
const sets = [
  { key: 'user', value: 'id=42' },
  { key: 'cart', value: 'items=3 total=9999' },
  { key: 'payment', value: 'method=card status=ok' },
]

const { root, finished, still, playing, duration, replay, current, inspect } = useFigureSteps(stages.value.length)
const dropped = computed(() => drop.value && current.value === STAGE.head)
const masked = computed(() => !late.value && current.value >= STAGE.redact)
const exposed = computed(() => late.value && current.value >= STAGE.enrich)

watch([late, drop], () => inspect(last.value))
watch(current, (stage) => {
  if (drop.value && stage >= STAGE.head) inspect(STAGE.head)
})
</script>

<template>
  <DocsFigure
    ref="root"
    data-section="lifecycle-flow"
    class="@container"
    caption="Select a stage to inspect the request. Switch the info rate to 0% to see where evlog stops."
    :finished
    :still
    :playing
    :duration="duration * last / STAGE.drain"
    @replay="replay"
  >
    <div class="flex h-12 items-center justify-between border-b border-(--d-line) px-2 text-xs text-muted">
      <div class="flex items-center font-mono" role="group" aria-label="Where to add user.email">
        <span class="mr-2 pl-2 font-sans @max-[25rem]:hidden">Add email in</span>
        <button
          v-for="(source, i) in ['log.set()', 'enrich()']"
          :key="source"
          type="button"
          class="h-8 rounded-(--d-r-md) px-2 hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted motion-safe:transition-colors"
          :aria-pressed="late === Boolean(i)"
          @click="late = Boolean(i)"
        >
          {{ source }}
        </button>
      </div>
      <button
        type="button"
        class="flex h-8 items-center gap-2 rounded-(--d-r-md) px-2 font-mono whitespace-nowrap hover:bg-(--d-raised-strong) hover:text-highlighted motion-safe:transition-colors @max-[19rem]:gap-1 @max-[19rem]:px-1"
        role="switch"
        :aria-checked="!drop"
        aria-label="Keep info events"
        @click="drop = !drop"
      >
        info: {{ drop ? '0%' : '100%' }}
        <span class="w-6 rounded-full p-0.5 motion-safe:transition-colors" :class="drop ? 'bg-(--d-rail)' : 'bg-(--d-signal)'">
          <span class="block size-2.5 rounded-full bg-white motion-safe:transition-transform" :class="{ 'translate-x-full': !drop }" />
        </span>
      </button>
    </div>
    <div class="grid @min-[34rem]:grid-cols-[43%_1fr]">
      <div class="border-r border-(--d-line) px-4 py-3 @max-[34rem]:hidden">
        <DocsFigureSteps
          v-slot="{ item }"
          :items="stages"
          :current
          :last
          aria-label="Request stages"
          @select="inspect"
        >
          <span class="shrink-0 text-[13px]">{{ item.name }}</span>
          <span class="ml-auto truncate font-mono text-[11.5px] text-dimmed">{{ item.outcome }}</span>
        </DocsFigureSteps>
      </div>
      <label class="overflow-clip border-b border-(--d-line) px-4 pt-3 text-xs text-muted @min-[34rem]:hidden">
        <span class="flex h-5 items-center gap-2">
          <span class="font-mono tabular-nums">{{ current + 1 }}/{{ stages.length }}</span>
          <span class="text-highlighted">{{ stages[current]!.name }}</span>
          <span class="ml-auto font-mono">{{ stages[current]!.outcome }}</span>
        </span>
        <span class="relative mx-2 flex h-10 items-center justify-between rounded-(--d-r-md) has-focus-visible:outline-2 has-focus-visible:outline-(--d-signal-text)">
          <span class="absolute h-px w-full bg-(--d-rail)" />
          <span v-for="(_, i) in stages" :key="i" class="relative w-0">
            <span class="absolute size-1.5 -translate-1/2 rounded-full bg-(--d-rail)" :class="{ 'opacity-30': i > last }" />
          </span>
          <span class="absolute w-full motion-safe:transition-transform" :style="{ transform: `translateX(${100 * current / STAGE.drain}%)` }">
            <span class="absolute size-3 -translate-1/2 rounded-full bg-(--d-signal-text) ring-2 ring-(--d-raised)" />
          </span>
          <input
            type="range"
            min="0"
            :max="last"
            :value="current"
            aria-label="Request stage"
            :aria-valuetext="stages[current]!.name"
            class="absolute -left-2 h-full cursor-ew-resize opacity-0"
            :style="{ width: `calc(${100 * last / STAGE.drain}% + 16px)` }"
            @input="inspect(($event.target as HTMLInputElement).valueAsNumber)"
          >
        </span>
      </label>

      <div class="flex flex-col p-4" :aria-live="playing ? 'off' : 'polite'">
        <p class="mb-2 flex items-center gap-2 text-[13px] text-muted">
          {{ current < STAGE.build ? 'Context' : 'The event' }}
          <span class="font-mono text-xs tabular-nums @max-[34rem]:hidden">{{ current + 1 }}/{{ stages.length }}</span>
          <span class="ml-auto font-mono text-[11.5px]" :class="{ 'text-(--d-out-error)': dropped || exposed, 'text-(--d-out-ok)': masked }">{{ stages[current]!.state }}</span>
        </p>

        <div class="font-mono text-[12px]/6 motion-safe:transition-opacity" :class="{ 'opacity-45': dropped }">
          <p class="flex flex-wrap gap-x-2 text-highlighted">
            <span class="d-step text-(--d-out-key)" :data-on="current >= STAGE.build">INFO</span>
            <span>POST /api/checkout</span>
            <span class="d-step text-dimmed" :data-on="current >= STAGE.end"><span class="text-(--d-out-ok)">200</span> in 234ms</span>
          </p>
          <ul class="d-rail">
            <li class="d-step" :data-on="current >= STAGE.create" :data-lit="current === STAGE.create || undefined">
              <span class="block">
                <span class="text-(--d-out-key)">requestId:</span>
                <span class="ml-[1ch] text-default">4a8ff3a8</span>
              </span>
            </li>
            <li
              v-for="field in sets"
              :key="field.key"
              class="d-step"
              :data-on="current >= STAGE.accumulate"
              :data-lit="current === STAGE.accumulate || (current === (late ? STAGE.enrich : STAGE.redact) && field.key === 'user') || undefined"
            >
              <span class="flex flex-wrap gap-x-[1ch] text-default">
                <span class="text-(--d-out-key)">{{ field.key }}:</span>
                <span>{{ field.value }}</span>
                <span v-if="field.key === 'user'" class="d-stack">
                  <span class="d-xfade" :data-on="exposed || (!late && !masked)" :class="{ 'text-(--d-out-error)': exposed }">email={{ email.raw }}</span>
                  <span class="d-xfade" :data-on="masked">email=<span class="text-(--d-out-ok)">{{ email.masked }}</span></span>
                </span>
              </span>
            </li>
            <li class="d-step" :data-on="current >= STAGE.enrich" :data-lit="current === STAGE.enrich || undefined">
              <span class="block">
                <span class="text-(--d-out-key)">geo:</span>
                <span class="ml-[1ch] text-default">country=FR</span>
              </span>
            </li>
          </ul>
        </div>
        <div class="mt-auto pt-4">
          <div class="d-stack border-t border-(--d-line) pt-3 text-[13px]/5 text-pretty text-muted">
            <p class="d-xfade" :data-on="!drop && !late">
              <span class="block font-medium text-default">Masked at stage 9</span>
              The handler adds the email before redaction. The console and Axiom get the masked address.
            </p>
            <p class="d-xfade" :data-on="!drop && late">
              <span class="block font-medium text-(--d-out-error)">Unmasked at stage 10</span>
              The enricher adds the email after redaction. Mask it in the enricher or move it to log.set().
            </p>
            <p class="d-xfade" :data-on="drop">
              <span class="block font-medium text-default">Dropped at stage 7</span>
              No keep rule matched. At 0%, evlog stops before it builds the event. Nothing reaches the console or Axiom.
            </p>
          </div>
        </div>
      </div>
    </div>
  </DocsFigure>
</template>
