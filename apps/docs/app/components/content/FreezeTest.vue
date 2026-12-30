<script setup lang="ts">
/**
 * Logs that arrived out of 100, with the process frozen once the response was out and `waitUntil` had settled.
 * Local Node.js processes, a collector 40 ms away. `quiet` serves one visit per process, `busy` ten visits five seconds apart.
 */
const ways = [
  { name: 'fetch, not awaited', quiet: 0, busy: 100, ms: 41 },
  { name: 'Batched on a 5 s timer', quiet: 0, busy: 80, ms: 15 },
  { name: 'await fetch', quiet: 100, busy: 100, ms: 182 },
  { name: 'waitUntil(fetch)', quiet: 100, busy: 100, ms: 22 },
  { name: 'evlog pipeline', quiet: 100, busy: 100, ms: 42, evlog: true },
]
const traffic = ref(0)
</script>

<template>
  <DocsFigure
    data-section="freeze-test"
    caption="A local simulation with a small Hono server, not a measurement of Vercel. Response times are medians for the quiet route."
    still
  >
    <div class="border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="traffic" :options="['Quiet route', 'Busy route']" label="Traffic" />
      <p class="mt-3 text-[13.5px]/5 text-muted">
        {{ traffic ? 'Ten visits per process. Nearly everything looks fine.' : 'One visit per process. This is where logs disappear.' }}
      </p>
    </div>
    <div class="grid gap-y-5 px-4 py-6 sm:px-5">
      <div v-for="way in ways" :key="way.name" class="grid items-center gap-x-5 gap-y-2 sm:grid-cols-[11.5rem_minmax(0,1fr)_8.5rem]">
        <p class="flex justify-between gap-4 text-[13.5px]/5" :class="way.evlog ? 'text-highlighted' : 'text-muted'">
          {{ way.name }}
          <span class="text-dimmed tabular-nums sm:hidden">{{ traffic ? way.busy : way.quiet }} of 100</span>
        </p>
        <div class="bars" :data-evlog="way.evlog" aria-hidden="true">
          <span v-for="n in 50" :key="n" :data-on="n * 2 <= (traffic ? way.busy : way.quiet)" :style="{ transitionDelay: `${n * 7}ms` }" />
        </div>
        <p class="hidden text-right text-[13px]/5 text-dimmed tabular-nums sm:block">
          <span class="text-default">{{ traffic ? way.busy : way.quiet }}</span> of 100<span :class="traffic ? 'invisible' : ''">, {{ way.ms }} ms</span>
        </p>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.bars { display: grid; grid-template-columns: repeat(50, minmax(0, 1fr)); gap: 2px; height: 20px; }
.bars span { background: #202126; transition: background-color 200ms, box-shadow 200ms; }
.bars [data-on='true'] { background: #8d8e96; }
.bars[data-evlog] [data-on='true'] { background: #eef2ff; box-shadow: 0 0 8px rgb(107 140 255 / .5); }

@media (prefers-reduced-motion: reduce) {
  .bars span { transition: none; }
}
</style>
