<script setup lang="ts">
import { useDocumentVisibility, useElementVisibility, useIntervalFn, usePreferredReducedMotion } from '@vueuse/core'
import { spaces } from '~/utils/landing/dom'

// n counts the sampled-out requests before each event that reaches the drain.
const SENT = [
  { n: 8, m: 'GET', p: '/api/products', s: 200, d: '24 ms', k: 'info: 10' },
  { n: 3, m: 'POST', p: '/api/tickets', s: 200, d: '1.84 s', k: 'duration: 1000' },
  { n: 9, m: 'GET', p: '/api/cart', s: 200, d: '11 ms', k: 'info: 10' },
  { n: 5, m: 'POST', p: '/api/tickets', s: 502, d: '212 ms', k: 'status: 400' },
  { n: 7, m: 'GET', p: '/api/search', s: 200, d: '46 ms', k: 'info: 10' },
  { n: 6, m: 'POST', p: '/api/cart/items', s: 200, d: '33 ms', k: 'info: 10' },
  { n: 5, m: 'GET', p: '/api/session', s: 200, d: '8 ms', k: 'info: 10' },
  { n: 10, m: 'GET', p: '/api/search', s: 200, d: '1.26 s', k: 'duration: 1000' },
  { n: 6, m: 'POST', p: '/api/tickets', s: 200, d: '192 ms', k: 'info: 10' },
  { n: 8, m: 'GET', p: '/api/orders', s: 200, d: '59 ms', k: 'info: 10' },
  { n: 7, m: 'GET', p: '/api/tracking', s: 200, d: '182 ms', k: 'info: 10' },
  { n: 4, m: 'GET', p: '/api/products', s: 200, d: '17 ms', k: 'info: 10' },
  { n: 9, m: 'GET', p: '/api/stock', s: 200, d: '36 ms', k: 'info: 10' },
  { n: 8, m: 'POST', p: '/api/cart/items', s: 200, d: '41 ms', k: 'info: 10' },
  { n: 7, m: 'POST', p: '/api/tickets', s: 403, d: '47 ms', k: 'status: 400' },
  { n: 0, m: 'POST', p: '/api/assistant', s: 200, d: '864 ms', k: 'silent-failure' },
]
const traffic = SENT.flatMap(r => [...Array<null>(r.n).fill(null), r])
const rules = [...new Set(SENT.map(r => r.k))]
const windowSize = 100
const replyTime = Date.UTC(2026, 0, 1, 14, 2, 12, 517)
const stepMs = 333
const cursor = ref(traffic.length - 1)
const paused = ref(false)
const panel = useTemplateRef<HTMLElement>('panel')
const visible = useElementVisibility(panel)
const page = useDocumentVisibility()
const motion = usePreferredReducedMotion()
const { pause, resume } = useIntervalFn(() => cursor.value++, stepMs, { immediate: false })
watch([visible, page, motion, paused], () => {
  if (visible.value && page.value === 'visible' && motion.value !== 'reduce' && !paused.value) resume()
  else pause()
})

const time = (id: number) => new Date(replyTime + (id - traffic.length + 1) * stepMs).toISOString().slice(11, 23)
const recent = computed(() => {
  const sent = []
  let kept = ''
  let dropped = ''
  // Draw one extra tick as it leaves the left edge, outside the count.
  for (let i = 0; i <= windowSize; i++) {
    const id = cursor.value - i
    const event = traffic[id % traffic.length]
    const x = windowSize - i - 0.5
    if (event) {
      kept += `M${x} 32v-30`
      if (i < windowSize) sent.push({ ...event, id, t: time(id) })
    } else {
      dropped += `M${x} 32v-10`
    }
  }
  return { sent, kept, dropped }
})
const sent = computed(() => recent.value.sent)
const lineBytes = 736
const eventBytes = 322
const bytes = computed(() => [
  { name: '4 log lines each', value: windowSize * lineBytes },
  { name: '1 wide event each', value: windowSize * eventBytes },
  { name: 'Events sent', value: sent.value.length * eventBytes, focal: true },
])
const number = new Intl.NumberFormat('en-US')
</script>

