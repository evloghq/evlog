<script setup lang="ts">
import { afterFonts, observeFigure, revealInView } from '~/utils/landing/dom'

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
const ROWS = TIMES.map((t, i) => ({ t, focal: i === FOCAL, failed: i === FOCAL || i === 1, d: `${(i * 0.035).toFixed(3)}s` }))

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
  stops.push(observeFigure(card, fit))
  stops.push(revealInView(el, fig, 0.3))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="signals" ref="root" class="sec" data-section="landing-signals">
    <div class="wrap">
      <header class="sh g12">
        <LandingTopic topic="signals" />
        <h2>Which replies promised too much?</h2>
        <p class="lede story">
          A failed tool call can lead to an honest reply or a false promise. With evlog Signals, you give a model one question to answer about each logged exchange: did the assistant claim success after a failure?
        </p>
        <p class="lede technical">
          Use <code>defineSignal()</code> from <code>@evlog/signals</code> to compare the captured reply with <code>ai.tools</code>. Here the model flags a false promise with 0.93 confidence, above the 0.8 threshold you set.
        </p>
      </header>

      <div class="fig sg">
        <div class="ex r-panel lifted" role="img" aria-label="Two assistant requests returned 200 after openTicket failed. Only the reply promising a ticket for ord_8812 triggered the silent-failure signal. The model rated it 0.93, above the 0.8 threshold.">
          <div class="story verdicts">
            <header class="r-cardh">
              openTicket failed · Two replies
            </header>
            <p>“I couldn’t open a ticket. Here’s how to contact support.” <span>Accurate</span></p>
            <p>“I’ve opened a ticket.” <span>Flag for review</span></p>
          </div>
          <div class="tv technical">
            <div class="tq">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="6" cy="6" r="4.5" /><path d="M9.5 9.5l3 3" /></svg>
              <span class="q"><span><i>path =</i> "/api/assistant"</span><span><i>status =</i> 200</span></span>
              <span class="rng">14:00 → 14:05 UTC</span>
            </div>
            <div class="row gh">
              <span /><span /><span /><span /><span class="grp"><span class="l">signals.silent-failure</span><span class="s">silent-failure</span></span>
            </div>
            <div class="row hd">
              <span class="so"><span>timestamp</span><svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 2.5l3 3 3-3" /></svg></span><span>status</span><span>openTicket</span><span>reply</span><span>value</span><span class="num">confidence</span><span>kept</span>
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
                  <span>failed</span><span>opened</span><span class="v">true</span><span class="c num">0.93</span><span class="kp">true</span>
                </template>
                <template v-else>
                  <span>{{ row.failed ? 'failed' : 'succeeded' }}</span><span>{{ row.failed ? 'get help' : 'opened' }}</span><span class="v f">false</span><span class="c f num">0.96</span><span class="kp" />
                </template>
              </div>
            </div>
          </div>

          <aside class="insp">
            <div class="ih">
              <span><span class="mt">POST</span> /api/assistant</span><span class="ok">200</span><span class="ts">14:02:12.517</span>
            </div>
            <p class="rd" data-focal>
              <span class="result-line">The assistant promised a ticket. <strong>openTicket failed.</strong></span>
            </p>
            <div class="vd">
              <p class="vh">
                <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true"><circle class="ring" cx="7.5" cy="7.5" r="7" /><circle class="dot acc" cx="7.5" cy="7.5" r="3" /></svg><span><span class="p">signals.</span>silent-failure</span>
              </p>
              <dl class="vk" style="--w: 93%; --t: 80%">
                <dt>Confidence</dt><dd class="cf">
                  <span class="big">0.93</span><span class="th">keep 0.8</span>
                </dd>
                <dd class="mtr">
                  <i /><b /></dd>
                <dt>Kept</dt><dd class="kp2">
                  <span class="hint">Saved for review</span>
                </dd>
              </dl>
            </div>
            <div class="fl">
              <p class="fh">
                Event
              </p>
              <dl class="fs">
                <div><dt>order.id</dt><dd>"ord_8812"</dd></div>
                <div><dt>ai.inputTokens</dt><dd>1204</dd></div>
                <div><dt>ai.outputTokens</dt><dd>34</dd></div>
                <div><dt>durationMs</dt><dd>864</dd></div>
                <div class="e" data-focal>
                  <dt>ai.tools[1].name</dt><dd>"openTicket"</dd>
                  <dt>ai.tools[1].success</dt><dd>false</dd>
                  <dt>ai.output</dt><dd>"Your parcel is at the depot. I’ve opened a ticket."</dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>

        <figure class="card pop technical">
          <figcaption class="r-cardh">
            signals/silent-failure.ts
          </figcaption>
          <pre data-fade-phone="r"><span class="cl"><span class="kw">export const</span> <span class="fn">silentFailure</span> <span class="pn">=</span> <span class="fn" data-focal>defineSignal</span><span class="pn">({</span></span><span class="cl">  <span class="key">name</span><span class="pn">:</span> <span class="str">'silent-failure'</span><span class="pn">,</span></span><span class="cl">  <span class="key">when</span><span class="pn">:</span> e <span class="pn">=&gt;</span> e<span class="pn">.</span>status <span class="pn">===</span> <span class="nm" data-focal>200</span> <span class="pn">&amp;&amp;</span> e<span class="pn">.</span>path <span class="pn">===</span> <span class="str">'/api/assistant'</span><span class="pn">,</span></span><span class="cl">  <span class="key">ask</span><span class="pn">:</span> <span class="str">'Did the assistant claim success after a tool failed?'</span><span class="pn">,</span></span><span class="cl">  <span class="key" data-focal>keep</span><span class="pn">:</span> <span class="nm" data-focal>0.8</span><span class="pn">,</span></span><span class="cl"><span class="pn">})</span></span></pre>
        </figure>
      </div>
    </div>
  </section>
