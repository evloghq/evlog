<script setup lang="ts">
/** Dollars per user for one simulated day: 592 AI calls from 60 users, $3 and $15 per million tokens on the large model. */
const users = [9.925, 0.454, 0.402, 0.319, 0.31, 0.309, 0.286, 0.263, 0.259, 0.233, 0.232, 0.22, 0.212, 0.211, 0.189, 0.186, 0.183, 0.181, 0.18, 0.179, 0.178, 0.176, 0.175, 0.167, 0.166, 0.162, 0.161, 0.153, 0.151, 0.149, 0.142, 0.142, 0.133, 0.133, 0.126, 0.124, 0.108, 0.106, 0.102, 0.099, 0.098, 0.097, 0.088, 0.086, 0.083, 0.079, 0.072, 0.07, 0.065, 0.054, 0.054, 0.052, 0.051, 0.04, 0.028, 0.02, 0.018, 0.013, 0.013, 0.009]

interface Slice { name: string, calls: number, dollars: number, lit?: boolean }

const views: { slices: Slice[], says: string }[] = [
  {
    slices: [{ name: 'Large model', calls: 476, dollars: 18.62 }, { name: 'Small model', calls: 116, dollars: 0.06 }],
    says: 'The large model costs more. You knew that when you picked it.',
  },
  {
    slices: [{ name: 'Chat', calls: 378, dollars: 16.65 }, { name: 'Summaries', calls: 98, dollars: 1.96 }, { name: 'Titles', calls: 116, dollars: 0.06 }],
    says: 'The chat costs the most. It is also why people open the app.',
  },
  {
    slices: [{ name: 'user_27', calls: 42, dollars: 9.93, lit: true }, { name: 'The 59 others, together', calls: 550, dollars: 8.76 }],
    says: 'One user made 7% of the calls and 53% of the bill, on the free plan.',
  },
]

const by = ref(0)
const view = computed(() => views[by.value]!)
const blocks = computed(() => by.value === 2 ? users.map((dollars, i) => ({ dollars, lit: i === 0 })) : view.value.slices)
</script>

<template>
  <DocsFigure
    data-section="bill-split"
    caption="One simulated day in our test app: 592 AI calls from 60 users. The width of a block is its share of the bill. Amounts are rounded to the cent."
    still
  >
    <div class="flex flex-wrap items-center gap-x-6 gap-y-4 border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="by" :options="['By model', 'By feature', 'By user']" label="Split the bill" />
      <p class="text-[13.5px]/5 text-muted sm:ml-auto">
        <span class="text-[22px]/6 tracking-tight text-highlighted tabular-nums">$18.68</span> for the day
      </p>
    </div>

    <div class="px-4 pt-6 pb-5 sm:px-5">
      <div :key="by" class="bill" aria-hidden="true">
        <span v-for="(block, i) in blocks" :key="i" class="block" :data-lit="block.lit" :style="{ flexGrow: block.dollars }" />
      </div>

      <div class="mt-5 min-h-[7.5rem] text-[14px]/6">
        <div class="row text-[13px] text-dimmed" aria-hidden="true">
          <span /><span>Calls</span><span>Cost</span>
        </div>
        <p v-for="slice in view.slices" :key="slice.name" class="row" :class="slice.lit ? 'text-highlighted' : 'text-muted'">
          <span>{{ slice.name }}</span>
          <span class="tabular-nums">{{ slice.calls }}<span class="sr-only"> calls</span></span>
          <span class="tabular-nums">${{ slice.dollars.toFixed(2) }}</span>
        </p>
      </div>

      <p class="mt-2 min-h-12 max-w-[52ch] text-[15px]/6 text-pretty text-highlighted sm:min-h-6" aria-live="polite">
        {{ view.says }}
      </p>
    </div>
  </DocsFigure>
</template>

<style scoped>
.bill { display: flex; height: 88px; animation: split 260ms var(--d-ease); }
.block { min-width: 0; flex-basis: 0; background: #2a2b31; box-shadow: inset -1px 0 0 var(--d-raised), inset 0 1px 0 #44454d; }
.block[data-lit='true'] { background: #eef2ff; box-shadow: 0 0 18px 1px rgb(107 140 255 / .55); }
.row { display: grid; grid-template-columns: minmax(0, 1fr) 4.5rem 4.5rem; gap: 12px; }
.row > :not(:first-child) { text-align: right; }

@keyframes split {
  from { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .bill { animation: none; }
}
</style>