<template>
  <section id="sampling" class="sec" data-section="landing-sampling">
    <div class="wrap">
      <div class="g12 sh">
        <LandingTopic topic="sampling" />
        <h2>Which logs are worth keeping?</h2>
        <p class="lede story">
          The chat looked successful. Sampling just 10% of replies could lose the evidence. Tell evlog to keep errors, slow requests and replies that Signals flagged, then sample the rest.
        </p>
        <p class="lede technical">
          evlog’s status rule keeps the 403. The chat returned 200 in 864&nbsp;ms, under your one-second cutoff. The <a href="#signals"><code>silent-failure</code> signal</a> keeps that event despite the 10% sample rate.
        </p>
      </div>

      <div class="fig">
        <div ref="panel" class="panel r-panel lifted">
          <div class="p-head">
            <span class="tn">shop</span>
            <span class="env">Sample traffic</span>
            <span class="range">{{ time(cursor).slice(0, 8) }} UTC</span>
            <button class="playback" type="button" :aria-label="paused ? 'Resume stream' : 'Pause stream'" @click="paused = !paused">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <path :d="paused ? 'M2 1L11 6L2 11Z' : 'M2 1h3v10H2zM7 1h3v10H7z'" />
              </svg>
              {{ paused ? 'Resume' : 'Pause' }}
            </button>
          </div>
          <div class="timeline">
            <p class="result-line">
              <strong>{{ sent.length }} kept</strong> · {{ windowSize - sent.length }} skipped
              <span class="progress">Last {{ windowSize }} requests</span>
            </p>
            <svg class="ticks" :viewBox="`0 0 ${windowSize} 32`" preserveAspectRatio="none" aria-hidden="true">
              <g :key="cursor" :style="{ animationDuration: `${stepMs}ms` }">
                <path :d="recent.dropped" vector-effect="non-scaling-stroke" />
                <path class="sent" :d="recent.kept" vector-effect="non-scaling-stroke" />
              </g>
            </svg>
          </div>
          <div class="p-body">
            <div class="stream" role="table" aria-label="Latest eight events sent">
              <div class="cols" role="row">
                <span class="t" role="columnheader">Time</span><span role="columnheader">Latest events</span><span class="r" role="columnheader">Status</span><span class="r" role="columnheader">Duration</span><span class="by r" role="columnheader">Sent by</span>
              </div>
              <TransitionGroup name="arrival" tag="div" class="rows" role="rowgroup">
                <div v-for="(r, i) in sent.slice(0, 8)" :key="r.id" class="rq" :class="{ active: i === 0 }" role="row">
                  <span class="t" role="cell">{{ r.t }}</span>
                  <span role="cell"><span class="m">{{ r.m }}</span> <span class="p">{{ r.p }}</span></span>
                  <span class="s r" role="cell" :class="{ err: r.s >= 400 }">{{ r.s }}</span>
                  <span class="d r" role="cell">{{ r.d }}</span>
                  <span class="by" role="cell" :data-focal="i === 0 ? '' : undefined"><span class="chip">{{ r.k }}</span></span>
                </div>
              </TransitionGroup>
            </div>
            <aside class="sum technical" aria-label="What was sent">
              <div>
                <h3>Sent by</h3>
                <ul class="by-list">
                  <li v-for="rule in rules" :key="rule" :class="{ active: rule === sent[0]?.k }">
                    <span class="chip">{{ rule }}</span><span class="c">{{ sent.filter(r => r.k === rule).length }}</span>
                  </li>
                </ul>
              </div>
              <div>
                <h3>Bytes for {{ windowSize }} requests</h3>
                <ul class="bytes">
                  <li v-for="bar in bytes" :key="bar.name" :class="{ on: bar.focal }">
                    <span class="n">{{ bar.name }}</span>
                    <span class="v" :data-focal="bar.focal ? '' : undefined">{{ number.format(bar.value) }} B</span>
                    <span class="bar"><i :style="{ transform: `scaleX(${bar.value / (windowSize * lineBytes)})` }" /></span>
                  </li>
                </ul>
                <p class="cap">
                  Estimates use the <NuxtLink to="/reference/cost" prefetch-on="interaction">
                    checkout benchmark
                  </NuxtLink> sizes: {{ lineBytes }} B for four lines, {{ eventBytes }} B for one event.
                </p>
              </div>
            </aside>
          </div>
        </div>

        <figure class="card pop" aria-label="evlog.config.ts: head sampling at 10 % of info, keep rules on status and duration, and the silent-failure signal">
          <figcaption class="r-cardh">
            evlog.config.ts
          </figcaption>
          <pre><span class="l"><span class="kw">export default</span> <span class="fn">defineEvlog</span><span class="pn">({</span></span><span class="l">  sampling<span class="pn">: {</span><span class="sp">{{ spaces(1) }}</span><span class="it"><span class="ind">{{ spaces(4) }}</span><span data-focal>rates</span><span class="pn">: {</span> info<span class="pn">:</span> <span class="nm" data-focal>10</span> <span class="pn">},</span></span><span class="sp">{{ spaces(1) }}</span><span class="it"><span class="ind">{{ spaces(4) }}</span><span data-focal>keep</span><span class="pn">: [</span></span><span class="it"><span class="ind">{{ spaces(6) }}</span><span class="pn">{</span> status<span class="pn">:</span> <span class="nm" data-focal>400</span> <span class="pn">},</span></span><span class="sp">{{ spaces(1) }}</span><span class="it"><span class="ind">{{ spaces(6) }}</span><span class="pn">{</span> duration<span class="pn">:</span> <span class="nm" data-focal>1000</span> <span class="pn">}</span><span class="ph pn">,</span></span><span class="it"><span class="ind">{{ spaces(4) }}</span><span class="pn">]</span><span class="ph pn">,</span></span><span class="sp">{{ spaces(1) }}</span><span class="it"><span class="ind">{{ spaces(2) }}</span><span class="pn">},</span></span></span><span class="l">  plugins<span class="pn">: [</span><span class="it"><span class="ind">{{ spaces(4) }}</span><span class="fn" data-focal>createSignals</span><span class="pn">({</span></span><span class="sp">{{ spaces(1) }}</span><span class="it"><span class="ind">{{ spaces(6) }}</span>signals<span class="pn">: [</span>silentFailure<span class="pn">]</span><span class="ph pn">,</span></span><span class="sp">{{ spaces(1) }}</span><span class="it"><span class="ind">{{ spaces(4) }}</span><span class="pn">})</span><span class="ph pn">,</span></span><span class="it"><span class="ind">{{ spaces(2) }}</span><span class="pn">],</span></span></span><span class="l"><span class="pn">})</span></span></pre>
        </figure>
      </div>
    </div>
  </section>
