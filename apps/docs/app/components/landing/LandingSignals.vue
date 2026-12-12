<script setup lang="ts">
import { afterFonts, revealInView } from '~/utils/landing/dom'

// Checkout 200s that reached the drain, newest first: the ones baseline sampling kept, judged false, and the one
// silent-failure kept. Confidences are the scripted answers in packages/signals/scripts/mock.ts: a confirmed checkout
// carries an order id and gets 0.04, so its verdict is false at 0.96.
const TIMES = [
  '14:02:31.906',
  '14:02:27.140',
  '14:02:22.385',
  '14:02:16.052',
  '14:02:12.517',
  '14:02:08.733',
  '14:02:03.261',
  '14:01:59.418',
  '14:01:54.090',
  '14:01:47.602',
  '14:01:41.337',
  '14:01:36.904',
  '14:01:30.118',
  '14:01:24.765',
  '14:01:19.250',
  '14:01:12.873'
]
const FOCAL = 4
const ROWS = TIMES.map((t, i) => ({ t, focal: i === FOCAL, order: 8949 - i + (i > FOCAL ? 1 : 0), d: `${(i * 0.035).toFixed(3)}s` }))

const root = useTemplateRef<HTMLElement>('root')
const rs = useTemplateRef<HTMLElement>('rs')
// the stylesheet's own default until the table is measured
const count = ref(9)
const stops: (() => void)[] = []

