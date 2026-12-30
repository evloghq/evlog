<script setup lang="ts">
/** One digit per booking attempt, in the order the events were written: 1 for a declined card, 2 for the bug. */
const attempts = [...'000000000000100000000000000000100000000000000000010000000000000000100000000000000001000000000000001000000000000000001000002022020200222002000'].map(Number)

/** `paid` and `refused` are positions in `attempts`. */
const affected = [
  { name: 'customer18', day: 11, first: 'Pottery', paid: 16, second: 'Pilates', refused: 122 },
  { name: 'customer31', day: 11, first: 'Pilates', paid: 31, second: 'Life drawing', refused: 124 },
  { name: 'customer5', day: 16, first: 'Morning yoga', paid: 3, second: 'Pottery', refused: 125 },
  { name: 'customer44', day: 19, first: 'Morning yoga', paid: 43, second: 'Pottery', refused: 127 },
  { name: 'customer57', day: 18, first: 'Morning yoga', paid: 56, second: 'Pottery', refused: 129 },
  { name: 'customer70', day: 20, first: 'Life drawing', paid: 69, second: 'Morning yoga', refused: 132 },
  { name: 'customer83', day: 15, first: 'Pilates', paid: 82, second: 'Life drawing', refused: 133 },
  { name: 'customer96', day: 19, first: 'Pilates', paid: 95, second: 'Life drawing', refused: 134 },
  { name: 'customer109', day: 20, first: 'Morning yoga', paid: 108, second: 'Pottery', refused: 137 },
]

/** Lines 30 to 32 and 38 of the original log. The dots stand for the stack trace. */
const printed = ['New booking customer17@example.com', 'New booking customer18@example.com', 'Booking failed Error: Payment failed', '    ...', 'New booking customer19@example.com']

const recorded = ref(0)
const picked = ref(0)
const customer = computed(() => affected[picked.value]!)

function mark(i: number) {
  if (!attempts[i]) return recorded.value && i === customer.value.paid ? 'paid' : undefined
  if (!recorded.value) return 'failed'
  if (attempts[i] === 1) return 'declined'
  return i === customer.value.refused ? 'picked' : 'hit'
}
</script>

<template>
  <DocsFigure
    data-section="who-was-hit"
    caption="A day of bookings in our test studio. Each square is one attempt to book. The customers are simulated. The quote is from the agent."
    still
  >
    <div class="border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="recorded" :options="['What the app printed', 'One record per booking']" label="What the agent could read" />
    </div>

    <div class="px-4 pt-6 sm:px-5">
      <div class="keys" role="img" :aria-label="recorded ? '141 booking attempts. 9 failed because of the bug and 7 because the card was declined.' : '141 booking attempts. 16 failed, and nothing tells them apart.'">
        <span v-for="(_, i) in attempts" :key="i" class="key" :data-mark="mark(i)" />
      </div>
      <p class="mt-4 flex min-h-10 flex-wrap content-start gap-x-5 text-[13px]/5 text-muted sm:min-h-5">
        <span v-if="!recorded" class="legend" data-mark="failed">16 failed, all alike</span>
        <template v-else>
          <span class="legend" data-mark="hit">9 hit the bug</span>
          <span class="legend" data-mark="declined">7 cards declined</span>
          <span class="legend" data-mark="paid">Already paid, same customer</span>
        </template>
      </p>
    </div>

    <div class="grid px-4 pt-5 pb-5 sm:px-5">
      <div class="pane" :class="{ off: recorded }">
        <div class="font-mono text-[12.5px]/6 text-muted">
          <p v-for="line in printed" :key="line" class="whitespace-pre-wrap" :class="{ 'text-(--d-out-error)': line.startsWith('Booking failed') }">
            {{ line }}
          </p>
        </div>
        <p class="mt-5 text-[13px]/5 text-dimmed">
          The agent's answer
        </p>
        <p class="mt-1 max-w-[52ch] text-[15px]/6 text-highlighted">
          “I can't give you the list of customers to write to: the log never records who a failed payment belonged to.”
        </p>
      </div>

      <div class="pane" :class="{ off: !recorded }">
        <div class="row px-2 pb-1 text-[13px]/5 text-dimmed" aria-hidden="true">
          <span>Write to</span><span>Had paid for</span><span>Was refused</span>
        </div>
        <button
          v-for="(one, i) in affected"
          :key="one.name"
          type="button"
          class="row w-full px-2 py-1 text-left text-[13px]/5 text-muted"
          :aria-pressed="picked === i"
          :aria-label="`${one.name}: had paid for ${one.first}, was refused ${one.second}, both on December ${one.day}`"
          @click="picked = i"
          @focus="picked = i"
          @pointerenter="picked = i"
        >
          <span class="font-mono text-[12.5px]">{{ one.name }}</span><span>{{ one.first }}</span><span>{{ one.second }}</span>
        </button>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.keys { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); gap: 4px; }
.key { aspect-ratio: 1; border-radius: 22%; background: #1f2024; box-shadow: inset 0 1px 0 #3a3b41; transition: background-color 260ms, box-shadow 260ms; }

.key[data-mark='failed'], .legend[data-mark='failed']::before { background: var(--d-out-error); box-shadow: none; }
.key[data-mark='declined'], .legend[data-mark='declined']::before { background: #6b6c75; box-shadow: none; }
.key[data-mark='paid'], .legend[data-mark='paid']::before { background: var(--d-out-ok); box-shadow: none; }
.key[data-mark='hit'], .key[data-mark='picked'], .legend[data-mark='hit']::before { background: #eef2ff; box-shadow: none; }
.key[data-mark='picked'] { box-shadow: 0 0 14px 2px var(--d-signal-text); }

.legend { display: inline-flex; align-items: center; gap: 8px; }
.legend::before { content: ''; width: 9px; height: 9px; border-radius: 22%; }

.pane { grid-area: 1 / 1; min-width: 0; transition: opacity 220ms; }
.pane.off { visibility: hidden; opacity: 0; }

.row { display: grid; grid-template-columns: 11ch minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.row[aria-pressed='true'] { background: var(--d-raised-strong); color: var(--ui-text-highlighted); }
.row:focus-visible { outline: 1px solid var(--d-signal-text); }

@media (min-width: 640px) {
  .keys { grid-template-columns: repeat(36, minmax(0, 1fr)); gap: 5px; }
}

@media (prefers-reduced-motion: reduce) {
  .key, .pane { transition: none; }
}
</style>
