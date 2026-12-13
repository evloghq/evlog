<script setup lang="ts">
import { afterFonts, spaces, wholeWidth } from '~/utils/landing/dom'

const fields = [
  { key: 'user', value: 'usr_c7ee', detail: 'Free plan', line: 6 },
  { key: 'cart', value: '3 items', detail: '€95.00 total', line: 9 },
  { key: 'tax', value: 'DE', detail: '19% VAT', line: 12 },
]
const pinned = ref('')
const preview = ref<string>()
const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}

function previewField(event: PointerEvent) {
  if (event.pointerType !== 'touch' && event.target instanceof Element) {
    preview.value = event.target.closest<HTMLElement>('[data-k]')?.dataset.k
  }
}

onMounted(() => {
  const el = root.value!
  // a name sets its item's width; whole pixels keep every mark after it on the device grid
  stop = afterFonts(() => wholeWidth(el.querySelectorAll<HTMLElement>('.fw li')))
})
onBeforeUnmount(() => stop())
</script>

<template>
  <section id="core" ref="root" class="sec" data-section="landing-core">
    <div class="wrap">
      <header class="sh g12">
        <LandingTopic topic="core" />
        <h2>One wide event per&nbsp;request</h2>
        <p class="lede">
          Each <code>log.set()</code> adds context to the same event. If payment fails, <code>createError()</code> puts the reason and the fix alongside the user, cart, and tax rate.
        </p>
      </header>

      <div
        class="fig g12 cf"
        :data-active="pinned || preview"
        @pointerover="previewField"
        @pointerleave="preview = undefined"
        @keydown.esc="pinned = ''"
      >
        <div class="ed" aria-label="Nuxt checkout handler">
          <div class="bar">
            <i aria-hidden="true" />server/api/checkout.post.ts <span>3 log.set() calls</span>
          </div>
          <pre class="src"><span class="cl" style="--i:0"><span class="n">1</span><code><span class="kw">import</span> <span class="p">{</span> createError <span class="p">}</span> <span class="kw">from</span> <span class="s">'evlog'</span></code></span><span class="cl" style="--i:0"><span class="n">2</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:0"><span class="n">3</span><code><span class="kw">export</span> <span class="kw">default</span> <span class="fn">defineEventHandler</span><span class="p">(</span><span class="kw">async</span> <span class="p">(</span>event<span class="p">)</span> <span class="p">=&gt;</span> <span class="p">{</span></code></span><span class="cl" style="--i:2"><span class="n">4</span><code>  <span class="kw">const</span> log <span class="p">=</span> <span class="fn">useLogger</span><span class="p">(</span>event<span class="p">)</span></code></span><span class="cl" style="--i:2"><span class="n">5</span><code>  <span class="kw">const</span> <span class="p">{</span> user <span class="p">}</span> <span class="p">=</span> <span class="kw">await</span> <span class="fn">requireUserSession</span><span class="p">(</span>event<span class="p">)</span></code></span><span class="cl m" data-k="user" style="--i:2"><span class="n">6</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">user</span><span class="p">:</span> <span class="p">{</span> <span class="ky">id</span><span class="p">:</span> user<span class="p">.</span>id<span class="p">,</span> <span class="ky">plan</span><span class="p">:</span> user<span class="p">.</span>plan <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">7</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">8</span><code>  <span class="kw">const</span> cart <span class="p">=</span> <span class="kw">await</span> <span class="fn">getCart</span><span class="p">(</span>user<span class="p">.</span>id<span class="p">)</span></code></span><span class="cl m" data-k="cart" style="--i:2"><span class="n">9</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">cart</span><span class="p">:</span> <span class="p">{</span> <span class="ky">items</span><span class="p">:</span> cart<span class="p">.</span>items<span class="p">.</span>length<span class="p">,</span> <span class="ky">total</span><span class="p">:</span> cart<span class="p">.</span>total <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">10</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">11</span><code>  <span class="kw">const</span> tax <span class="p">=</span> <span class="kw">await</span> <span class="fn">getVatRate</span><span class="p">(</span>user<span class="p">.</span>country<span class="p">)</span></code></span><span class="cl m" data-k="tax" style="--i:2"><span class="n">12</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">tax</span><span class="p">:</span> <span class="p">{</span> <span class="ky">country</span><span class="p">:</span> tax<span class="p">.</span>country<span class="p">,</span> <span class="ky">rate</span><span class="p">:</span> tax<span class="p">.</span>rate <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">13</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">14</span><code>  <span class="kw">const</span> payment <span class="p">=</span> <span class="kw">await</span> <span class="fn">chargeCard</span><span class="p">(</span>cart<span class="p">,</span> tax<span class="p">)</span></code></span><span class="cl" style="--i:2"><span class="n">15</span><code>  <span class="kw">if</span> <span class="p">(</span>payment<span class="p">.</span>declined<span class="p">)</span> <span class="p">{</span></code></span><span class="cl th" style="--i:4"><span class="n">16</span><code>    <span class="kw">throw</span> <span class="fn">createError</span><span class="p">({</span></code></span><span class="cl" style="--i:6"><span class="n">17</span><code>      <span class="ky">status</span><span class="p">:</span> 402<span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">18</span><code>      <span class="ky">code</span><span class="p">:</span> <span class="s">'PAYMENT_DECLINED'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">19</span><code>      <span class="ky">message</span><span class="p">:</span> <span class="s">'Payment failed'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">20</span><code>      <span class="ky">why</span><span class="p">:</span> <span class="s">'Card declined by issuer'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">21</span><code>      <span class="ky">fix</span><span class="p">:</span> <span class="s">'Try a different payment method'</span><span class="p">,</span></code></span><span class="cl" style="--i:4"><span class="n">22</span><code>    <span class="p">})</span></code></span><span class="cl" style="--i:2"><span class="n">23</span><code>  <span class="p">}</span></code></span><span class="cl" style="--i:0"><span class="n">24</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">25</span><code>  <span class="kw">return</span> <span class="p">{</span> <span class="ky">orderId</span><span class="p">:</span> payment<span class="p">.</span>orderId <span class="p">}</span></code></span><span class="cl" style="--i:0"><span class="n">26</span><code><span class="p">})</span></code></span></pre>
        </div>

        <aside id="errors" class="tm" aria-label="The dev terminal: the one event this request printed">
          <div class="request" data-focal>
            <div class="route">
              <strong>POST</strong> /api/checkout
              <span>402</span> 1.20s
            </div>
            <div class="fields" role="group" aria-label="Highlight a field in the handler and terminal">
              <p>Card declined by issuer</p>
              <button
                v-for="field in fields"
                :key="field.key"
                type="button"
                :data-k="field.key"
                :aria-pressed="pinned === field.key"
                @focus="preview = field.key"
                @blur="preview = undefined"
                @pointerdown="preview = undefined"
                @click="pinned = pinned === field.key ? '' : field.key"
              >
                <b>{{ field.key }}</b>
                <span>{{ field.value }}</span>
                <span>{{ field.detail }}</span>
                <span>L{{ field.line }}</span>
              </button>
            </div>
          </div>
          <div class="bar">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            ><path d="m2 4 4 4-4 4M8 12h6" /></svg>
            pnpm dev <span>1 wide event</span>
          </div>
          <pre class="out"><span class="tl" style="--hang:5"><span class="d">14:02:02.082</span> <span class="e">ERROR</span> <span class="k">[shop]</span> POST /api/checkout <span class="e">402</span> <span class="d">in 1.20s</span></span><span class="tl" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">error:</span> <span class="e">Payment failed</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="d">at Object.handler (server/api/checkout.post.ts:16)</span></span><span class="tl" style="--hang:10"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="d">{{ spaces(1) }}</span> <span class="d">15</span> <span class="t">┃</span> <span class="d">  if (payment.declined) {</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="e">❯</span> <span class="e">16</span> <span class="t">┃</span> <span class="d">    throw createError({</span></span><span class="tl" style="--hang:10"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="d">{{ spaces(1) }}</span> <span class="d">17</span> <span class="t">┃</span> <span class="d">      status: 402,</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="d">Code:</span> PAYMENT_DECLINED</span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="why">Why:</span> Card declined by issuer</span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r e" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  └─</span> <span class="fix">Fix:</span> Try a different payment method</span><span class="tl" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">requestId:</span> 3e414dd1-2445-4b97-96c0-626fcb24bc25</span><span class="tl m" data-k="user" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">user:</span> id=usr_c7ee plan=free</span><span class="tl m" data-k="cart" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">cart:</span> items=3 total=95.00</span><span class="tl m" data-k="tax" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">tax:</span> country=DE rate=0.19</span><span class="tl" style="--hang:5"><i class="r e" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">└─</span> <span class="k">region:</span> eu-west-1</span></pre>
        </aside>
      </div>

      <div class="fw">
        <p>One integration per framework. Handlers call the same <code>useLogger()</code> and <code>log.set()</code> in each.</p>
        <ul aria-label="Framework integrations">
          <li><i style="--src:url(/landing/frameworks/nuxt-mark.svg);--w:20px;--h:13px;--bw:20px;--mx:0px;--my:3.5px" />Nuxt</li><li><i style="--src:url(/landing/frameworks/next-mark.svg);--w:14.5px;--h:14.5px;--bw:15px;--mx:0.5px;--my:3px" />Next.js</li><li><i style="--src:url(/landing/frameworks/nitro-mark.svg);--w:14.5px;--h:14.5px;--bw:15px;--mx:0.5px;--my:3px" />Nitro</li><li><i style="--src:url(/landing/frameworks/sveltekit-mark.svg);--w:14.5px;--h:17.5px;--bw:15px;--mx:0.5px;--my:1.5px" />SvelteKit</li><li><i style="--src:url(/landing/frameworks/react-router-mark.svg);--w:24px;--h:13px;--bw:24px;--mx:0px;--my:3.5px" />React Router</li><li><i style="--src:url(/landing/frameworks/nestjs-mark.svg);--w:15.5px;--h:15.5px;--bw:16px;--mx:0.5px;--my:2.5px" />NestJS</li><li><i style="--src:url(/landing/frameworks/hono-mark.svg);--w:15px;--h:19px;--bw:15px;--mx:0px;--my:0.5px" />Hono</li><li><i style="--src:url(/landing/frameworks/express-mark.svg);--w:21px;--h:15.5px;--bw:21px;--mx:0px;--my:2.5px" />Express</li><li><i style="--src:url(/landing/frameworks/fastify-mark.svg);--w:20.5px;--h:13px;--bw:21px;--mx:0.5px;--my:3.5px" />Fastify</li><li><i style="--src:url(/landing/frameworks/elysia-mark.svg);--w:14px;--h:18px;--bw:14px;--mx:0px;--my:1px" />Elysia</li><li><i style="--src:url(/landing/frameworks/orpc-mark.svg);--w:15px;--h:15px;--bw:15px;--mx:0px;--my:2.5px" />oRPC</li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style>
.lp #core {
  .cf { --lh: 22px; }

  .ed, .tm { --fg-3: var(--fg-3-lift); --pi: var(--sp20); border-radius: var(--r-lg); font: var(--t-code); color: var(--fg-2); }
  .ed { grid-column: 1 / span 6; background: var(--surface); box-shadow: var(--shadow-panel); }
  .tm { grid-column: 7 / span 6; display: flex; flex-direction: column; background: var(--surface-2); box-shadow: var(--shadow-pop); scroll-margin-top: calc(var(--nav-height) + var(--sp16)); }
  .request {
    flex: 1;
    display: grid;
    grid-template-rows: auto 1fr;
    border-radius: var(--r-lg) var(--r-lg) 0 0;
    background: var(--surface);
  }
  .route { display: flex; align-items: center; gap: var(--sp8); padding: 0 var(--pi); height: 44px; box-shadow: inset 0 -1px var(--rule-2); }
  .route strong { font-weight: 400; color: var(--ink-blue); }
  .route span { margin-left: auto; color: var(--diff-del-fg); }
  .fields { display: grid; align-content: center; padding: 14px var(--pi); }
  .fields p { margin-bottom: 10px; font: 400 20px/26px var(--sans); letter-spacing: -.03em; color: var(--fg); }
  .fields button {
    display: grid;
    grid-template-columns: 23% 30% 1fr auto;
    align-items: center;
    text-align: left;
    min-height: 44px;
    margin-inline: -8px;
    padding-inline: 8px;
    border-radius: var(--r-sm);
    transition: background-color .18s;
  }
  .fields b { color: var(--key); font-weight: 400; }
  .fields b + span { color: var(--fg); }
  .fields span:last-child { color: var(--fg-3); }
  .fields button[aria-pressed=true] { box-shadow: inset 2px 0 var(--key); }
  .cf[data-active] .fields button { background: color-mix(in srgb, var(--key) calc(8% * var(--highlight, 1)), transparent); }

  .bar { display: flex; align-items: center; gap: var(--sp8); height: 44px; padding: 0 var(--sp16); box-shadow: inset 0 -1px var(--rule-2); font: var(--t-code); color: var(--fg-2); white-space: nowrap; }
  .tm .bar { border-top: 1px solid var(--edge); }
  .bar span { margin-left: auto; color: var(--ink-blue); }
  .bar i { width: 20px; height: 13px; flex: none; background: var(--fg-3); -webkit-mask: url(/landing/frameworks/nuxt-mark.svg) center / contain no-repeat; mask: url(/landing/frameworks/nuxt-mark.svg) center / contain no-repeat; }

  .src { display: block; padding: var(--sp16) 0; font: 400 13px/var(--lh) var(--mono); }
  .cl { position: relative; display: grid; grid-template-columns: 32px minmax(0, 1fr); column-gap: var(--sp12); padding-right: var(--sp12); min-height: var(--lh); }
  .cl .n { text-align: right; color: var(--fg-3); }
  .cl.th .n { color: var(--diff-del-fg); }
  .cl code { font: inherit; color: var(--fg-2); white-space: pre-wrap; overflow-wrap: anywhere; padding-left: calc((var(--i) + 2) * 1ch); text-indent: calc(-1 * (var(--i) + 2) * 1ch); }
  .cl .kw { color: var(--syn-kw); }
  .cl .s { color: var(--syn-str); }
  .cl .fn { color: var(--syn-fn); }
  .cl .ky { color: var(--syn-key); }
  /* --syn-punc is the ground's third step; on a panel the lifted step keeps 6:1 */
  .cl .p { color: var(--fg-3); }

  /* the terminal: evlog's own lines, its colours mapped onto the system */
  .out { display: block; padding: var(--sp12) var(--sp20) var(--sp16); font: 400 13px/var(--lh) var(--mono); color: var(--fg); white-space: pre; }
  .tl { position: relative; display: block; min-height: var(--lh); }
  .tl .d { color: var(--fg-3); }
  /* the tree: the glyphs keep their cells (the line copies as evlog prints it) and the rules are drawn on the centre of
     each cell, rounded to a whole pixel. A rule spans its whole line, wrapped rows included, so the trunk never breaks;
     an elbow stops at the middle of the first row, where its stub leaves. */
  .tl .t { color: transparent; }
  .tl i { position: absolute; top: 0; width: 1px; height: 100%; background: var(--line); --x: round(calc(var(--c) * 1ch + .5ch), 1px); left: var(--x); }
  .tl i.e { height: calc(var(--lh) / 2 + 1px); }
  .tl i.s { top: calc(var(--lh) / 2); left: calc(var(--x) + 1px); width: calc(round(1.5ch, 1px) - 1px); height: 1px; }
  .tl i.g { background: var(--lead); }
  .tl .k { color: var(--fg-2); }
  .tl .e { color: var(--diff-del-fg); }
  .tl .why { color: var(--diff-del-fg); }
  .tl .fix { color: var(--diff-add-fg); }

  /* the mapping: a band behind a log.set() line and behind the field it became, with the system's focus rail */
  .m { isolation: isolate; }
  [data-k="user"] { --key: var(--ink-blue); }
  [data-k="cart"] { --key: #c5a6ff; }
  [data-k="tax"] { --key: #6edaca; }
  .m::before, .m::after { content: ""; position: absolute; top: 0; bottom: 0; left: var(--bx, 0px); }
  .m::before { right: var(--bx, 0px); z-index: -1; background: color-mix(in srgb, var(--key) 7%, transparent); }
  .m::after { width: 2px; background: var(--key); }
  .tl.m { --bx: calc(-1 * var(--sp20)); }
  .cl.m .hk, .cl.m .fn, .tl.m .k { color: var(--key); }
  .m::before, .m::after { opacity: var(--highlight, 1); transition: opacity .2s var(--ease); }
  .cf[data-active="user"] [data-k]:not([data-k="user"]),
  .cf[data-active="cart"] [data-k]:not([data-k="cart"]),
  .cf[data-active="tax"] [data-k]:not([data-k="tax"]) {
    --highlight: 0;
  }

  .fw { margin-top: var(--fig); padding-top: var(--sp24); box-shadow: inset 0 1px var(--rule); }
  .fw p { font: var(--t-ui); color: var(--fg-2); }
  .fw p code { font: var(--t-ui); font-family: var(--mono); color: var(--fg); }
  .fw ul { display: flex; flex-wrap: wrap; gap: var(--sp16) var(--sp40); margin-top: var(--sp20); list-style: none; }
  .fw li { display: flex; align-items: center; gap: var(--sp8); font: var(--t-ui); color: var(--fg-3); white-space: nowrap; }
  /* the mark's box is whole pixels; the mark sits inside it on half pixels */
  .fw li i { flex: none; width: var(--bw); height: 20px; background: var(--fg-3); -webkit-mask: var(--src) var(--mx) var(--my) / var(--w) var(--h) no-repeat; mask: var(--src) var(--mx) var(--my) / var(--w) var(--h) no-repeat; }

  @media (max-width: 1263px) {
    .cf { --lh: 20px; }
    .src, .out { font: var(--t-code); }
  }
  @media (max-width: 1180px) {
    .bar { padding: 0 var(--sp12); }
    .tm, .ed { --pi: var(--sp16); }
    .out { padding: var(--sp12) var(--sp12) var(--sp16); white-space: normal; }
    .tl { white-space: pre-wrap; overflow-wrap: anywhere; padding-left: calc(var(--hang) * 1ch); text-indent: calc(-1 * var(--hang) * 1ch); }
    .tl.m { --bx: calc(-1 * var(--sp12)); }
  }
  @media (max-width: 860px) {
    .ed, .tm { grid-column: 1 / -1; }
    .tm { margin-top: var(--sp16); }
    .fw ul { gap: var(--sp16) var(--sp24); }
  }
  @media (max-width: 420px) {
    .ed .bar span { display: none; }
  }
}
</style>
