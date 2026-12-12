<script setup lang="ts">
import { revealInView, spaces } from '~/utils/landing/dom'

// One second of shop's requests, in order. k is what sent a request: a keep rule, a signal's keep, or the info rate's
// draw. n is how many sampled-out requests come before the request sent.
const SENT = [
  { n: 5, t: '14:20:07.061', m: 'GET', p: '/api/products', s: 200, d: '24 ms', k: ['info', '10'] },
  { n: 6, t: '14:20:07.213', m: 'POST', p: '/api/checkout', s: 200, d: '1.84 s', k: ['duration', '1000'], focal: true },
  { n: 6, t: '14:20:07.402', m: 'GET', p: '/api/cart', s: 200, d: '11 ms', k: ['info', '10'] },
  { n: 5, t: '14:20:07.588', m: 'POST', p: '/api/checkout', s: 502, d: '212 ms', k: ['status', '400'] },
  { n: 6, t: '14:20:07.749', m: 'GET', p: '/api/search', s: 200, d: '46 ms', k: ['info', '10'] },
  { n: 5, t: '14:20:07.906', m: 'POST', p: '/api/checkout', s: 200, d: '388 ms', k: [null, 'silent-failure'] },
  { n: 5, t: '14:20:08.037', m: 'POST', p: '/api/cart/items', s: 200, d: '33 ms', k: ['info', '10'] },
  { n: 6, t: '14:20:08.144', m: 'GET', p: '/api/session', s: 200, d: '8 ms', k: ['info', '10'] },
]
const TAIL = 4

const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}

onMounted(() => {
  stop = revealInView(root.value!, root.value!.querySelector('.fig')!, 0.35)
})
onBeforeUnmount(() => stop())
</script>

<template>
  <section id="sampling" ref="root" class="sec" data-section="landing-sampling">
    <div class="wrap">
      <div class="g12 sh">
        <p class="lbl">
          Sampling
        </p>
        <h2>Send less, keep the request you&nbsp;needed</h2>
        <p class="lede">
          <code>info: 10</code> sends about one healthy request in ten. <code>keep</code> sees the outcome first, so a request that failed or took 1&nbsp;s or more is always sent, and a signal’s <code>keep</code> adds the 200 that only looked&nbsp;fine.
        </p>
      </div>
  
      <div class="fig">
        <div class="panel r-panel lifted">
          <div class="p-head">
            <span class="tn">shop</span>
            <span class="env">production</span>
            <span class="range">14:20:07 → 14:20:08 UTC</span>
          </div>
          <div class="p-body">
            <div class="stream" role="table" aria-label="56 requests to shop in one second: 8 sent, 48 sampled out">
              <div class="cols" role="row">
                <span class="t">Time</span><span>Request</span><span class="r">Status</span><span class="r">Duration</span><span class="by r">Sent by</span>
              </div>
              <div class="rows">
                <template v-for="(r, i) in SENT" :key="r.t">
                  <div class="gap" role="row" :data-n="r.n">
                    <span class="t" /><span class="n">{{ r.n }} sampled out</span>
                  </div>
                  <div class="rq" :class="{ focal: r.focal }" role="row" :style="{ '--i': i }">
                    <svg
                      v-if="r.focal"
                      class="mark"
                      width="6"
                      height="6"
                      viewBox="0 0 6 6"
                      aria-hidden="true"
                    ><circle cx="3" cy="3" r="3" /></svg>
                    <span class="t">{{ r.t }}</span><span><span class="m">{{ r.m }}</span> <span class="p">{{ r.p }}</span></span><span class="s r" :class="{ err: r.s >= 400 }">{{ r.s }}</span><span class="d r">{{ r.d }}</span><span class="by" :data-focal="r.focal ? '' : undefined"><span class="chip"><template v-if="r.k[0]"><span class="k">{{ r.k[0] }}</span>: {{ r.k[1] }}</template><template v-else>{{ r.k[1] }}</template></span></span>
                  </div>
                </template>
                <div class="gap" role="row" :data-n="TAIL">
                  <span class="t" /><span class="n">{{ TAIL }} sampled out</span>
                </div>
              </div>
            </div>
            <aside class="sum" aria-label="What was sent">
              <div>
                <h3>Sent</h3>
                <p class="big">
                  8 <span>of 56 requests</span>
                </p>
              </div>
              <div>
                <h3>Sent by</h3>
                <ul class="by-list">
                  <li><span class="chip"><span class="k">duration</span>: 1000</span><span class="c">1</span></li>
                  <li><span class="chip"><span class="k">status</span>: 400</span><span class="c">1</span></li>
                  <li><span class="chip">silent-failure</span><span class="c">1</span></li>
                  <li><span class="chip"><span class="k">info</span>: 10</span><span class="c">5</span></li>
                  <li class="out">
                    <span>sampled out</span><span class="c">48</span>
                  </li>
                </ul>
              </div>
              <div>
                <h3>Bytes for these 56 requests</h3>
                <ul class="bytes">
                  <li><span class="n">4 log lines each</span><span class="v">41,216 B</span><span class="bar"><i style="width:100%" /></span></li>
                  <li><span class="n">1 wide event each</span><span class="v">18,032 B</span><span class="bar"><i style="width:43.75%" /></span></li>
                  <li class="on">
                    <span class="n">8 events sent</span><span class="v" data-focal>2,576 B</span><span class="bar"><i style="width:6.25%" /></span>
                  </li>
                </ul>
                <p class="cap">
                  736 B for four lines, 322 B for one event: the checkout measured on the cost&nbsp;page.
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
/* One second of shop's requests as the sampler sees them. A request evlog sends keeps its row; a run of requests it
   samples out collapses to one quiet row that counts them, so the noise sits back and the eight sent rows read at once.
   The column on the right counts what was sent and what it weighs, from the cost page's 736 B and 322 B. The config
   that made those decisions lies over the stream's empty foot. The accent is on the one slow checkout. */
