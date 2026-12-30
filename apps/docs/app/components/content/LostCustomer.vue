<script setup lang="ts">
/**
 * Lines 161 to 232 of the 829 written by 200 checkouts, 25 at a time (Express 5.3).
 * The failing checkout is usr_52: lines 163, 198, 229 and 230. The nearest user above the error is on line 226.
 */
const FIRST = 161
const LENGTH = 72
const own = [163, 198, 229, 230]
const wrong = 226

interface Line { at?: string, msg: string, fields: string, tone?: 'wrong' | 'error' | 'key' }
interface Way { lines: Line[], verdict: string, answer: string, right: boolean }

const ways: Way[] = [
  {
    lines: [
      { at: '34.443', msg: 'order placed', fields: 'payment.provider=stripe' },
      { at: '34.445', msg: 'user loaded', fields: 'user.id=usr_66 user.currency=eur', tone: 'wrong' },
      { at: '34.445', msg: 'cart loaded', fields: 'cart.id=cart_55 cart.total=1936' },
      { at: '34.448', msg: 'order placed', fields: 'payment.provider=stripe' },
      { at: '34.448', msg: 'coupon found', fields: 'coupon.currency=usd' },
      { at: '34.448', msg: 'checkout failed', fields: 'status=422 "Coupon rejected"', tone: 'error' },
    ],
    answer: 'usr_66',
    verdict: 'Wrong customer. The right one is 67 lines further up.',
    right: false,
  },
  {
    lines: [
      { at: '34.393', msg: 'user loaded', fields: 'user.id=usr_52 user.currency=eur', tone: 'key' },
      { at: '34.421', msg: 'cart loaded', fields: 'cart.id=cart_52 coupon=WELCOME10' },
      { at: '34.448', msg: 'coupon found', fields: 'coupon.currency=usd' },
      { at: '34.448', msg: 'checkout failed', fields: 'status=422 "Coupon rejected"', tone: 'error' },
    ],
    answer: 'usr_52',
    verdict: 'Right customer. You had to know which id to search for.',
    right: true,
  },
  {
    lines: [
      { msg: 'request', fields: 'POST /checkout/52 422 in 56ms', tone: 'error' },
      { msg: 'user', fields: 'id=usr_52 plan=free currency=eur', tone: 'key' },
      { msg: 'cart', fields: 'id=cart_52 total=17158 coupon=WELCOME10', tone: 'key' },
      { msg: 'coupon', fields: 'currency=usd', tone: 'key' },
      { msg: 'error', fields: '"Coupon rejected"', tone: 'key' },
      { msg: 'why', fields: '"WELCOME10 is priced in usd and the cart is in eur"', tone: 'key' },
    ],
    answer: 'usr_52',
    verdict: 'Right customer, and the reason, in one event.',
    right: true,
  },
]

const way = ref(0)
const shown = computed(() => ways[way.value]!)

function mark(line: number) {
  if (way.value === 0) return line === 230 ? 'error' : line === wrong ? 'wrong' : line > 224 && line < 230 ? 'read' : undefined
  if (way.value === 1) return own.includes(line) ? 'own' : undefined
  return line === 230 ? 'event' : undefined
}
</script>

<template>
  <DocsFigure
    data-section="lost-customer"
    caption="72 of the 829 lines the shop wrote, about 56 milliseconds of traffic. Each bar is one line. Try the three ways to find who was refused."
    still
  >
    <div class="border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="way" :options="['Read up from the error', 'Search by request id', 'Open the evlog event']" label="Way to search" />
    </div>

    <div class="px-4 pt-6 sm:px-5">
      <div class="strip" aria-hidden="true">
        <span v-for="n in LENGTH" :key="n" class="tick" :data-mark="mark(FIRST + n - 1)" />
      </div>
    </div>

    <div class="min-h-[19rem] px-4 sm:min-h-[12rem] py-5 font-mono text-[12.5px]/6 sm:px-5">
      <p v-for="(line, i) in shown.lines" :key="`${way}-${i}`" class="line flex gap-4" :data-tone="line.tone" :style="{ animationDelay: `${i * 35}ms` }">
        <span v-if="line.at" class="hidden text-dimmed sm:inline">{{ line.at }}</span>
        <span class="msg shrink-0" :class="line.at ? 'w-[15ch]' : 'w-[8ch]'">{{ line.msg }}</span>
        <span class="fields min-w-0">{{ line.fields }}</span>
      </p>
    </div>

    <p class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-(--d-line) px-4 py-4 text-[14px]/5 sm:px-5" aria-live="polite">
      <span class="font-mono text-[13px]" :class="shown.right ? 'text-(--d-out-ok)' : 'text-(--d-out-warn)'">{{ shown.answer }}</span>
      <span class="min-h-10 text-muted sm:min-h-0">{{ shown.verdict }}</span>
    </p>
  </DocsFigure>
</template>

<style scoped>
.strip { display: grid; grid-template-columns: repeat(72, minmax(0, 1fr)); align-items: end; height: 64px; }
.tick { justify-self: center; width: 2px; height: 26px; background: #3a3b41; transition: height 380ms var(--d-ease), background-color 260ms, box-shadow 260ms; }
.tick[data-mark='read'] { height: 34px; background: #8d8e96; }
.tick[data-mark='wrong'] { height: 64px; background: var(--d-out-warn); }
.tick[data-mark='error'] { height: 64px; background: var(--d-out-error); }
.tick[data-mark='own'] { height: 64px; background: #eef2ff; box-shadow: 0 0 12px var(--d-signal-text); }
.tick[data-mark='event'] { width: 5px; height: 64px; background: #eef2ff; box-shadow: 0 0 18px 2px var(--d-signal-text); }

.line { color: var(--ui-text-muted); animation: line-in 260ms var(--d-ease) both; }
.line[data-tone='wrong'] .fields { color: var(--d-out-warn); }
.line[data-tone='error'] .fields { color: var(--d-out-error); }
.line[data-tone='key'] .fields { color: var(--ui-text-highlighted); }
.line[data-tone='key'] .msg { color: var(--d-out-key); }

@keyframes line-in { from { opacity: 0; translate: 0 4px; } }

@media (prefers-reduced-motion: reduce) {
  .tick { transition: none; }
  .line { animation: none; }
}
</style>
