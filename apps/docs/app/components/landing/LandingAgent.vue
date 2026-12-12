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
  <section id="agent" ref="root" class="sec" data-section="landing-agent">
    <div class="wrap">
      <div class="ag g12">
        <header class="sh">
          <p class="lbl">
            Coding agents
          </p>
          <h2>Hand the fix to your coding agent</h2>
          <p class="lede">
            Checkout got slow in eu-west-1 after a deploy. <code>evlog logs</code> reads production as wide events, so your coding agent filters by the field that explains the slowdown before it opens a&nbsp;file.
          </p>
        </header>
        <aside class="ev" aria-label="One slow checkout in eu-west-1 as a production wide event, the kind the agent reads">
          <header class="ev-h">
            <span>production</span><span class="sep">·</span><b>POST /api/checkout</b><span class="sep">·</span><span class="rid">d2836575</span><span class="m">200 · 1.90s</span>
          </header>
          <dl>
            <div class="fd">
              <dt>requestId</dt><dd>d2836575-3cb1-4280-9b06-758295899694</dd>
            </div>
            <div class="fd">
              <dt>user.id</dt><dd>usr_c7ee</dd>
            </div>
            <div class="fd">
              <dt>user.plan</dt><dd>free</dd>
            </div>
            <div class="fd">
              <dt>cart.items</dt><dd>3</dd>
            </div>
            <div class="fd">
              <dt>cart.total</dt><dd>95</dd>
            </div>
            <div class="fd">
              <dt>cart.currency</dt><dd>EUR</dd>
            </div>
            <div class="fd hit">
              <dt>tax.cache</dt><dd>miss</dd>
            </div>
            <div class="fd">
              <dt>tax.country</dt><dd>DE</dd>
            </div>
            <div class="fd">
              <dt>tax.lookupMs</dt><dd>1525</dd>
            </div>
            <div class="fd">
              <dt>commitHash</dt><dd>a41f9c2e7d0b5c93f1a6e8b24d07c5a9e3f1b6d2</dd>
            </div>
            <div class="fd">
              <dt>region</dt><dd>eu-west-1</dd>
            </div>
          </dl>
        </aside>
        <div class="ag-win">
          <div class="term" role="figure" aria-label="A coding agent session in a terminal: the developer asks for a fix, the agent reads the slow checkouts in eu-west-1 with evlog logs, counts them again with tax.cache=miss and gets the same number, then changes the cache key in server/utils/tax.ts">
            <div class="term-bar" aria-hidden="true">
              <i /><i /><i /><p>~/shop</p>
            </div>
            <div class="term-body">
              <div class="t-u">
                <span class="pr">&gt;</span><p>checkout got slow in eu-west-1 after a41f9c2, fix it</p>
              </div>
              <div class="t-s">
                <p>Reading the slow checkouts in eu-west-1 since the deploy.</p>
              </div>
              <div class="t-k">
                <p class="kh">
                  <b>Bash</b><span class="pa">(</span><code><span class="x-bin">pnpm</span> <span class="x-bin">evlog</span> <span class="x-bin">logs</span> <span class="x-bin">slow</span> <span class="x-fl">--path</span> /api/checkout <span class="x-fl">--where</span> region=eu-west-1 <span class="x-fl">--since</span> 50m <span class="x-fl">--limit</span> 4</code><span class="pa">)</span>
                </p><div class="t-r">
                  <p class="t-prod">
                    <span class="o o-cy">Vercel prj_shop (production) · 2026-12-08 13:58 → 2026-12-08 14:48 UTC</span><span class="o o-dim">4 of 2914 events · vercel prj_shop (production) · slower than 500ms · region=eu-west-1 · since 2026-12-08T13:58:00.000Z</span><span class="o o-row"><span class="o-t">14:10:42</span><span class="o-sp">{{ spaces(2) }}</span><span>POST</span><span class="o-sp">{{ spaces(3) }}</span><span>/api/checkout</span><span class="o-sp">{{ spaces(26) }}</span><span class="o-ok">200</span><span class="o-sp">{{ spaces(4) }}</span><span class="o-d">2.14s</span><span class="o-sp">{{ spaces(2) }}</span><span class="o-f">user.id=usr_7016 cart.items=5 <span class="o-hi">tax.cache=miss</span></span></span><span class="o o-row"><span class="o-t">14:35:23</span><span class="o-sp">{{ spaces(2) }}</span><span>POST</span><span class="o-sp">{{ spaces(3) }}</span><span>/api/checkout</span><span class="o-sp">{{ spaces(26) }}</span><span class="o-ok">200</span><span class="o-sp">{{ spaces(4) }}</span><span class="o-d">2.11s</span><span class="o-sp">{{ spaces(2) }}</span><span class="o-f">user.id=usr_58ec cart.items=5 <span class="o-hi">tax.cache=miss</span></span></span><span class="o o-row"><span class="o-t">14:27:07</span><span class="o-sp">{{ spaces(2) }}</span><span>POST</span><span class="o-sp">{{ spaces(3) }}</span><span>/api/checkout</span><span class="o-sp">{{ spaces(26) }}</span><span class="o-ok">200</span><span class="o-sp">{{ spaces(4) }}</span><span class="o-d">2.08s</span><span class="o-sp">{{ spaces(2) }}</span><span class="o-f">user.id=usr_e30b cart.items=3 <span class="o-hi">tax.cache=miss</span></span></span><span class="o o-row"><span class="o-t">14:35:42</span><span class="o-sp">{{ spaces(2) }}</span><span>POST</span><span class="o-sp">{{ spaces(3) }}</span><span>/api/checkout</span><span class="o-sp">{{ spaces(26) }}</span><span class="o-ok">200</span><span class="o-sp">{{ spaces(4) }}</span><span class="o-d">2.04s</span><span class="o-sp">{{ spaces(2) }}</span><span class="o-f">user.id=usr_e927 cart.items=2 <span class="o-hi">tax.cache=miss</span></span></span><span class="o o-fold">… +2 lines</span>
                  </p>
                </div>
              </div>
              <div class="t-s">
                <p>All four missed the tax cache. Counting the slow ones that did:</p>
              </div>
              <div class="t-k">
                <p class="kh">
                  <b>Bash</b><span class="pa">(</span><code><span class="x-bin">pnpm</span> <span class="x-bin">evlog</span> <span class="x-bin">logs</span> <span class="x-bin">slow</span> <span class="x-fl">--path</span> /api/checkout <span class="x-fl">--where</span> region=eu-west-1 <span class="x-fl">--where</span> <span class="x-new">tax.cache=miss</span> <span class="x-fl">--since</span> 50m <span class="x-fl">--json</span> <span class="x-fl">|</span> <span class="x-bin">jq</span> .matched</code><span class="pa">)</span>
                </p><div class="t-r">
                  <div class="t-prod focal">
                    <p>2914</p>
                  </div>
                </div>
              </div>
              <div class="t-s c">
                <p>Same count: all 2,914 slow checkouts in eu-west-1 missed the tax cache.</p>
              </div>
              <div class="t-k">
                <p class="kh">
                  <b>Read</b><span class="pa">(</span>server/utils/tax.ts<span class="pa">)</span>
                </p><div class="t-r">
                  <p class="dim">
                    <span>17 lines</span>
                  </p>
                </div>
              </div>
              <div class="t-s">
                <p>The cache key holds the cart id, so no two checkouts share an entry. Keying it by country.</p>
              </div>
              <div class="t-k"><p class="kh">
                <b>Update</b><span class="pa">(</span>server/utils/tax.ts<span class="pa">)</span>
              </p><div class="t-r"><p><span class="n-add">+1</span> <span class="n-del">-1</span></p>
                <div class="t-diff">
                  <div class="dl ctx">
                    <span class="dn">6</span><span class="ds">{{ spaces(1) }}</span><code><span class="y-kw">export</span> <span class="y-kw">async</span> <span class="y-kw">function</span> <span class="y-fn">vatRate</span>(log: RequestLogger, cart: Cart): Promise&lt;number&gt; {</code>
                  </div>
                  <div class="dl del">
                    <span class="dn">7</span><span class="ds">-</span><code>{{ spaces(2) }}<span class="y-kw">const</span> key = <span class="y-str">`${cart.country}:${cart.id}`</span></code>
                  </div>
                  <div class="dl add">
                    <span class="dn">7</span><span class="ds">+</span><code>{{ spaces(2) }}<span class="y-kw">const</span> key = cart.country</code>
                  </div>
                  <div class="dl ctx">
                    <span class="dn">8</span><span class="ds">{{ spaces(1) }}</span><code>{{ spaces(2) }}<span class="y-kw">const</span> cached = rates.<span class="y-fn">get</span>(key)</code>
                  </div>
                </div>
              </div></div>
              <div class="t-s c">
                <p>Done. The VAT rate is now cached per country, so checkouts share one lookup per country.</p>
              </div>
            </div>
            <div class="t-in" aria-hidden="true">
              <span class="pr">&gt;</span><i /></div>
            <p class="t-st">
              <span>1 file changed</span><span class="n-add">+1</span> <span class="n-del">-1</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style>
/* One coding-agent session in a terminal window, and over its title bar one of the slow eu-west-1 checkouts it reads.
   Grammar, one treatment per role: the developer's turn sits on a band; the agent's words hang off a dot; a tool call
   is a name and its arguments; what a tool returned hangs off a corner gutter, and what evlog returned is set on its
   own inset surface in the CLI's own colours; the diff is tinted. The accent marks the one count that answers.
   From 1264 the window runs past the viewport's right edge and fades there; no line of the session reaches the fade. */
.lp #agent {
  overflow-x: clip;
  .ag { align-items: start; }
  .ag > .sh { grid-column: 1 / span 7; grid-row: 1; display: block; }
  .ag > .sh h2 { padding-right: 0; }
  .ag > .sh .lede { margin-top: var(--sp24); }

  /* the production event: the hero's slow checkout, field for field */
  .ev { grid-column: 8 / -1; grid-row: 1 / span 2; z-index: 2; position: relative; background: var(--surface-2); border-radius: var(--r-lg); box-shadow: var(--shadow-pop); font: var(--t-code); --fg-3: var(--fg-3-lift); }
  .ev-h { display: flex; align-items: center; gap: var(--sp8); height: 40px; padding: 0 var(--sp16); box-shadow: inset 0 -1px var(--rule-2); color: var(--fg-2); white-space: nowrap; }
  .ev-h b { font-weight: 400; color: var(--fg); }
  .ev-h .sep { color: var(--fg-3); }
  .ev-h .m { margin-left: auto; color: var(--fg-3); }
  .ev dl { padding: var(--sp8) 0 var(--sp12); }
  .fd { display: grid; grid-template-columns: 13ch minmax(0, 1fr); column-gap: var(--sp16); padding: 0 var(--sp16); }
  .fd dt { color: var(--fg-3); }
  .fd dd { color: var(--fg); word-break: break-all; }
  .fd.hit { background: var(--band); }

  /* the window; a wrapper carries the edge fade, with room for the window's shadow inside its own box */
  .ag-win { grid-column: 1 / -1; grid-row: 2; margin: calc(var(--fig) - var(--sp48)) 0 calc(-1 * var(--sp48)) calc(-1 * var(--sp48)); padding: var(--sp48) 0 var(--sp48) var(--sp48); --fade: 160px;
    margin-right: calc(-1 * ((100vw - min(100vw, var(--wrap) + 2 * var(--pad))) / 2 + var(--pad)) - 1px); }
  .term { background: var(--ground); border-radius: var(--r-lg) 0 0 var(--r-lg); box-shadow: var(--shadow-panel); font: var(--t-code); color: var(--fg-2); font-variant-ligatures: none; }
  .term-bar { display: flex; align-items: center; gap: var(--sp8); height: 40px; padding: 0 var(--sp16); border-radius: var(--r-lg) 0 0 0; background: var(--surface); box-shadow: inset 0 -1px var(--rule-2); }
  .term-bar i { width: 12px; height: 12px; border-radius: 50%; background: var(--rule-2); }
  .term-bar p { margin-left: var(--sp8); color: var(--fg-3-lift); }
  .term-body { display: flex; flex-direction: column; gap: var(--sp16); padding: var(--sp24) var(--sp24) var(--sp20); }
  .term p, .term code { font: inherit; color: inherit; white-space: pre; }

  /* the developer's turn */
  .t-u { display: grid; grid-template-columns: 24px minmax(0, 1fr); padding: var(--sp8) var(--sp12) var(--sp8) 0; border-radius: var(--r-sm); background: var(--surface-2); color: var(--fg); }
  .t-u .pr, .t-in .pr { text-align: center; color: var(--fg-3-lift); }
  /* the agent's words and its tool calls share one marker column */
  .t-s, .t-k { display: grid; grid-template-columns: 24px minmax(0, 1fr); }
  .t-s::before, .t-k::before { content: ""; width: 6px; height: 6px; margin: 7px 0 0 9px; border-radius: 50%; background: var(--fg-3); }
  .t-k::before { background: var(--diff-add-mark); }
  .t-s.c p { color: var(--fg); }
  .t-k > * { grid-column: 2; }
  .kh b { font-weight: 400; color: var(--fg); }
  .kh .pa, .kh .x-fl { color: var(--fg-3); }
  .kh .x-bin, .kh .x-new { color: var(--fg); }
  /* what a tool returned hangs off a corner gutter under the call */
  .t-r { position: relative; margin-top: var(--sp4); padding-left: var(--sp24); --corner: 10px; }
  .t-r::before { content: ""; position: absolute; left: var(--sp8); top: 0; width: 8px; height: var(--corner); border: solid var(--line); border-width: 0 0 1px 1px; }
  .t-r:has(> .t-prod:first-child) { --corner: 18px; }
  .t-r .dim { color: var(--fg-3); }
  .n-add { color: var(--diff-add-fg); }
  .n-del { color: var(--diff-del-fg); }

  /* what evlog printed: its own inset surface, in the colours the CLI paints (cyan banner, dim meta, green 2xx) */
  .t-prod { width: max-content; max-width: 100%; padding: var(--sp8) var(--sp12); border-radius: var(--r-sm); background: var(--surface); --fg-3: var(--fg-3-lift); }
  .t-prod .o { display: block; min-height: 20px; }
  .o-cy { color: var(--syn-str); }
  .o-dim, .o-row .o-t, .o-row .o-d { color: var(--fg-3); }
  .o-row .o-ok { color: var(--diff-add-fg); }
  .o-row .o-hi { color: var(--fg); }
  .o-fold { color: var(--fg-3); }
  /* the count that answers: the system's focus mark, a dot in a ring */
  .t-prod.focal p { position: relative; padding-left: 24px; color: var(--fg); }
  .t-prod.focal p::before, .t-prod.focal p::after { content: ""; position: absolute; border-radius: 50%; }
  .t-prod.focal p::before { left: 4.5px; top: 7px; width: 6px; height: 6px; background: var(--accent); }
  .t-prod.focal p::after { left: 0; top: 2.5px; width: 15px; height: 15px; box-shadow: inset 0 0 0 1px var(--accent-ring); }

  /* the diff: line numbers, signs, tinted rows; syntax colour only for keywords and strings */
  /* a row's tint paints over the box's inset ring, so each row draws the ring's two sides again over its own tint */
  .t-diff { width: max-content; max-width: 100%; margin-top: var(--sp8); padding: var(--sp4) 0; border-radius: var(--r-sm); box-shadow: inset 0 0 0 1px var(--edge); }
  .dl { display: grid; grid-template-columns: 4ch 3ch minmax(0, 1fr); padding-right: var(--sp16); box-shadow: inset 1px 0 var(--edge), inset -1px 0 var(--edge); }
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
  .y-kw { color: var(--syn-kw); }
  .y-str { color: var(--syn-str); }
  .y-fn { color: var(--syn-fn); }

  /* the idle input and the status line under it */
  .t-in { display: grid; grid-template-columns: 24px minmax(0, 1fr); align-items: center; height: 40px; margin: 0 var(--sp24); border-radius: var(--r-sm); box-shadow: inset 0 0 0 1px var(--edge); }
  .t-in i { width: 7px; height: 16px; background: var(--fg-3); }
  .t-st { display: flex; gap: var(--sp8); padding: var(--sp8) var(--sp24) var(--sp16); color: var(--fg-3); }

  /* once on enter: the focus mark lands on the count */
  .mo &:not(.in) .t-prod.focal p::before, .mo &:not(.in) .t-prod.focal p::after { opacity: 0; transform: scale(.4); }
  .mo &.in .t-prod.focal p::before { transition: opacity .4s var(--ease) .3s, transform .4s var(--ease) .3s; }
  .mo &.in .t-prod.focal p::after { transition: opacity .5s var(--ease) .5s, transform .5s var(--ease) .5s; }

  @media (min-width: 1264px) {
    .ag-win { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent); mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent); }
  }
  /* under 1264 the window fits the grid, its lines wrap at the column, and the event hangs off its bottom-right corner */
  @media (max-width: 1263px) {
    .ag > .sh { grid-column: 1 / -1; }
    .ag-win { margin: var(--fig) 0 0; padding: 0; }
    .term, .term-bar { border-radius: var(--r-lg) var(--r-lg) 0 0; }
    .term { border-radius: var(--r-lg); }
    .term p, .term code { white-space: pre-wrap; }
    .kh code, .o-cy, .o-dim { overflow-wrap: anywhere; }
    .ev { grid-column: 6 / -1; grid-row: 3; margin-top: calc(-1 * var(--sp8)); }
  }
  @media (max-width: 860px) {
    .ag > .sh .lede { margin-top: var(--sp16); }
    .term-body { padding: var(--sp20) var(--sp12) var(--sp20); }
    .t-u, .t-s, .t-k, .t-in { grid-template-columns: 20px minmax(0, 1fr); }
    .t-s::before, .t-k::before { margin-left: 7px; }
    .t-r { padding-left: var(--sp16); }
    .t-r::before { left: var(--sp4); width: 6px; }
    .kh code { word-break: break-all; }
    .t-prod { padding: var(--sp8); }
    .t-prod .o-row { display: flex; flex-wrap: wrap; column-gap: var(--sp8); }
    .o-row .o-sp { display: none; }
    .o-row .o-f { flex-basis: 100%; }
    .dl { grid-template-columns: 3ch 2ch minmax(0, 1fr); padding-right: var(--sp8); }
    .t-in { margin: 0 var(--sp12); }
    .t-st { padding: var(--sp8) var(--sp12) var(--sp16); }
    .ev { grid-column: 1 / -1; margin: calc(-1 * var(--sp8)) 0 0 var(--sp16); }
    .fd { column-gap: var(--sp8); padding: 0 var(--sp12); }
    .ev-h { padding: 0 var(--sp12); }
    .ev-h .m { display: none; }
  }
}
</style>