</template>

<style>
@keyframes sampling-tick { from { transform: translateX(1%); } }

.lp #sampling {
  /* the card overlaps the stream's foot by --over and hangs the rest of its height under the panel */
  .fig { --card-h: 152px; --over: var(--sp32); padding-bottom: calc(var(--card-h) - var(--over)); }

  .panel { position: relative; border: 0; box-shadow: var(--shadow-panel); }
  .p-head { display: flex; align-items: center; gap: var(--sp12); height: 48px; padding: 0 var(--sp16) 0 var(--sp24); box-shadow: inset 0 calc(-1 * var(--hair)) var(--edge); }
  .p-head .tn { font: 500 14px/20px var(--sans); color: var(--fg); }
  .p-head .env, .range { font: var(--t-code); color: var(--fg-3); }
  .range { margin-left: auto; }
  .playback { display: flex; align-items: center; justify-content: center; gap: var(--sp8); width: 84px; height: 28px; box-shadow: inset 0 0 0 var(--hair) var(--edge); color: var(--fg-2); font: var(--t-code); }
  .playback:hover { background: var(--wash); color: var(--ink-blue); }
  .timeline { padding: var(--sp24); border-bottom: var(--hair) solid var(--edge); }
  .timeline .result-line { display: flex; gap: var(--sp8); align-items: baseline; font: var(--t-body); color: var(--fg-2); font-variant-numeric: tabular-nums; letter-spacing: -.015em; }
  .progress { margin-left: auto; font: var(--t-code); letter-spacing: normal; color: var(--fg-2); }
  .ticks { display: block; width: 100%; height: 32px; margin-top: var(--sp16); overflow: hidden; stroke: var(--fg-3); stroke-width: 1px; }
  .ticks g { animation: sampling-tick linear; }
  .ticks .sent { stroke: var(--ink-blue); stroke-width: 1.5px; }
  .p-body { display: grid; grid-template-columns: minmax(0, 1fr) 352px; }

  /* ── the stream ── */
  .stream { --tcols: 96px minmax(0, 1fr) 56px 72px 168px; min-width: 0; padding-bottom: var(--sp8); font: var(--t-code); }
  .cols, .rq { display: grid; grid-template-columns: var(--tcols); column-gap: var(--sp16); align-items: center; padding: 0 var(--sp16) 0 var(--sp24); white-space: nowrap; }
  .cols { height: 32px; color: var(--fg-3); box-shadow: inset 0 calc(-1 * var(--hair)) var(--edge); margin-bottom: var(--sp4); }
  .cols .r, .rq .r { text-align: right; }
  .rows { position: relative; overflow: hidden; }
  .rq { height: 44px; box-shadow: inset 0 calc(-1 * var(--hair)) var(--rule); }
  .arrival-move, .arrival-enter-active, .arrival-leave-active { transition: transform .36s var(--ease), opacity .28s; }
  .arrival-enter-from { transform: translateY(-100%); opacity: 0; }
  .arrival-leave-active { position: absolute; inset: auto 0 0; }
  .arrival-leave-to { transform: translateY(100%); opacity: 0; }
  .rq .t { color: var(--fg-3); }
  .rq .m { color: var(--fg-3); }
  .rq .p { color: var(--fg-2); }
  .rq .s, .rq .d { color: var(--fg-2); }
  .rq .s.err { color: var(--diff-del-fg); }
  .rq .by { justify-self: end; }
  /* the reason a request was sent, written as the config key that sent it */
  .chip { color: var(--fg-2); }
  .rq.active { background: linear-gradient(90deg, var(--wash), transparent); box-shadow: inset 1px 0 var(--bar-blue); }
  .rq.active .p, .active .chip, .by-list .active .c, .cap a { color: var(--ink-blue); }

  /* ── what was sent and what it weighs ── */
  .sum { display: flex; flex-direction: column; gap: var(--sp24); padding: var(--sp24); box-shadow: inset var(--hair) 0 var(--edge); }
  .sum h3 { font: 500 14px/20px var(--sans); letter-spacing: 0; color: var(--fg); }
  .by-list { list-style: none; margin-top: var(--sp8); font: var(--t-code); }
  .by-list li { display: flex; align-items: center; justify-content: space-between; height: 32px; }
  .by-list .c { color: var(--fg); }
  .bytes { list-style: none; margin-top: var(--sp8); font: var(--t-code); }
  .bytes li { display: grid; grid-template-columns: minmax(0, 1fr) auto; row-gap: var(--sp8); padding: var(--sp8) 0; }
  .bytes .n { color: var(--fg-2); }
  .bytes .v { color: var(--fg); text-align: right; }
  .bytes .bar { grid-column: 1 / -1; position: relative; height: 2px; background: var(--rule-2); }
  .bytes .bar i { position: absolute; inset: 0; background: var(--line); transform-origin: left; transition: transform .16s linear; }
  .bytes .on .n, .bytes .on .v { color: var(--ink-blue); }
  .bytes .on .bar i { background: var(--bar-blue); }
  .cap { margin-top: var(--sp8); font: var(--t-code); color: var(--fg-3); }

  /* the config that sent them: evlog.config.ts, over the stream's foot */
  .card { position: absolute; left: var(--sp24); bottom: 0; width: 624px; height: var(--card-h); --fg-3: var(--fg-3-lift); }
  .card pre { padding: var(--sp16); font: var(--t-code); color: var(--syn-key); white-space: pre; }
  .card pre .l { display: block; min-height: 20px; }
  .card .kw { color: var(--syn-kw); }
  .card .fn { color: var(--syn-fn); }
  .card .pn { color: var(--fg-3); }
  .card .nm { color: var(--fg); }
  .card .ind, .card .ph { display: none; }

  @media (prefers-reduced-motion: reduce) {
    .playback { display: none; }
  }
  @media (max-width: 1100px) {
    .p-body { grid-template-columns: minmax(0, 1fr) 288px; }
    .stream { --tcols: minmax(0, 1fr) 48px 72px 132px; }
    .cols .t, .rq .t { display: none; }
  }
  @media (min-width: 861px) and (max-width: 1024px) {
    .fig { --over: 0px; padding-bottom: calc(var(--card-h) + var(--sp16)); }
    .card { width: 100%; left: 0; }
  }
  /* phone: the stream, then the counts; a row breaks under its request; the card overlaps the panel's foot */
  @media (max-width: 860px) {
    .fig { padding-bottom: 0; }
    .p-head { padding-left: var(--sp16); gap: var(--sp8); }
    .timeline { padding: var(--sp16); }
    .ticks { height: 24px; }
    .ticks .sent { stroke-width: 1px; }
    .p-body { grid-template-columns: minmax(0, 1fr); }
    .stream { --tcols: minmax(0, 1fr) 44px 58px; }
    .cols, .rq { column-gap: var(--sp8); padding-left: var(--sp16); }
    .cols .by { display: none; }
    .rq { height: 56px; grid-template-rows: 20px 20px; padding-block: var(--sp8); }
    .rq .t { display: block; grid-area: 2 / 2 / 3 / -1; justify-self: end; }
    .rq .by { grid-area: 2 / 1; justify-self: start; }
    .sum { box-shadow: inset 0 var(--hair) var(--edge); padding: var(--sp24) var(--sp16) var(--sp48); }
    .card { position: relative; left: auto; bottom: auto; width: auto; height: auto; margin: calc(-1 * var(--sp32)) var(--sp8) 0; }
    /* the config breaks where a formatter would at this width, so every line fits the card */
    .card pre { padding-inline: var(--sp12); }
    .card .it { display: block; }
    .card .ind, .card .ph { display: inline; }
    .card .sp { display: none; }
  }
  @media (max-width: 540px) {
    .range { display: none; }
    .playback { margin-left: auto; }
    .timeline .result-line { flex-wrap: wrap; row-gap: var(--sp4); }
    .progress { width: 100%; }
  }
  @media (max-width: 349px) {
    .rq .m { display: none; }
  }
}
.lp [data-view=story] #sampling {
  .fig { padding-bottom: 0; }
  .card { display: none; }
  .p-body { display: block; }
  .stream { padding-bottom: var(--sp16); }
}
</style>