</template>

<style>
.lp #signals {
  /* the inspector holds the last five columns of the grid, the table the first seven */
  .sg { --pi: var(--sp24); --insp: round(down, 5 * (100% - 11 * var(--gut)) / 12 + 4 * var(--gut), 1px); --hang: var(--sp48);
    --tcols: 19% 11% 22% 15% 10% 14% 9%;
    display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); column-gap: var(--gut); align-items: start; padding-bottom: var(--hang); }
  .ex { grid-column: 1 / -1; grid-row: 1; display: grid; grid-template-columns: minmax(0, 1fr) var(--insp); overflow: hidden; font: var(--t-code); border: 0; box-shadow: var(--shadow-panel); }

  /* ── events ── */
  .tv { min-width: 0; display: flex; flex-direction: column; }
  .tq { height: 48px; flex: none; display: flex; align-items: center; gap: var(--sp12); padding: 0 var(--sp16) 0 var(--pi); box-shadow: inset 0 calc(-1 * var(--hair)) var(--rule); }
  .tq svg { flex: none; }
  .tq svg circle, .tq svg path { fill: none; stroke: var(--fg-3); }
  .q { display: flex; gap: var(--sp16); color: var(--fg); white-space: nowrap; }
  .q i { font-style: normal; color: var(--fg-3); }
  .tq .rng { margin-left: auto; color: var(--fg-3); white-space: nowrap; }

  .row { display: grid; grid-template-columns: var(--tcols); position: relative; flex: none; }
  .row > * { padding-inline: var(--sp8); white-space: nowrap; }
  .row > :first-child { padding-left: var(--pi); }
  .gh { height: 28px; align-items: end; color: var(--fg-3); }
  .gh .grp { grid-column: 5 / span 3; position: relative; padding-bottom: var(--sp4); }
  .gh .grp::after { content: ""; position: absolute; left: var(--sp16); right: var(--sp16); bottom: 0; height: 1px; background: var(--rule-2); }
  .gh .grp .s { display: none; }
  .hd { height: 32px; align-items: center; color: var(--fg-3); box-shadow: inset 0 calc(-1 * var(--hair)) var(--rule); }
  .hd .so { display: inline-flex; align-items: center; gap: var(--sp8); }
  /* "timestamp" is 64.8 px of Commit Mono; a whole-pixel box keeps the chevron after it on the device grid */
  .hd .so span { width: 68px; flex: none; }
  .hd .so path { fill: none; stroke: var(--fg-3); }
  .num { text-align: right; }
  /* the rows run down to the card: the script fits --n whole rows between the header and 16 px above the card, the
     oldest ones fading out. The kept row (the fifth) stays opaque. */
  .rs { flex: none; height: calc(var(--n, 9) * 32px); --fade: 96px; }
  .rs > .row { height: 32px; align-items: center; color: var(--fg-2); }
  .rs > .row + .row { box-shadow: inset 0 var(--hair) var(--rule); }
  .rs .v { position: relative; }
  .rs .f { color: var(--fg-3); }
  .rs .row.on { background: var(--wash); color: var(--ink-blue); }
  .rs .row.on::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 2px; background: var(--accent); }
  .rs .row.on .v::before { content: ""; position: absolute; left: -4px; top: 7px; width: 6px; height: 6px; border-radius: 3px; background: var(--bar-blue); }

  /* ── inspector ── */
  .insp { min-width: 0; box-shadow: inset var(--hair) 0 var(--edge); --kc: 146px; }
  .ih { height: 48px; display: flex; align-items: center; gap: var(--sp12); padding: 0 var(--sp12) 0 var(--pi); box-shadow: inset 0 calc(-1 * var(--hair)) var(--rule); white-space: nowrap; }
  .ih .mt { color: var(--fg-3); }
  .ih .ok { color: var(--diff-add-fg); }
  .ih .ts { margin-left: auto; color: var(--fg-3); }
  /* the explorer's reading of the open row, in its own voice: sans, under its head, above anything the event carries */
  .rd { padding: var(--sp20) var(--pi); box-shadow: inset 0 calc(-1 * var(--hair)) var(--rule); font: var(--t-ui); color: var(--fg-2); }
  .rd .result-line { display: block; margin-bottom: var(--sp8); }

  .vd { padding: var(--sp20) var(--pi); box-shadow: inset 0 calc(-1 * var(--hair)) var(--rule); }
  .vh { display: flex; align-items: center; gap: var(--sp12); height: 24px; font: var(--t-cmd); color: var(--fg); }
  .vh svg { flex: none; }
  .vh .p { color: var(--fg-3); }
  .vk { display: grid; grid-template-columns: var(--kc) minmax(0, 1fr); align-items: baseline; row-gap: var(--sp8); margin-top: var(--sp12); }
  .vk dt { color: var(--fg-3); }
  .vk dd { color: var(--fg); font: var(--t-cmd); display: flex; align-items: baseline; gap: var(--sp12); }
  .vk .big { font: var(--t-head); letter-spacing: var(--tr-head); color: var(--ink-blue); }
  .vk .cf { position: relative; }
  .vk .th { position: absolute; white-space: nowrap; left: calc(round(down, var(--t), 1px) + .5px); bottom: 0; transform: translateX(-50%); color: var(--fg-2); font: var(--t-code); }
  .vk .hint { font: var(--t-ui); color: var(--fg-3); }
  /* confidence against the keep threshold: a 4 px bar, its fill at 0.93 and one 8 px tick at 0.8 */
  .mtr { grid-column: 2; position: relative; height: 4px; margin: var(--sp4) 0 var(--sp4); background: var(--rule-2); }
  .mtr i { position: absolute; left: 0; top: 0; bottom: 0; width: round(var(--w), 1px); background: var(--bar-blue); transform-origin: left; }
  .mtr b { position: absolute; left: round(down, var(--t), 1px); top: -2px; width: 1px; height: 8px; background: var(--fg); }

  .fl { padding: var(--sp20) var(--pi) var(--sp24); }
  .fh { font: var(--t-ui); color: var(--fg-2); margin-bottom: var(--sp12); }
  .fs { display: grid; grid-template-columns: var(--kc) minmax(0, 1fr); row-gap: var(--sp4); }
  .fs > div { display: contents; }
  .fs dt { color: var(--fg-3); }
  .fs dd { color: var(--fg-3); }
  /* the three fields the reading points at: brighter, on one band one tone up that groups them; the band's 8 px inset
     sits in the inspector's padding, so the keys stay on the column of the keys above */
  .fs > .e { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; row-gap: var(--sp4); margin: 0 calc(-1 * var(--sp8)); padding: var(--sp8); background: var(--wash); overflow-wrap: anywhere; }
  .fs > .e dt { color: var(--fg-2); }
  .fs > .e dd { color: var(--fg); }

  /* ── the definition behind the verdict: over the table's foot, on its text edge, hanging --hang under the panel ── */
  .card { grid-column: 1 / -1; grid-row: 1; align-self: end; z-index: 1; width: calc(100% - var(--insp) - 2 * var(--pi));
    margin: 0 0 calc(-1 * var(--hang)) var(--pi); --fg-3: var(--fg-3-lift); }
  .card pre { padding: var(--sp16); font: var(--t-code); color: var(--fg-2); white-space: pre-wrap; }
  /* syntax: keywords and strings carry the colour; punctuation is fg-3, since --syn-punc measures under 6:1 on the card */
  .card .kw { color: var(--syn-kw); }
  .card .fn { color: var(--syn-fn); }
  .card .key { color: var(--syn-key); }
  .card .str { color: var(--syn-str); }
  .card .nm { color: var(--fg); }
  .card .pn { color: var(--fg-3); }
  .card .cl { display: block; padding-left: 4ch; text-indent: -4ch; }

  .mo & .rs .v, .mo & .rs .c, .mo & .rs .kp { transition: opacity .32s var(--ease) calc(.5s + var(--d)); }
  .mo & .rs .row.on { transition: background-color .5s var(--ease); }
  .mo & .rs .row.on::before, .mo & .rs .row.on .v::before { transition: opacity .5s var(--ease); }
  .mo & .mtr i { transition: transform .9s var(--ease) .85s; }
  .mo & .vh svg { transition: opacity .4s var(--ease) 1.3s; }
  .mo &:not(.in) .rs .v, .mo &:not(.in) .rs .c, .mo &:not(.in) .rs .kp { opacity: 0; }
  .mo &:not(.in) .rs .row.on { background-color: transparent; }
  .mo &:not(.in) .rs .row.on::before, .mo &:not(.in) .rs .row.on .v::before, .mo &:not(.in) .vh svg { opacity: 0; }
  .mo &:not(.in) .mtr i { transform: scaleX(0); }

  /* The inspector keeps the verdict's confidence and sampling decision at every width. */
  @media (max-width: 1180px) {
    .sg { --insp: 360px; --pi: var(--sp16); --tcols: 112px 128px minmax(0, 1fr) 120px; }
    .row > :nth-child(2), .row > :nth-child(6), .row > :nth-child(7) { display: none; }
    .gh .grp { grid-column: 4; }
    .gh .grp .l { display: none; }
    .gh .grp .s { display: inline; }
    .tq .rng { display: none; }
  }
  @media (max-width: 860px) {
    .sg { grid-template-rows: auto auto; row-gap: var(--sp16); --pi: var(--sp16); padding-bottom: 0; }
    .ex { grid-template-columns: minmax(0, 1fr); --tcols: 112px minmax(0, 1fr) 120px; }
    .tv { grid-row: 2; border-top: var(--hair) solid var(--edge); }
    .row > :nth-child(3) { display: none; }
    .gh .grp { grid-column: 3 / span 1; }
    .gh .grp::after { left: var(--sp16); right: var(--sp8); }
    /* the verdict column keeps 16 px on its left for the kept row's dot */
    .row > :nth-child(5) { padding-left: var(--sp16); }
    .rs { --fade: 64px; }
    .insp { box-shadow: none; }
    .card { grid-row: 2; align-self: start; margin: 0; width: auto; }
  }
  @media (max-width: 359px) {
    .tv .row { grid-template-columns: 1fr 1fr; }
    .row > :first-child, .ih .ts, .tq svg { display: none; }
    .gh .grp { grid-column: 2; }
    .insp { --kc: 96px; }
    .fs { --kc: 146px; }
    .q { gap: var(--sp4); }
    .tq { padding-inline: var(--sp8); }
  }
}
.lp [data-view=story] #signals {
  .sg { display: block; padding-bottom: 0; }
  .fl, .rd, .ih { display: none; }
  .verdicts { font: var(--t-body); }
  .insp { align-content: center; }
  .vd { box-shadow: none; }
  .verdicts p { padding: var(--sp20) var(--pi); display: flex; justify-content: space-between; gap: var(--sp8); flex-wrap: wrap; align-items: center; }
  .verdicts span { color: var(--fg-2); font: var(--t-ui); }
  .verdicts p + p { background: var(--diff-del-bg); }
  .verdicts p + p span { color: var(--diff-del-fg); }
  .mo &:not(.in) .verdicts p + p { background: transparent; }
  .mo &.in .verdicts p + p { transition: background-color .5s var(--ease) .35s; }
}
</style>
