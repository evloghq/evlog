<script setup lang="ts">
import { afterFonts, revealInView, spaces, wholeWidth } from '~/utils/landing/dom'

const root = useTemplateRef<HTMLElement>('root')
const stops: (() => void)[] = []

onMounted(() => {
  const el = root.value!
  // output blocks and the diff are as wide as their longest line; a whole pixel keeps their edges on the device grid
  stops.push(afterFonts(() => wholeWidth(el.querySelectorAll<HTMLElement>('.t-prod, .t-diff'))))
  stops.push(revealInView(el, el.querySelector('.t-prod.focal')!, 1, false))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="onboard" ref="root" class="sec" data-section="landing-onboard">
    <div class="wrap">
      <header class="sh g12">
        <p class="lbl">
          Agent setup
        </p>
        <h2>Your agent sets up evlog</h2>
        <p class="lede">
          <code>npx evlog init</code> wires evlog in and writes its logging rules into AGENTS.md, so your agent puts each request's context on one event and gives every error a why and a fix. When a request fails in development, the agent reads that event from <code>.evlog/logs</code>.
        </p>
      </header>
      <div class="ob g12">
        <div class="term fig" role="figure" aria-label="A coding agent session in a terminal, three turns. Asked to set up evlog, the agent runs npx evlog init, which installs evlog, writes the config, adds its rules to AGENTS.md and installs the evlog skills. Asked for discount codes, it edits the checkout handler with log.set and a createError carrying why and fix. Told a code fails, it reads the error event with evlog logs and finds the code expired.">
          <div class="term-bar" aria-hidden="true">
            <i /><i /><i /><p>~/shop</p>
          </div>
          <div class="term-body">
            <div class="t-u">
              <span class="pr">&gt;</span><p>set up evlog in this app</p>
            </div>
            <div class="t-k">
              <p class="kh">
                <b>Bash</b><span class="pa">(</span><code><span class="x-bin">npx evlog init</span></code><span class="pa">)</span>
              </p><div class="t-r">
                <p class="t-prod">
                  <span class="o"><span class="o-ok">✓</span> <span class="o-dim">installed evlog · pnpm add evlog</span></span><span class="o"><span class="o-ok">✓</span> <span class="o-dim">created</span> <span>evlog.config.ts</span></span><span class="o"><span class="o-ok">✓</span> <span class="o-dim">updated</span> <span>nuxt.config.ts</span></span><span class="o"><span class="o-ok">✓</span> <span class="o-dim">updated</span> <span class="o-hi">AGENTS.md</span></span><span class="o"><span class="o-ok">✓</span> <span class="o-dim">installed the evlog skills for Claude Code, Codex and the others</span></span>
                </p>
              </div>
            </div>
            <div class="t-u">
              <span class="pr">&gt;</span><p>let customers use a discount code at checkout</p>
            </div>
            <div class="t-s cue">
              <p>AGENTS.md asks for one event per request and a why and a fix on every error.</p>
            </div>
            <div class="t-k"><p class="kh">
              <b>Update</b><span class="pa">(</span>server/api/checkout.post.ts<span class="pa">)</span>
            </p><div class="t-r"><p><span class="n-add">+15</span> <span class="n-del">-2</span></p>
              <div class="t-diff">
                <div class="dl add">
                  <span class="dn">1</span><span class="ds">+</span><code><span class="y-kw">import</span> { createError } <span class="y-kw">from</span> <span class="y-str">'evlog'</span></code>
                </div>
                <div class="dl fold">
                  <span class="dn" /><span class="ds" /><code>… 3 lines</code>
                </div>
                <div class="dl add">
                  <span class="dn">4</span><span class="ds">+</span><code>{{ spaces(2) }}<span class="y-kw">const</span> log = <span class="y-fn">useLogger</span>(event)</code>
                </div>
                <div class="dl fold">
                  <span class="dn" /><span class="ds" /><code>… 4 lines</code>
                </div>
                <div class="dl add">
                  <span class="dn">8</span><span class="ds">+</span><code>{{ spaces(2) }}<span class="y-kw">if</span> (discount) log.<span class="y-fn">set</span>({ discount: { code, percent: discount.percent } })</code>
                </div>
                <div class="dl add">
                  <span class="dn">9</span><span class="ds">+</span><code>{{ spaces(2) }}<span class="y-kw">if</span> (discount &amp;&amp; Date.<span class="y-fn">parse</span>(discount.endsOn) &lt; Date.<span class="y-fn">now</span>()) {</code>
                </div>
                <div class="dl add">
                  <span class="dn">10</span><span class="ds">+</span><code>{{ spaces(4) }}<span class="y-kw">throw</span> <span class="y-fn">createError</span>({</code>
                </div>
                <div class="dl fold">
                  <span class="dn" /><span class="ds" /><code>… 2 lines</code>
                </div>
                <div class="dl add">
                  <span class="dn">13</span><span class="ds">+</span><code>{{ spaces(6) }}why: <span class="y-str">`${code} ended on ${discount.endsOn}`</span>,</code>
                </div>
                <div class="dl add">
                  <span class="dn">14</span><span class="ds">+</span><code>{{ spaces(6) }}fix: <span class="y-str">'Remove the code to pay full price'</span>,</code>
                </div>
                <div class="dl add">
                  <span class="dn">15</span><span class="ds">+</span><code>{{ spaces(4) }}})</code>
                </div>
                <div class="dl fold">
                  <span class="dn" /><span class="ds" /><code>… 3 lines</code>
                </div>
              </div>
            </div></div>
            <div class="t-u">
              <span class="pr">&gt;</span><p>SPRING24 doesn't work at checkout</p>
            </div>
            <div class="t-k">
              <p class="kh">
                <b>Bash</b><span class="pa">(</span><code><span class="x-bin">pnpm evlog logs errors</span> <span class="x-fl">--limit</span> 1</code><span class="pa">)</span>
              </p><div class="t-r">
                <p class="t-prod focal">
                  <span class="o o-row f"><span class="o-t">22:55:31</span><span class="o-sp">{{ spaces(2) }}</span><span>POST</span><span class="o-sp">{{ spaces(3) }}</span><span>/api/checkout</span><span class="o-sp">{{ spaces(26) }}</span><span class="o-err">400</span><span class="o-sp">{{ spaces(6) }}</span><span class="o-d">4ms</span><span class="o-sp">{{ spaces(2) }}</span><span class="o-f o-err"><span class="o-x" role="img" aria-label="✗" /> EvlogError: Discount expired · <span class="o-why">SPRING24 ended on 2026-11-30</span></span></span>
                </p>
              </div>
            </div>
            <div class="t-s c">
              <p>Nothing is broken: SPRING24 ended on 2026-11-30. Extend its endsOn in server/utils/discounts.ts to keep it running.</p>
            </div>
          </div>
        </div>
        <aside class="md" aria-label="The logging rules evlog init wrote into AGENTS.md, the ones the agent follows in the second turn">
          <header class="md-h">
            <b>AGENTS.md</b><span class="m">+40</span>
          </header>
          <div class="md-b">
            <div class="ml">
              <span class="mn">6</span><p><span class="m-p">##</span> <span class="m-b">Logging with evlog</span></p>
            </div>
            <div class="ml fold">
              <span class="mn" /><p>… 6 lines</p>
            </div>
            <div class="ml li">
              <span class="mn">13</span><p><span class="m-p">-</span><span>Get the request logger with <span class="m-p">`</span><span class="m-c">useLogger(event)</span><span class="m-p">`</span> (auto-imported) inside a <span class="m-p">`</span><span class="m-c">server/api</span><span class="m-p">`</span> handler.</span></p>
            </div>
            <div class="ml li band">
              <span class="mn">14</span><p><span class="m-p">-</span><span>Add context as you learn it: <span class="m-p">`</span><span class="m-c">log.set({ user: { id, plan }, cart: { items, total } })</span><span class="m-p">`</span>.</span></p>
            </div>
            <div class="ml fold">
              <span class="mn" /><p>… 7 lines</p>
            </div>
            <div class="ml">
              <span class="mn">22</span><p><span class="m-p">```ts</span></p>
            </div>
            <div class="ml">
              <span class="mn">23</span><p><span class="y-kw">throw</span> <span class="y-fn">createError</span>({</p>
            </div>
            <div class="ml fold">
              <span class="mn" /><p>… 2 lines</p>
            </div>
            <div class="ml band">
              <span class="mn">26</span><p>{{ spaces(2) }}why: <span class="y-str">'Card declined by the issuer'</span>,</p>
            </div>
            <div class="ml band">
              <span class="mn">27</span><p>{{ spaces(2) }}fix: <span class="y-str">'Use a different payment method'</span>,</p>
            </div>
            <div class="ml fold">
              <span class="mn" /><p>… 16 lines</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </section>
</template>

<style>
/* Onboarding a coding agent, in the terminal grammar of #agent: three turns of one session. The developer asks for
   evlog and the agent runs `npx evlog init`; asked for a feature, it writes the handler the way AGENTS.md says; told a
   code fails, it reads the event back with `evlog logs`. The AGENTS.md lines evlog wrote lie over the window beside the
   second turn, the one that follows them. The accent marks the event row that says why. */
.lp #onboard {
  .ob { position: relative; align-items: start; }
  .ob > .term { grid-column: 1 / span 11; grid-row: 1; }

  /* the window */
  .term { background: var(--ground); border-radius: var(--r-lg); box-shadow: var(--shadow-panel); font: var(--t-code); color: var(--fg-2); font-variant-ligatures: none; }
  .term-bar { display: flex; align-items: center; gap: var(--sp8); height: 40px; padding: 0 var(--sp16); border-radius: var(--r-lg) var(--r-lg) 0 0; background: var(--surface); box-shadow: inset 0 -1px var(--edge); }
  .term-bar i { width: 12px; height: 12px; border-radius: 50%; background: var(--rule-2); }
  .term-bar p { margin-left: var(--sp8); color: var(--fg-3-lift); }
  .term-body { display: flex; flex-direction: column; gap: var(--sp16); padding: var(--sp24) var(--sp24) var(--sp20); }
  .term p, .term code { font: inherit; color: inherit; white-space: pre; }

  /* the developer's turn */
  .t-u { display: grid; grid-template-columns: 24px minmax(0, 1fr); padding: var(--sp8) var(--sp12) var(--sp8) 0; border-radius: var(--r-sm); background: var(--surface-2); color: var(--fg); }
  .t-u .pr { text-align: center; color: var(--fg-3-lift); }
  /* the agent's words and its tool calls share one marker column */
  .t-s, .t-k { display: grid; grid-template-columns: 24px minmax(0, 1fr); }
  .t-s::before, .t-k::before { content: ""; width: 6px; height: 6px; margin: 7px 0 0 9px; border-radius: 50%; background: var(--fg-3); }
  .t-k::before { background: var(--diff-add-mark); }
  .t-s.c p { color: var(--fg); }
  .t-k > * { grid-column: 2; }
  .kh b { font-weight: 400; color: var(--fg); }
  .kh .pa, .kh .x-fl { color: var(--fg-3); }
  .kh .x-bin { color: var(--fg); }
  /* what a tool returned hangs off a corner gutter under the call */
  .t-r { position: relative; margin-top: var(--sp4); padding-left: var(--sp24); --corner: 10px; }
  .t-r::before { content: ""; position: absolute; left: var(--sp8); top: 0; width: 8px; height: var(--corner); border: solid var(--line); border-width: 0 0 1px 1px; }
  .t-r:has(> .t-prod:first-child) { --corner: 18px; }
  .n-add { color: var(--diff-add-fg); }
  .n-del { color: var(--diff-del-fg); }

  /* what evlog printed: its own inset surface, in the colours the CLI paints (bold, dim, green ✓, red errors) */
  .t-prod { width: max-content; max-width: 100%; padding: var(--sp8) var(--sp12); border-radius: var(--r-sm); background: var(--surface); --fg-3: var(--fg-3-lift); }
  .t-prod .o { display: block; min-height: 20px; }
  .o-dim, .o-row .o-t, .o-row .o-d { color: var(--fg-3); }
  .o-hi { color: var(--fg); }
  .o-ok { color: var(--diff-add-fg); }
  .o-err { color: var(--diff-del-fg); }
  /* the cross the CLI prints before an error summary, drawn on a one-character box */
  .o-x { position: relative; display: inline-block; width: 1ch; height: 1em; vertical-align: -.1em; }
  .o-x::before, .o-x::after { content: ""; position: absolute; left: 50%; top: 50%; width: 1px; height: 9px; margin: -4.5px 0 0 -.5px; background: currentColor; transform: rotate(45deg); }
  .o-x::after { transform: rotate(-45deg); }
  /* the row that answers: the system's focus mark, a dot in a ring, in an indent every line of the block shares */
  .t-prod.focal .o { padding-left: var(--sp24); }
  .o-row.f { position: relative; }
  .o-row.f::before, .o-row.f::after { content: ""; position: absolute; border-radius: 50%; }
  .o-row.f::before { left: 4.5px; top: 7px; width: 6px; height: 6px; background: var(--accent); }
  .o-row.f::after { left: 0; top: 2.5px; width: 15px; height: 15px; box-shadow: inset 0 0 0 1px var(--accent-ring); }
  .o-why { color: var(--fg); }

  /* the diff: line numbers, signs, tinted rows; syntax colour for keywords, strings and calls */
  /* the ring is drawn over the rows: an inset shadow on the box itself would sit under their tints */
  .t-diff { position: relative; width: max-content; max-width: 100%; margin-top: var(--sp8); padding: var(--sp4) 0; border-radius: var(--r-sm); }
  .t-diff::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px var(--edge); pointer-events: none; }
  .dl { display: grid; grid-template-columns: 4ch 3ch minmax(0, 1fr); padding-right: var(--sp16); }
  .dl .dn { text-align: right; color: var(--fg-3); }
  .dl .ds { text-align: center; }
  .dl code { color: var(--fg-2); }
  .dl.add { background: var(--diff-add-bg); }
  .dl.add .dn { color: var(--diff-add-fg); }
  .dl.add .ds { color: var(--diff-add-mark); }
  .dl.add code { color: var(--fg); }
  .dl.del { background: var(--diff-del-bg); }
  .dl.del .dn { color: var(--diff-del-fg); }
  .dl.del .ds { color: var(--diff-del-mark); }
  .dl.fold code { color: var(--fg-3); }
  .y-kw { color: var(--syn-kw); }
  .y-str { color: var(--syn-str); }
  .y-fn { color: var(--syn-fn); }

  /* AGENTS.md as evlog init wrote it: the source, numbered as in the file, soft-wrapped; markdown marks dim */
  .md { grid-column: 8 / -1; grid-row: 1; z-index: 2; background: var(--surface-2); border-radius: var(--r-lg); box-shadow: var(--shadow-pop); font: var(--t-code); color: var(--fg-2); --fg-3: var(--fg-3-lift); }
  .md-h { display: flex; align-items: center; gap: var(--sp8); height: 40px; padding: 0 var(--sp16); box-shadow: inset 0 -1px var(--edge); white-space: nowrap; }
  .md-h b { font-weight: 400; color: var(--fg); }
  .md-h .m { margin-left: auto; color: var(--diff-add-fg); }
  .md-b { padding: var(--sp8) 0 var(--sp12); }
  .ml { display: grid; grid-template-columns: 3ch minmax(0, 1fr); column-gap: var(--sp12); padding: 0 var(--sp16); }
  .ml .mn { text-align: right; color: var(--fg-3); }
  .ml p { min-height: 20px; white-space: pre-wrap; }
  .ml.li p { display: grid; grid-template-columns: 2ch minmax(0, 1fr); }
  .ml.band { background: var(--band); }
  .ml.fold p { color: var(--fg-3); }
  .m-p, .m-u { color: var(--fg-3); }
  .m-b, .m-c { color: var(--fg); }

  /* once on enter: the focus mark lands on the row */
  .mo &:not(.in) .o-row.f::before, .mo &:not(.in) .o-row.f::after { opacity: 0; transform: scale(.4); }
  .mo &.in .o-row.f::before { transition: opacity .4s var(--ease) .3s, transform .4s var(--ease) .3s; }
  .mo &.in .o-row.f::after { transition: opacity .5s var(--ease) .5s, transform .5s var(--ease) .5s; }

  /* from 1264 the AGENTS.md card lies over the window's right side, its top on the agent's first line of the second
     turn, and hangs one column past the window */
  @media (min-width: 1264px) {
    .t-s.cue { anchor-name: --ob-cue; }
    .md { position: absolute; top: anchor(--ob-cue top); left: 0; right: 0; }
  }
  /* under 1264 the window fits the grid, its lines wrap at the column, and the card hangs off its bottom edge, inset
     from the window's right edge so the two rings never meet on one line */
  @media (max-width: 1263px) {
    .ob > .term { grid-column: 1 / -1; }
    .term p, .term code { white-space: pre-wrap; }
    .kh code, .o-dim { overflow-wrap: anywhere; }
    .md { grid-column: 6 / span 6; grid-row: 2; margin-top: calc(-1 * var(--sp8)); }
  }
  @media (max-width: 860px) {
    .term-body { padding: var(--sp20) var(--sp12); }
    .t-u, .t-s, .t-k { grid-template-columns: 20px minmax(0, 1fr); }
    .t-s::before, .t-k::before { margin-left: 7px; }
    .t-r { padding-left: var(--sp16); }
    .t-r::before { left: var(--sp4); width: 6px; }
    .kh code { word-break: break-all; }
    .t-prod { padding: var(--sp8); }
    .t-prod.focal .o { padding-left: var(--sp20); }
    .t-prod .o-row { display: flex; flex-wrap: wrap; column-gap: var(--sp8); }
    .o-row .o-sp { display: none; }
    .o-row .o-f { flex-basis: 100%; }
    .dl { grid-template-columns: 3ch 2ch minmax(0, 1fr); padding-right: var(--sp8); }
    .md { grid-column: 1 / -1; margin: calc(-1 * var(--sp8)) var(--sp16) 0; }
    .ml { column-gap: var(--sp8); padding: 0 var(--sp12); }
    .md-h { padding: 0 var(--sp12); }
  }
}
</style>
