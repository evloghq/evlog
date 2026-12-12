<script setup lang="ts">
import { afterFonts, revealInView, spaces, wholeWidth } from '~/utils/landing/dom'

const root = useTemplateRef<HTMLElement>('root')
const stops: (() => void)[] = []

onMounted(() => {
  const el = root.value!
  // pointing at a log.set() line or at its field marks the pair in both panels
  const marks = [...el.querySelectorAll<HTMLElement>('.m')]
  for (const m of marks) {
    m.addEventListener('pointerenter', () => {
      el.dataset.k = m.dataset.k
      for (const o of marks) o.classList.toggle('on', o.dataset.k === m.dataset.k)
    })
    m.addEventListener('pointerleave', () => {
      delete el.dataset.k
    })
  }
  // a name sets its item's width; whole pixels keep every mark after it on the device grid
  stops.push(afterFonts(() => wholeWidth(el.querySelectorAll<HTMLElement>('.fw li'))))
  stops.push(revealInView(el, el.querySelector('.cf')!, 0.4))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="core" ref="root" class="sec" data-section="landing-core">
    <div class="wrap">
      <header class="sh g12">
        <p class="lbl">
          Wide events
        </p>
        <h2>Set context. Get answers</h2>
        <p class="lede">
          Call <code>log.set()</code> anywhere in the request. evlog merges every field into one event and emits it when the request ends, whether it returned or threw. <code>createError()</code> puts why and fix on the error.
        </p>
      </header>

      <div class="fig g12 cf">
        <div class="ed" aria-label="server/api/checkout.post.ts, a Nuxt route">
          <div class="bar">
            <i aria-hidden="true" />server/api/checkout.post.ts
          </div>
          <pre class="src"><span class="cl" style="--i:0"><span class="n">1</span><code><span class="kw">import</span> <span class="p">{</span> createError <span class="p">}</span> <span class="kw">from</span> <span class="s">'evlog'</span></code></span><span class="cl" style="--i:0"><span class="n">2</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:0"><span class="n">3</span><code><span class="kw">export</span> <span class="kw">default</span> <span class="fn">defineEventHandler</span><span class="p">(</span><span class="kw">async</span> <span class="p">(</span>event<span class="p">)</span> <span class="p">=&gt;</span> <span class="p">{</span></code></span><span class="cl" style="--i:2"><span class="n">4</span><code>  <span class="kw">const</span> log <span class="p">=</span> <span class="fn">useLogger</span><span class="p">(</span>event<span class="p">)</span></code></span><span class="cl" style="--i:2"><span class="n">5</span><code>  <span class="kw">const</span> <span class="p">{</span> user <span class="p">}</span> <span class="p">=</span> <span class="kw">await</span> <span class="fn">requireUserSession</span><span class="p">(</span>event<span class="p">)</span></code></span><span class="cl m" data-k="user" style="--i:2"><span class="n">6</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">user</span><span class="p">:</span> <span class="p">{</span> <span class="ky">id</span><span class="p">:</span> user<span class="p">.</span>id<span class="p">,</span> <span class="ky">plan</span><span class="p">:</span> user<span class="p">.</span>plan <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">7</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">8</span><code>  <span class="kw">const</span> cart <span class="p">=</span> <span class="kw">await</span> <span class="fn">getCart</span><span class="p">(</span>user<span class="p">.</span>id<span class="p">)</span></code></span><span class="cl m" data-k="cart" style="--i:2"><span class="n">9</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">cart</span><span class="p">:</span> <span class="p">{</span> <span class="ky">items</span><span class="p">:</span> cart<span class="p">.</span>items<span class="p">.</span>length<span class="p">,</span> <span class="ky">total</span><span class="p">:</span> cart<span class="p">.</span>total <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">10</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">11</span><code>  <span class="kw">const</span> tax <span class="p">=</span> <span class="kw">await</span> <span class="fn">getVatRate</span><span class="p">(</span>user<span class="p">.</span>country<span class="p">)</span></code></span><span class="cl m" data-k="tax" style="--i:2"><span class="n">12</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">tax</span><span class="p">:</span> <span class="p">{</span> <span class="ky">country</span><span class="p">:</span> tax<span class="p">.</span>country<span class="p">,</span> <span class="ky">rate</span><span class="p">:</span> tax<span class="p">.</span>rate <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">13</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">14</span><code>  <span class="kw">const</span> payment <span class="p">=</span> <span class="kw">await</span> <span class="fn">chargeCard</span><span class="p">(</span>cart<span class="p">,</span> tax<span class="p">)</span></code></span><span class="cl" style="--i:2"><span class="n">15</span><code>  <span class="kw">if</span> <span class="p">(</span>payment<span class="p">.</span>declined<span class="p">)</span> <span class="p">{</span></code></span><span class="cl th" style="--i:4"><span class="n">16</span><code>    <span class="kw">throw</span> <span class="fn">createError</span><span class="p">({</span></code></span><span class="cl" style="--i:6"><span class="n">17</span><code>      <span class="ky">status</span><span class="p">:</span> 402<span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">18</span><code>      <span class="ky">code</span><span class="p">:</span> <span class="s">'PAYMENT_DECLINED'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">19</span><code>      <span class="ky">message</span><span class="p">:</span> <span class="s">'Payment failed'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">20</span><code>      <span class="ky">why</span><span class="p">:</span> <span class="s">'Card declined by issuer'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">21</span><code>      <span class="ky">fix</span><span class="p">:</span> <span class="s">'Try a different payment method'</span><span class="p">,</span></code></span><span class="cl" style="--i:4"><span class="n">22</span><code>    <span class="p">})</span></code></span><span class="cl" style="--i:2"><span class="n">23</span><code>  <span class="p">}</span></code></span><span class="cl" style="--i:0"><span class="n">24</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">25</span><code>  <span class="kw">return</span> <span class="p">{</span> <span class="ky">orderId</span><span class="p">:</span> payment<span class="p">.</span>orderId <span class="p">}</span></code></span><span class="cl" style="--i:0"><span class="n">26</span><code><span class="p">})</span></code></span></pre>
        </div>

        <aside class="tm" aria-label="The dev terminal: the one event this request printed">
          <div class="bar">
            pnpm dev
          </div>
          <pre class="out"><span class="tl" style="--hang:5"><span class="d">14:02:02.082</span> <span class="e">ERROR</span> <span class="k">[shop]</span> POST /api/checkout <span class="e">402</span> <span class="d">in 1.20s</span></span><span class="tl" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">error:</span> <span class="e">Payment failed</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="d">at Object.handler (server/api/checkout.post.ts:16)</span></span><span class="tl" style="--hang:10"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="d">{{ spaces(1) }}</span> <span class="d">15</span> <span class="t">┃</span> <span class="d">  if (payment.declined) {</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="e">❯</span> <span class="e">16</span> <span class="t">┃</span> <span class="d">    throw createError({</span></span><span class="tl" style="--hang:10"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="d">{{ spaces(1) }}</span> <span class="d">17</span> <span class="t">┃</span> <span class="d">      status: 402,</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="d">Code:</span> PAYMENT_DECLINED</span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="why">Why:</span> Card declined by issuer</span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r e" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  └─</span> <span class="fix">Fix:</span> Try a different payment method</span><span class="tl" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">requestId:</span> 3e414dd1-2445-4b97-96c0-626fcb24bc25</span><span class="tl m" data-k="user" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">user:</span> id=usr_8f2a plan=pro</span><span class="tl m" data-k="cart" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">cart:</span> items=3 total=129</span><span class="tl m" data-k="tax" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">tax:</span> country=DE rate=0.19</span><span class="tl" style="--hang:5"><i class="r e" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">└─</span> <span class="k">region:</span> eu-west-1</span></pre>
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
/* The handler and the one event it printed. The editor is the base panel; the terminal lifts over the editor's short
   lower lines through shadow only. The accent marks the three log.set() calls and the three fields they became. */
.lp #core {
  .cf { grid-template-rows: var(--term-top) auto; --term-top: 360px; --lh: 24px; }

  .ed, .tm { --fg-3: var(--fg-3-lift); border-radius: var(--r-lg); }
  .ed { grid-column: 1 / span 8; grid-row: 1 / span 2; align-self: start; background: var(--surface); box-shadow: var(--shadow-panel); }
  .tm { grid-column: 7 / span 6; grid-row: 2; align-self: start; position: relative; background: var(--surface-2); box-shadow: var(--shadow-pop); }

  .bar { display: flex; align-items: center; gap: var(--sp8); height: 40px; padding: 0 var(--sp16); box-shadow: inset 0 -1px var(--rule-2); font: var(--t-code); color: var(--fg-2); white-space: nowrap; }
  .bar i { width: 20px; height: 13px; flex: none; background: var(--fg-3); -webkit-mask: url(/landing/frameworks/nuxt-mark.svg) center / contain no-repeat; mask: url(/landing/frameworks/nuxt-mark.svg) center / contain no-repeat; }

  /* the editor: one row per source line, a 48 px gutter for the numbers */
  .src { display: block; padding: var(--sp16) 0; font: var(--t-cmd); }
  .cl { position: relative; display: grid; grid-template-columns: 48px minmax(0, 1fr); column-gap: var(--sp16); min-height: var(--lh); }
  .cl .n { text-align: right; color: var(--fg-3); }
  .cl.th .n { color: var(--diff-del-fg); }
  .cl code { font: inherit; color: var(--fg-2); white-space: pre; }
  .cl .kw { color: var(--syn-kw); }
  .cl .s { color: var(--syn-str); }
  .cl .fn { color: var(--syn-fn); }
  .cl .ky { color: var(--syn-key); }
  /* --syn-punc is the ground's third step; on a panel the lifted step keeps 6:1 */
  .cl .p { color: var(--fg-3); }

  /* the terminal: evlog's own lines, its colours mapped onto the system */
  .out { display: block; padding: var(--sp12) var(--sp20) var(--sp16); font: var(--t-cmd); color: var(--fg); white-space: pre; }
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
  .m::before, .m::after { content: ""; position: absolute; top: 0; bottom: 0; left: var(--bx, 0px); }
  .m::before { right: var(--bx, 0px); z-index: -1; background: var(--band); }
  .m::after { width: 2px; background: var(--accent); }
  .tm .m { --bx: calc(-1 * var(--sp20)); }
  .cl.m .hk, .tl.m .k { color: var(--fg); }
  /* pointing at one pair leaves only that pair marked; a brighter band would take the punctuation under 6:1 */
  .m::before, .m::after { transition: opacity .2s var(--ease); }
  &[data-k] .m:not(.on)::before, &[data-k] .m:not(.on)::after { opacity: 0; }

  .fw { margin-top: var(--fig); padding-top: var(--sp24); box-shadow: inset 0 1px var(--rule); }
  .fw p { font: var(--t-ui); color: var(--fg-2); }
  .fw p code { font: var(--t-ui); font-family: var(--mono); color: var(--fg); }
  .fw ul { display: flex; flex-wrap: wrap; gap: var(--sp16) var(--sp40); margin-top: var(--sp20); list-style: none; }
  .fw li { display: flex; align-items: center; gap: var(--sp8); font: var(--t-ui); color: var(--fg-3); white-space: nowrap; }
  /* the mark's box is whole pixels; the mark sits inside it on half pixels */
  .fw li i { flex: none; width: var(--bw); height: 20px; background: var(--fg-3); -webkit-mask: var(--src) var(--mx) var(--my) / var(--w) var(--h) no-repeat; mask: var(--src) var(--mx) var(--my) / var(--w) var(--h) no-repeat; }

  /* once on enter: the three calls are marked as the request runs, then the event prints with its three fields */
  .mo &:not(.in) .ed .m::before, .mo &:not(.in) .ed .m::after { opacity: 0; }
  .mo &:not(.in) .out { opacity: 0; }
  .mo &.in .ed .m::before, .mo &.in .ed .m::after { transition: opacity .4s var(--ease); }
  .mo &.in .ed .m[data-k="user"]::before, .mo &.in .ed .m[data-k="user"]::after { transition-delay: .2s; }
  .mo &.in .ed .m[data-k="cart"]::before, .mo &.in .ed .m[data-k="cart"]::after { transition-delay: .5s; }
  .mo &.in .ed .m[data-k="tax"]::before, .mo &.in .ed .m[data-k="tax"]::after { transition-delay: .8s; }
  .mo &.in .out { transition: opacity .2s var(--ease) 1.3s; }
  .mo &.in[data-k] .ed .m::before, .mo &.in[data-k] .ed .m::after { transition-delay: 0s; }

  @media (max-width: 1180px) {
    .cf { --term-top: 312px; --lh: 20px; }
    .src, .out { font: var(--t-code); }
  }
  @media (max-width: 860px) {
    .cf { grid-template-rows: auto auto; }
    .ed, .tm { grid-column: 1 / -1; }
    .ed { grid-row: 1; }
    .tm { grid-row: 2; margin-top: var(--sp16); }
    .bar { padding: 0 var(--sp12); }
    .cl { grid-template-columns: 32px minmax(0, 1fr); column-gap: var(--sp12); padding-right: var(--sp12); }
    /* soft wrap, the way an editor does: a wrapped line continues 2ch inside its own indent */
    .cl code { white-space: pre-wrap; overflow-wrap: anywhere; padding-left: calc((var(--i) + 2) * 1ch); text-indent: calc(-1 * (var(--i) + 2) * 1ch); }
    .out { padding: var(--sp12) var(--sp12) var(--sp16); white-space: normal; }
    .tl { white-space: pre-wrap; overflow-wrap: anywhere; padding-left: calc(var(--hang) * 1ch); text-indent: calc(-1 * var(--hang) * 1ch); }
    .tm .m { --bx: calc(-1 * var(--sp12)); }
    .fw ul { gap: var(--sp16) var(--sp24); }
  }
}
</style>
