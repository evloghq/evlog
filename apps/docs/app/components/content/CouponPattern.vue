<script setup lang="ts">
/** One digit per checkout, in the order the events were written: 1 for eur, plus 2 with WELCOME10, plus 4 when refused. */
const events = [...'71007120100120011720702010001720010011001007100012210271070100100071122011100001117000022012107027010000711101210000021107100272010001110270001211200720000721111002710100121200070110712000100211010002'].map(Number)

const groups = [
  { name: 'usd, no coupon', keep: 0 },
  { name: 'eur, no coupon', keep: 1 },
  { name: 'usd, WELCOME10', keep: 2 },
  { name: 'eur, WELCOME10', keep: 7 },
].map(group => ({ ...group, total: events.filter(e => e === group.keep).length, refused: group.keep === 7 ? events.filter(e => e === 7).length : 0 }))

const grouped = ref(1)

const dots = computed(() => {
  const seen = [0, 0, 0, 0]
  return events.map((event, i) => {
    if (!grouped.value) return { x: 5 + (i % 40) * 20, y: 42 + Math.floor(i / 40) * 28, refused: event === 7 }
    const g = groups.findIndex(group => group.keep === event)
    const n = seen[g]!++
    return { x: 5 + g * 200 + (n % 10) * 17, y: 10 + Math.floor(n / 10) * 19, refused: event === 7 }
  })
})
</script>

<template>
  <DocsFigure
    data-section="coupon-pattern"
    caption="The same 200 checkouts as evlog events. Grouping needs the currency, the coupon and the status in the same place."
    still
  >
    <div class="flex flex-wrap items-center gap-x-6 gap-y-4 border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="grouped" :options="['As they arrived', 'By currency and coupon']" label="Order" />
      <p class="flex items-center gap-2 text-[13px] text-dimmed sm:ml-auto">
        <span class="size-2 rounded-full bg-(--d-out-error)" /> Refused, 21 of 200
      </p>
    </div>
    <div class="px-4 pt-6 pb-5 sm:px-5">
      <svg viewBox="0 0 800 196" class="block w-full" role="img" aria-label="200 checkouts. The 21 refused ones are all the euro checkouts that used WELCOME10.">
        <circle
          v-for="(dot, i) in dots"
          :key="i"
          r="5"
          class="dot"
          :data-refused="dot.refused || undefined"
          :style="{ transform: `translate(${dot.x}px, ${dot.y}px)`, transitionDelay: `${(i % 40) * 5}ms` }"
        />
      </svg>
      <dl class="mt-4 grid grid-cols-4 text-[12px]/5 transition-opacity duration-300 sm:text-[13px]/5" :class="grouped ? 'opacity-100' : 'opacity-0'" :aria-hidden="!grouped">
        <div v-for="group in groups" :key="group.name" class="pr-2">
          <dt class="text-muted">
            {{ group.name }}
          </dt>
          <dd class="tabular-nums" :class="group.refused ? 'text-(--d-out-error)' : 'text-dimmed'">
            {{ group.refused }} of {{ group.total }} refused
          </dd>
        </div>
      </dl>
    </div>
  </DocsFigure>
</template>

<style scoped>
.dot { fill: #55565e; transition: transform 700ms var(--d-ease), fill 300ms; }
.dot[data-refused] { fill: var(--d-out-error); }

@media (prefers-reduced-motion: reduce) {
  .dot { transition: none; }
}
</style>