onMounted(() => {
  const el = root.value!, fig = el.querySelector<HTMLElement>('.sg')!, tv = el.querySelector<HTMLElement>('.tv')!, card = el.querySelector<HTMLElement>('.card')!
  const show = (n: number) => {
    rs.value!.style.setProperty('--n', String(n))
    count.value = n
  }
  // on a phone the table shows eight rows; beside the inspector it fits as many whole rows as end 16 px above the card,
  // which lies over the table's foot and hangs --hang under the panel
  const fit = () => {
    if (innerWidth <= 860) return show(8)
    rs.value!.style.setProperty('--n', '0')
    const hang = parseFloat(getComputedStyle(fig).paddingBottom)
    const room = tv.getBoundingClientRect().bottom - rs.value!.getBoundingClientRect().top - (card.offsetHeight - hang + 16)
    show(Math.max(5, Math.min(TIMES.length, Math.floor(room / 32))))
  }
  fit()
  stops.push(afterFonts(fit))
  const ro = new ResizeObserver(fit)
  ro.observe(card)
  stops.push(() => ro.disconnect())
  stops.push(revealInView(el, fig, 0.15))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="signals" ref="root" class="sec" data-section="landing-signals">
    <div class="wrap">
      <header class="sh g12">
        <p class="lbl">
          Signals
        </p>
        <h2>Catch the 200s that failed</h2>
        <p class="lede">
          The checkout said “Thanks! We will email you shortly.” and returned 200, yet the payment still needed 3-D Secure and no order exists. <code>defineSignal()</code> from <code>@evlog/signals</code> has a model judge every checkout 200, and <code>keep:&nbsp;0.8</code> keeps the ones it flags past&nbsp;sampling.
        </p>
      </header>

      <div class="fig sg">
        <div class="ex r-panel lifted" role="img" aria-label="Log explorer filtered on POST /api/checkout with status 200. Every row is a 200 with payment.status succeeded and an order id, judged false by the silent-failure signal, except the one at 14:02:12.517: payment.status requires_action, order.id null, silent-failure true, confidence 0.93 above its keep threshold of 0.8, kept. The explorer reads it as: 200, but no order exists; the payment still needs 3-D Secure, so the customer paid nothing and only saw the fallback message. Its event has payment.status requires_action, payment.fallback true and response.message Thanks! We will email you shortly.">
          <div class="tv">
            <div class="tq">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="6" cy="6" r="4.5" /><path d="M9.5 9.5l3 3" /></svg>
              <span class="q"><span><i>path =</i> "/api/checkout"</span><span><i>status =</i> 200</span></span>
              <span class="rng">14:00 → 14:05 UTC</span>
            </div>
            <div class="row gh">
              <span /><span /><span /><span /><span class="grp"><span class="l">signals.silent-failure</span><span class="s">silent-failure</span></span>
            </div>
            <div class="row hd">
              <span class="so"><span>timestamp</span><svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 2.5l3 3 3-3" /></svg></span><span>status</span><span>payment.status</span><span>order.id</span><span>value</span><span class="num">confidence</span><span>kept</span>
            </div>
            <div ref="rs" class="rs fade-b" data-fade="b">
              <div
                v-for="row in ROWS.slice(0, count)"
                :key="row.t"
                class="row"
                :class="{ on: row.focal }"
                :data-focal="row.focal ? '' : undefined"
                :style="{ '--d': row.d }"
              >
                <span>{{ row.t }}</span><span>200</span>
                <template v-if="row.focal">
                  <span>requires_action</span><span>null</span><span class="v">true</span><span class="c num">0.93</span><span class="kp">true</span>
                </template>
                <template v-else>
                  <span>succeeded</span><span>ord_{{ row.order }}</span><span class="v f">false</span><span class="c f num">0.96</span><span class="kp" />
                </template>
              </div>
            </div>
          </div>

          <aside class="insp">
            <div class="ih"><span><span class="mt">POST</span> /api/checkout</span><span class="ok">200</span><span class="ts">14:02:12.517</span>
              <span class="x"><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg></span></div>
            <p class="rd" data-focal>
              <b>200, but no order exists.</b> The payment still needs 3-D Secure, so the customer paid nothing and only saw the fallback message.
            </p>
            <div class="vd">
              <p class="vh">
                <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true"><circle class="ring" cx="7.5" cy="7.5" r="7" /><circle class="dot acc" cx="7.5" cy="7.5" r="3" /></svg><span><span class="p">signals.</span>silent-failure</span>
              </p>
              <dl class="vk" style="--w: 93%; --t: 80%">
                <dt>value</dt><dd><span class="big">true</span></dd>
                <dt>confidence</dt><dd class="cf">
                  <span>0.93</span><span class="th">keep 0.8</span>
                </dd>
                <dd class="mtr">
                  <i /><b /></dd>
                <dt>kept</dt><dd class="kp2">
                  <span>true</span><span class="hint">promoted past sampling</span>
                </dd>
              </dl>
            </div>
            <div class="fl">
              <p class="fh">
                Event
              </p>
              <dl class="fs">
                <div><dt>user.id</dt><dd>"u_44"</dd></div>
                <div><dt>user.plan</dt><dd>"free"</dd></div>
                <div><dt>cart.items</dt><dd>1</dd></div>
                <div><dt>cart.total</dt><dd>49</dd></div>
                <div><dt>payment.provider</dt><dd>"stripe"</dd></div>
                <div class="e" data-focal>
                  <dt>payment.status</dt><dd>"requires_action"</dd>
                  <dt>payment.fallback</dt><dd>true</dd>
                  <dt>response.message</dt><dd>"Thanks! We will email you shortly."</dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>

        <figure class="card pop">
          <figcaption class="r-cardh">
            signals/silent-failure.ts
          </figcaption>
          <pre data-fade-phone="r"><span class="cl"><span class="kw">export const</span> <span class="fn">silentFailure</span> <span class="pn">=</span> <span class="fn" data-focal>defineSignal</span><span class="pn">({</span></span><span class="cl">  <span class="key">name</span><span class="pn">:</span> <span class="str">'silent-failure'</span><span class="pn">,</span></span><span class="cl">  <span class="key">when</span><span class="pn">:</span> e <span class="pn">=&gt;</span> e<span class="pn">.</span>status <span class="pn">===</span> <span class="nm" data-focal>200</span> <span class="pn">&amp;&amp;</span> e<span class="pn">.</span>path <span class="pn">===</span> <span class="str">'/api/checkout'</span><span class="pn">,</span></span><span class="cl">  <span class="key">ask</span><span class="pn">:</span> <span class="str">'The request returned 200, but the customer did not get what they came for'</span><span class="pn">,</span></span><span class="cl">  <span class="key" data-focal>keep</span><span class="pn">:</span> <span class="nm" data-focal>0.8</span><span class="pn">,</span></span><span class="cl"><span class="pn">})</span></span></pre>
        </figure>
      </div>
    </div>
  </section>
</template>

<style>
/* One log explorer panel: the checkout 200s on the left, the open event on the right. Every row is a 200; the table
   carries payment.status and order.id beside it, so the one row that returned 200 without a payment or an order reads
   as the odd one before its verdict does. The inspector opens that row: the explorer's own reading of the fields under
   its head, then the signal's column, then the event. The signal's definition lies over the table's foot, where the
   older rows have faded out, and hangs --hang under the panel. */
.lp #signals {
  /* the inspector holds the last five columns of the grid, the table the first seven */
  .sg { --pi: var(--sp24); --insp: round(down, 5 * (100% - 11 * var(--gut)) / 12 + 4 * var(--gut), 1px); --hang: var(--sp48);
    --tcols: 128px 72px 144px 104px 80px 104px minmax(0, 1fr);
    display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); column-gap: var(--gut); align-items: start; padding-bottom: var(--hang); }
  .ex { grid-column: 1 / -1; grid-row: 1; display: grid; grid-template-columns: minmax(0, 1fr) var(--insp); overflow: hidden; font: var(--t-code); border: 0; border-radius: var(--r-lg); box-shadow: var(--shadow-panel); }

  /* ── events ── */
  .tv { min-width: 0; display: flex; flex-direction: column; }
  .tq { height: 48px; flex: none; display: flex; align-items: center; gap: var(--sp12); padding: 0 var(--sp16) 0 var(--pi); box-shadow: inset 0 -1px var(--rule); }
  .tq svg { flex: none; }
  .tq svg circle, .tq svg path { fill: none; stroke: var(--fg-3); }
  .q { display: flex; gap: var(--sp16); color: var(--fg); white-space: nowrap; }
  .q i { font-style: normal; color: var(--fg-3); }
  .tq .rng { margin-left: auto; color: var(--fg-3); white-space: nowrap; }

  .row { display: grid; grid-template-columns: var(--tcols); position: relative; flex: none; }
  .row > * { padding: 0 var(--sp16); white-space: nowrap; }
  .row > :first-child { padding-left: var(--pi); }
  .gh { height: 28px; align-items: end; color: var(--fg-3); }
  .gh .grp { grid-column: 5 / span 3; position: relative; padding-bottom: var(--sp4); }
  .gh .grp::after { content: ""; position: absolute; left: var(--sp16); right: var(--sp16); bottom: 0; height: 1px; background: var(--rule-2); }
  .gh .grp .s { display: none; }
  .hd { height: 32px; align-items: center; color: var(--fg-3); box-shadow: inset 0 -1px var(--rule); }
  .hd .so { display: inline-flex; align-items: center; gap: var(--sp8); }
  /* "timestamp" is 64.8 px of Commit Mono; a whole-pixel box keeps the chevron after it on the device grid */
  .hd .so span { width: 68px; flex: none; }
  .hd .so path { fill: none; stroke: var(--fg-3); }
  .num { text-align: right; }
  /* the rows run down to the card: the script fits --n whole rows between the header and 16 px above the card, the
     oldest ones fading out. The kept row (the fifth) stays opaque. */
  .rs { flex: none; height: calc(var(--n, 9) * 32px); --fade: 96px; }
  .rs > .row { height: 32px; align-items: center; color: var(--fg-2); }
  .rs > .row + .row { box-shadow: inset 0 1px var(--rule); }
  .rs .v { position: relative; }
  .rs .f { color: var(--fg-3); }
  .rs .row.on { background: var(--lift-2); color: var(--fg); }
  .rs .row.on::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 2px; background: var(--accent); }
  .rs .row.on .v::before { content: ""; position: absolute; left: 4px; top: 7px; width: 6px; height: 6px; border-radius: 3px; background: var(--accent); }

  /* ── inspector ── */
  .insp { min-width: 0; box-shadow: inset 1px 0 var(--edge); --kc: 128px; }
  .ih { height: 48px; display: flex; align-items: center; gap: var(--sp12); padding: 0 var(--sp12) 0 var(--pi); box-shadow: inset 0 -1px var(--rule); white-space: nowrap; }
  .ih .mt { color: var(--fg-3); }
  .ih .ok { color: var(--diff-add-fg); }
  .ih .ts { margin-left: auto; color: var(--fg-3); }
  .ih .x { width: 28px; height: 28px; display: grid; place-items: center; border-radius: var(--r1); flex: none; }
  .ih .x path { fill: none; stroke: var(--fg-3); }
  /* the explorer's reading of the open row, in its own voice: sans, under its head, above anything the event carries */
  .rd { padding: var(--sp20) var(--pi); box-shadow: inset 0 -1px var(--rule); font: var(--t-ui); color: var(--fg-2); }
  .rd b { font-weight: 500; color: var(--fg); }

  .vd { padding: var(--sp20) var(--pi); box-shadow: inset 0 -1px var(--rule); }
  .vh { display: flex; align-items: center; gap: var(--sp12); height: 24px; font: var(--t-cmd); color: var(--fg); }
  .vh svg { flex: none; }
  .vh .p { color: var(--fg-3); }
  .vk { display: grid; grid-template-columns: var(--kc) minmax(0, 1fr); align-items: baseline; row-gap: var(--sp8); margin-top: var(--sp12); }
  .vk dt { color: var(--fg-3); }
  .vk dd { color: var(--fg); font: var(--t-cmd); display: flex; align-items: baseline; gap: var(--sp12); }
  .vk .big { font: var(--t-head); letter-spacing: var(--tr-head); }
  .vk .cf { position: relative; }
  .vk .th { position: absolute; white-space: nowrap; left: calc(round(down, var(--t), 1px) + .5px); top: 0; transform: translateX(-50%); color: var(--fg-3); }
  .vk .hint { font: var(--t-ui); color: var(--fg-3); }
  /* confidence against the keep threshold: a 4 px bar, its fill at 0.93 and one 8 px tick at 0.8 */
  .mtr { grid-column: 2; position: relative; height: 4px; margin: var(--sp4) 0 var(--sp4); background: var(--rule-2); }
  .mtr i { position: absolute; left: 0; top: 0; bottom: 0; width: round(var(--w), 1px); background: var(--fg-3); transform-origin: left; }
  .mtr b { position: absolute; left: round(down, var(--t), 1px); top: -2px; width: 1px; height: 8px; background: var(--fg); }

  .fl { padding: var(--sp20) var(--pi) var(--sp24); }
  .fh { font: var(--t-ui); color: var(--fg-2); margin-bottom: var(--sp12); }
  .fs { display: grid; grid-template-columns: var(--kc) minmax(0, 1fr); row-gap: var(--sp4); }
  .fs > div { display: contents; }
  .fs dt { color: var(--fg-3); }
  .fs dd { color: var(--fg-3); }
  /* the three fields the reading points at: brighter, on one band one tone up that groups them; the band's 8 px inset
     sits in the inspector's padding, so the keys stay on the column of the keys above */
  .fs > .e { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; row-gap: var(--sp4); margin: 0 calc(-1 * var(--sp8)); padding: var(--sp4) var(--sp8); background: var(--surface-3); border-radius: var(--r-sm); }
  .fs > .e dt { color: var(--fg-2); }
  .fs > .e dd { color: var(--fg); }

  /* ── the definition behind the verdict: over the table's foot, on its text edge, hanging --hang under the panel ── */
  .card { grid-column: 1 / -1; grid-row: 1; align-self: end; z-index: 1; width: calc(100% - var(--insp) - 2 * var(--pi));
    margin: 0 0 calc(-1 * var(--hang)) var(--pi); --fg-3: var(--fg-3-lift); }
  .card pre { padding: var(--sp16); font: var(--t-code); color: var(--fg-2); white-space: pre; }
  /* syntax: keywords and strings carry the colour; punctuation is fg-3, since --syn-punc measures under 6:1 on the card */
  .card .kw { color: var(--syn-kw); }
  .card .fn { color: var(--syn-fn); }
  .card .key { color: var(--syn-key); }
  .card .str { color: var(--syn-str); }
  .card .nm { color: var(--fg); }
  .card .pn { color: var(--fg-3); }
  .card .cl { display: block; }

  /* ── once on enter: the verdicts land on every row, then the kept one is selected and its bar crosses the threshold ── */
  .mo & .rs .v, .mo & .rs .c, .mo & .rs .kp { transition: opacity .32s var(--ease) var(--d); }
  .mo & .rs .row.on { transition: background-color .5s var(--ease) .62s; }
  .mo & .rs .row.on::before, .mo & .rs .row.on .v::before { transition: opacity .5s var(--ease) .62s; }
  .mo & .mtr i { transition: transform .9s var(--ease) .7s; }
  .mo & .vh svg { transition: opacity .4s var(--ease) 1.3s; }
  .mo &:not(.in) .rs .v, .mo &:not(.in) .rs .c, .mo &:not(.in) .rs .kp { opacity: 0; }
  .mo &:not(.in) .rs .row.on { background-color: transparent; }
  .mo &:not(.in) .rs .row.on::before, .mo &:not(.in) .rs .row.on .v::before, .mo &:not(.in) .vh svg { opacity: 0; }
  .mo &:not(.in) .mtr i { transform: scaleX(0); }

  /* 861–1180: the inspector keeps 384 px, the table drops confidence, and the code wraps under a hanging indent */
  @media (max-width: 1180px) {
    .sg { --insp: 384px; --tcols: 120px 64px 144px 96px 72px minmax(0, 1fr); }
    .row > :nth-child(6) { display: none; }
    .gh .grp { grid-column: 5 / span 2; }
    .gh .grp .l { display: none; }
    .gh .grp .s { display: inline; }
    .card pre { white-space: pre-wrap; }
    .card .cl { padding-left: 4ch; text-indent: -4ch; }
  }
  /* phone: the table keeps timestamp, order.id and the verdict (the filter says status = 200); the inspector and the
     card stack under it */
  @media (max-width: 860px) {
    .sg { grid-template-rows: auto auto; row-gap: var(--sp16); --pi: var(--sp16); padding-bottom: 0; }
    .vk .kp2 { flex-wrap: wrap; row-gap: 0; }
    .vk .kp2 .hint { flex-basis: 100%; }
    .ex { grid-template-columns: minmax(0, 1fr); --tcols: 112px minmax(0, 1fr) 120px; }
    .row > * { padding: 0 var(--sp8); }
    .row > :nth-child(2), .row > :nth-child(3), .row > :nth-child(6), .row > :nth-child(7) { display: none; }
    .gh .grp { grid-column: 3 / span 1; }
    .gh .grp::after { left: var(--sp16); right: var(--sp8); }
    /* the verdict column keeps 16 px on its left for the kept row's dot */
    .row > :nth-child(5) { padding-left: var(--sp16); }
    .gh .grp .l { display: none; }
    .gh .grp .s { display: inline; }
    .tq .rng { display: none; }
    .rs { --fade: 64px; }
    .insp { box-shadow: inset 0 1px var(--edge); }
    .ih { box-shadow: inset 0 1px var(--edge), inset 0 -1px var(--rule); }
    .card { grid-row: 2; align-self: start; margin: 0; width: auto; }
    /* the code keeps its lines and runs past the narrow card under a right fade */
    .card pre { white-space: pre; overflow: hidden; --fade: 32px; -webkit-mask-image: linear-gradient(to left, transparent, #000 var(--fade)); mask-image: linear-gradient(to left, transparent, #000 var(--fade)); }
    .card .cl { padding-left: 0; text-indent: 0; }
  }
}
</style>
