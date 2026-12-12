<script setup lang="ts">
interface Segment {
  from: number
  to: number
  label: string
  tone: 'neutral' | 'warn' | 'signal' | 'wait'
}

interface Lane {
  name: string
  segments: Segment[]
}

const SPAN = 800

const lanes: Lane[] = [
  { name: 'Request', segments: [{ from: 0, to: 234, label: '402 in 234ms', tone: 'neutral' }] },
  {
    name: 'Axiom',
    segments: [
      { from: 240, to: 330, label: '503', tone: 'warn' },
      { from: 330, to: 530, label: 'waits 200ms', tone: 'wait' },
      { from: 530, to: 610, label: '200, delivered', tone: 'signal' },
    ],
  },
]

const ticks = [0, 200, 400, 600]

// Figure time runs slower than real time so the retry can be followed.
const SCALE = 2
const START = 200

const t = ref(0)
let frame = 0

function stop() {
  cancelAnimationFrame(frame)
  frame = 0
}

// The clock advances every animation frame, so the bars grow at the display's rate.
function play() {
  stop()
  const begin = performance.now()
  const tick = (now: number) => {
    t.value = Math.min(SPAN, (now - begin) / (SCALE * FIGURE_PACE))
    frame = t.value < SPAN ? requestAnimationFrame(tick) : 0
  }
  frame = requestAnimationFrame(tick)
}

const { root, finished, still, playing, paused, duration, replay, stop: stopFigure, togglePlay } = useFigure({
  steps: [
    { at: START, run: play },
    // Holds the figure's end, and its progress line, until the clock has run.
    { at: START + SPAN * SCALE, run: () => {} },
  ],
  reset: () => {
    stop()
    t.value = 0
  },
  settle: () => {
    stop()
    t.value = SPAN
  },
})

function scrub(ms: number) {
  stop()
  stopFigure()
  t.value = Math.max(0, Math.min(SPAN, ms))
}

onBeforeUnmount(stop)

function pct(ms: number) {
  return `${(ms / SPAN) * 100}%`
}

function progress(segment: Segment) {
  return Math.max(0, Math.min(1, (t.value - segment.from) / (segment.to - segment.from)))
}

const TONES = {
  neutral: 'bg-(--ui-text-dimmed)',
  warn: 'bg-(--d-warn)',
  signal: 'bg-(--d-signal)',
  wait: '',
}

const responded = computed(() => t.value >= 234)
const stageSummary = computed(() => {
  if (t.value < 234) return 'Request in flight'
  if (t.value < 240) return 'Response sent (402)'
  if (t.value < 330) return 'Attempt 1 → 503'
  if (t.value < 530) return 'Backoff wait (200ms)'
  if (t.value < 610) return 'Attempt 2 → Axiom'
  return 'Delivered (200)'
})
</script>

<template>
  <DocsFigure
    ref="root"
    data-section="drain-timeline"
    caption="Drag along the clock to inspect the request and drain retry. The response leaves at 234ms; Axiom gets a 503, waits 200ms, and delivers on the second attempt."
    :finished
    :still
    :playing
    :paused
    :progress="playing ? undefined : t / SPAN"
    :duration
    @replay="replay"
    @toggle="togglePlay"
  >
    <div class="flex items-center justify-between border-b border-(--d-line) px-4 py-2 text-[12px] text-muted sm:px-5">
      <span class="font-medium text-default">{{ stageSummary }}</span>
      <span class="font-mono text-[11.5px] text-dimmed tabular-nums">{{ Math.round(t) }}ms / {{ SPAN }}ms</span>
    </div>
    <div class="overflow-x-auto overflow-y-hidden px-5 pt-4 pb-4 sm:px-6">
      <div class="min-w-[32rem] pl-20">
        <div class="relative h-5">
          <span
            class="d-step absolute top-0 -translate-x-1/2 text-[12px] whitespace-nowrap text-dimmed"
            :data-on="responded"
            :style="{ left: pct(234) }"
          >Response sent</span>
        </div>

        <div class="relative">
          <div class="pointer-events-none absolute inset-0" aria-hidden="true">
            <span
              v-for="tick in ticks"
              :key="tick"
              class="absolute inset-y-0 w-px bg-(--d-line)"
              :style="{ left: pct(tick) }"
            />
            <span
              class="absolute inset-y-0 w-px border-l border-dashed border-(--ui-text-dimmed) transition-opacity duration-300"
              :class="responded ? 'opacity-60' : 'opacity-0'"
              :style="{ left: pct(234) }"
            />
            <span
              class="absolute inset-y-0 w-px bg-(--d-signal-text) transition-opacity duration-150"
              :class="t > 0 && t < SPAN ? 'opacity-85' : 'opacity-0'"
              :style="{ left: pct(Math.min(t, SPAN)) }"
            />
          </div>

          <div v-for="lane in lanes" :key="lane.name" class="relative h-14">
            <span class="absolute top-[13px] -left-20 text-[13px] text-dimmed">{{ lane.name }}</span>

            <template v-for="segment in lane.segments" :key="segment.label">
              <span
                v-if="segment.tone === 'wait'"
                class="absolute top-[21px] h-px origin-left border-t border-dashed border-(--ui-text-dimmed)"
                :style="{ left: pct(segment.from), width: pct(segment.to - segment.from), transform: `scaleX(${progress(segment)})` }"
              />
              <span
                v-else
                class="absolute top-[16px] h-[11px] origin-left rounded-[4px]"
                :class="TONES[segment.tone]"
                :style="{ left: pct(segment.from), width: pct(segment.to - segment.from), transform: `scaleX(${progress(segment)})` }"
              />
              <span
                class="d-step absolute top-[32px] text-[12.5px] whitespace-nowrap"
                :class="[
                  segment.tone === 'signal' ? 'text-highlighted' : segment.tone === 'warn' ? 'text-(--d-warn)' : 'text-dimmed',
                  segment.tone === 'wait' ? '-translate-x-1/2' : '',
                ]"
                :data-on="progress(segment) >= 1"
                :style="{ left: pct(segment.tone === 'wait' ? (segment.from + segment.to) / 2 : segment.from) }"
              >
                {{ segment.label }}
              </span>
            </template>
          </div>

          <!-- Direct timeline scrubber overlaid on the tracks. -->
          <input
            type="range"
            min="0"
            :max="SPAN"
            :value="Math.round(t)"
            aria-label="Scrub drain timeline in milliseconds"
            :aria-valuetext="`${Math.round(t)}ms: ${stageSummary}`"
            class="absolute inset-0 z-10 size-full cursor-ew-resize opacity-0"
            @input="scrub(($event.target as HTMLInputElement).valueAsNumber)"
          >
        </div>

        <div class="relative mt-2.5 h-5 text-[12px] text-dimmed tabular-nums">
          <span
            v-for="tick in ticks"
            :key="tick"
            class="absolute -translate-x-1/2 first:translate-x-0"
            :style="{ left: pct(tick) }"
          >
            {{ tick === 0 ? '0' : `${tick}ms` }}
          </span>
        </div>
      </div>
    </div>
  </DocsFigure>
</template>