.lp #sampling {
  /* the card overlaps the stream's foot by --over and hangs the rest of its height under the panel */
  .fig { --card-h: 152px; --over: var(--sp32); padding-bottom: calc(var(--card-h) - var(--over)); }

  .panel { position: relative; border: 0; border-radius: var(--r-lg); box-shadow: var(--shadow-panel); }
  .p-head { display: flex; align-items: center; gap: var(--sp12); height: 48px; padding: 0 var(--sp16) 0 var(--sp24); box-shadow: inset 0 -1px var(--edge); }
  .p-head .tn { font: 500 14px/20px var(--sans); color: var(--fg); }
  .p-head .env { font: var(--t-code); color: var(--fg-3); }
  .p-head .range { margin-left: auto; font: var(--t-code); color: var(--fg-3); }
  .p-body { display: grid; grid-template-columns: minmax(0, 1fr) 352px; }

  /* ── the stream ── */
  .stream { --tcols: 96px minmax(0, 1fr) 56px 72px 168px; min-width: 0; padding-bottom: var(--sp8); font: var(--t-code); }
  .cols, .rq, .gap { display: grid; grid-template-columns: var(--tcols); column-gap: var(--sp16); align-items: center; padding: 0 var(--sp16) 0 var(--sp24); white-space: nowrap; }
  .cols { height: 32px; color: var(--fg-3); box-shadow: inset 0 -1px var(--edge); margin-bottom: var(--sp4); }
  .cols .r, .rq .r { text-align: right; }
  .rq { position: relative; height: 32px; }
  .rq .t { color: var(--fg-3); }
  .rq .m { color: var(--fg-3); }
  .rq .p { color: var(--fg-2); }
  .rq .s, .rq .d { color: var(--fg-2); }
  .rq .s.err { color: var(--diff-del-fg); }
  .rq .by { justify-self: end; }
  /* the reason a request was sent, written as the config key that sent it */
  .chip { display: inline-block; padding: var(--sp4) var(--sp8); border-radius: var(--r-sm); background: var(--band); color: var(--fg); }
  .chip .k { color: var(--fg-3); }
  /* the slow checkout: the one request this section is about */
  .rq.focal { background: var(--lift-2); }
  .rq.focal .p, .rq.focal .d { color: var(--fg); }
  .rq.focal .chip { background: var(--band); }
  .rq .mark { position: absolute; left: var(--sp8); top: 13px; }
  .mark circle { fill: var(--accent); }
  /* a run of sampled-out requests: one shorter row in the request column, no chip, no time */
  .gap { height: 24px; color: var(--fg-3); }

  /* ── what was sent and what it weighs ── */
  .sum { display: flex; flex-direction: column; gap: var(--sp24); padding: var(--sp24); box-shadow: inset 1px 0 var(--edge); }
  .sum h3 { font: 500 14px/20px var(--sans); letter-spacing: 0; color: var(--fg); }
  .sum .big { margin-top: var(--sp4); font: var(--t-head); letter-spacing: var(--tr-head); color: var(--fg); }
  .sum .big span { color: var(--fg-3); }
  .by-list { list-style: none; margin-top: var(--sp8); font: var(--t-code); }
  .by-list li { display: flex; align-items: center; justify-content: space-between; height: 32px; }
  .by-list .c { color: var(--fg); }
  .by-list .out, .by-list .out .c { color: var(--fg-3); }
  .bytes { list-style: none; margin-top: var(--sp8); font: var(--t-code); }
  .bytes li { display: grid; grid-template-columns: minmax(0, 1fr) auto; row-gap: var(--sp8); padding: var(--sp8) 0; }
  .bytes .n { color: var(--fg-2); }
  .bytes .v { color: var(--fg); text-align: right; }
  .bytes .bar { grid-column: 1 / -1; position: relative; height: 4px; background: var(--rule-2); }
  .bytes .bar i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--line); transform-origin: left; }
  .bytes .on .n { color: var(--fg); }
  .bytes .on .bar i { background: var(--fg); }
  .cap { margin-top: var(--sp8); font: var(--t-code); color: var(--fg-3); }

  /* the config that sent them: evlog.config.ts, over the stream's foot */
  .card { position: absolute; left: var(--sp24); bottom: 0; width: 608px; height: var(--card-h); --fg-3: var(--fg-3-lift); }
  .card pre { padding: var(--sp16); font: var(--t-code); color: var(--syn-key); white-space: pre; }
  .card pre .l { display: block; min-height: 20px; }
  .card .kw { color: var(--syn-kw); }
  .card .fn { color: var(--syn-fn); }
  .card .pn { color: var(--fg-3); }
  .card .nm { color: var(--fg); }
  .card .ind, .card .ph { display: none; }

  /* once on enter: the reasons land top to bottom, then the sent bar fills */
  .mo &:not(.in) .rq .by, .mo &:not(.in) .mark { opacity: 0; }
  .mo &:not(.in) .bytes .on .bar i { transform: scaleX(0); }
  .mo &.in .rq .by, .mo &.in .mark { transition: opacity .4s var(--ease) calc(.2s + var(--i, 0) * 90ms); }
  .mo &.in .bytes .on .bar i { transition: transform .6s var(--ease) 1s; }

  @media (max-width: 1100px) {
    .p-body { grid-template-columns: minmax(0, 1fr) 288px; }
    .stream { --tcols: minmax(0, 1fr) 48px 72px 152px; }
    .cols .t, .rq .t, .gap .t { display: none; }
  }
  /* phone: the stream, then the counts; a row breaks under its request; the card overlaps the panel's foot */
  @media (max-width: 860px) {
    .fig { padding-bottom: 0; }
    .p-head { padding-left: var(--sp16); }
    .p-head .env { display: none; }
    .p-body { grid-template-columns: minmax(0, 1fr); }
    .stream { --tcols: minmax(0, 1fr) 48px 64px; }
    .cols, .rq, .gap { column-gap: var(--sp12); padding-left: var(--sp16); }
    .cols .t, .rq .t, .gap .t, .cols .by { display: none; }
    .rq { height: auto; grid-template-rows: 32px 28px; padding-bottom: var(--sp4); }
    .rq .by { grid-column: 1 / -1; justify-self: start; }
    .rq .mark { left: var(--sp4); }
    .sum { box-shadow: inset 0 1px var(--edge); padding: var(--sp24) var(--sp16) var(--sp48); }
    .card { position: relative; left: auto; bottom: auto; width: auto; height: auto; margin: calc(-1 * var(--sp32)) var(--sp8) 0; }
    /* the config breaks where a formatter would at this width, so every line fits the card */
    .card pre { padding-inline: var(--sp12); }
    .card .it { display: block; }
    .card .ind, .card .ph { display: inline; }
    .card .sp { display: none; }
  }
}
</style>
