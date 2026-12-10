<script setup lang="ts">
const { caption = 'Forty events per level, sampled with the rates above. Blue cells are kept. error is not listed in rates, so every error is kept.' } = defineProps<{
  /** What the figure shows, for a page whose rates differ from the default example. */
  caption?: string
}>()

interface Level {
  name: string
  rate: number
}

const COUNT = 40

const levels: Level[] = [
  { name: 'info', rate: 10 },
  { name: 'warn', rate: 50 },
  { name: 'debug', rate: 0 },
  { name: 'error', rate: 100 },
]

// A fixed draw per level, so the figure keeps exactly `rate`% and looks the same on every visit.
function draw(seed: number, rate: number) {
  const target = Math.round((rate / 100) * COUNT)
  const order = Array.from({ length: COUNT }, (_, i) => i)
    .map(i => ({ i, r: Math.abs(Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1 }))
    .sort((a, b) => a.r - b.r)
  const kept = new Set(order.slice(0, target).map(({ i }) => i))
  return Array.from({ length: COUNT }, (_, i) => kept.has(i))
}

const draws = levels.map((level, i) => draw(i + 3, level.rate))

const evaluated = ref(0)
const sweeping = ref(false)
// How late the sweep starts on the sequencer's clock, so a stalled frame shifts the cells as far as the counters.
const lag = ref(0)
let playedAt = 0

// The sequencer's clock starts at the first frame after playback begins or restarts; this callback runs in that same frame.
function markStart() {
  requestAnimationFrame((t) => {
    playedAt = t
  })
}

const CELL = 28
const cellAt = (i: number) => 200 + i * CELL

// The cells fill through CSS transition delays from one state change, so the sweep costs the page nothing per cell.
const { root, finished, still, playing, duration, replay } = useFigure({
  steps: [
    { at: 0, run: () => {
      lag.value = performance.now() - playedAt
      sweeping.value = true
    } },
    ...Array.from({ length: COUNT }, (_, i) => ({ at: cellAt(i), run: () => {
      evaluated.value = i + 1
    } })),
  ],
  reset: () => {
    evaluated.value = 0
    sweeping.value = false
    markStart()
  },
  settle: () => {
    evaluated.value = COUNT
    sweeping.value = true
  },
})

watch(playing, (on) => {
  if (on) markStart()
}, { flush: 'sync' })

function kept(row: number) {
  return draws[row]!.slice(0, evaluated.value).filter(Boolean).length
}

</script>

<template>
  <DocsFigure
    ref="root"
    :caption
    :finished
    :still
    :playing
    :duration
    @replay="replay"
  >
    <div class="flex flex-col gap-5 p-5 sm:p-6">
      <div
        v-for="(level, row) in levels"
        :key="level.name"
        class="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 sm:grid-cols-[5rem_minmax(0,1fr)_6.5rem]"
      >
        <div class="font-mono text-[12.5px]">
          <span class="text-highlighted">{{ level.name }}</span>
          <span class="ml-2 text-dimmed tabular-nums">{{ level.rate }}%</span>
        </div>

        <div class="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px] sm:grid-cols-[repeat(40,minmax(0,1fr))]">
          <span
            v-for="i in COUNT"
            :key="i"
            class="relative aspect-square max-w-2.5 rounded-[2px] ring-1 ring-(--d-line) ring-inset"
          >
            <span
              class="plinko-fill absolute inset-0 rounded-[2px]"
              :class="draws[row]![i - 1] ? 'bg-(--d-signal)' : 'bg-(--d-raised-strong)'"
              :data-on="sweeping"
              :style="{ '--delay': `${cellAt(i - 1) * FIGURE_PACE - lag}ms` }"
            />
          </span>
        </div>

        <p class="col-start-2 text-[12.5px] text-dimmed tabular-nums sm:col-start-3 sm:text-right">
          <span class="text-default">{{ kept(row) }}</span> of {{ COUNT }} kept
        </p>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.plinko-fill {
  opacity: 0;
}

.plinko-fill[data-on='true'] {
  opacity: 1;
  transition: opacity 200ms ease var(--delay);
}

@media (prefers-reduced-motion: reduce) {
  .plinko-fill[data-on='true'] {
    transition: none;
  }
}
</style>
