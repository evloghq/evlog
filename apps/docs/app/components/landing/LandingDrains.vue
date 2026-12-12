<script setup lang="ts">
import { afterFonts, revealInView, spaces } from '~/utils/landing/dom'

// marks: tuned toward equal optical size
const MARKS: Record<string, { scale: number, aspect: number }> = { axiom: { scale: 0.8, aspect: 1.16 }, sentry: { scale: 0.96, aspect: 1.13 }, fs: { scale: 0.94, aspect: 1.25 } }

const root = useTemplateRef<HTMLElement>('root')
const stops: (() => void)[] = []

onMounted(() => {
  const el = root.value!
  // the soft-wrapped file: keys, strings and numbers coloured in place (same text, so the wrap does not move). Like an
  // editor's viewport, a line ends where the crop does: the rows under it are plain text in a box cut to the crop, so
  // nothing of the file reaches past the panel's foot
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const files = [...el.querySelectorAll<HTMLElement>('.ed code')].map(c => [c, c.textContent ?? ''] as const)
  const paint = () => {
    for (const [c, src] of files) {
      c.style.maxHeight = ''
      c.innerHTML = src.replace(/("(?:[^"\\]|\\.)*")(:?)|(-?\d+(?:\.\d+)?)|([^"\d-]+|-)/g, (m, str, colon, num) => {
        if (str) return `<span class="${colon ? 'jk' : 'js'}">${esc(str)}</span>${colon}`
        if (num) return `<span class="jn">${num}</span>`
        // an editor's soft wrap prefers the break after a comma
        return esc(m).replace(/,/g, ',<wbr>')
      })
      const bound = c.closest('.ed')!.getBoundingClientRect().bottom
      if (c.getBoundingClientRect().bottom <= bound) continue
      c.style.maxHeight = `${bound - c.getBoundingClientRect().top}px`
      for (const span of [...c.querySelectorAll('span')]) {
        const r = span.getBoundingClientRect()
        if (r.bottom <= bound) continue
        const t = span.firstChild as Text, rg = document.createRange()
        let keep = 0
        if (r.top < bound) {
          let hi = t.length
          while (keep < hi) {
            const mid = (keep + hi + 1) >> 1
            rg.setStart(t, 0)
            rg.setEnd(t, mid)
            if (rg.getBoundingClientRect().bottom <= bound) keep = mid
            else hi = mid - 1
          }
        }
        span.after(document.createTextNode(t.data.slice(keep)))
        if (keep) t.data = t.data.slice(0, keep)
        else span.remove()
      }
    }
  }

  const half = (v: number) => Math.round(v * 2) / 2
  const placeMarks = () => {
    for (const d of el.querySelectorAll<HTMLElement>('[data-drain]')) {
      const slug = d.dataset.drain!, t = MARKS[slug]!, s = d.querySelector('.slot')!, r = s.getBoundingClientRect()
      const mh = half(20 * t.scale), mw = half(mh * t.aspect), x = r.left + scrollX, y = r.top + scrollY
      const mx = half(x + (r.width - mw) / 2) - x, my = half(y + (r.height - mh) / 2) - y
      s.querySelector('.mk')!.setAttribute('style', `--src:url(/landing/adapters/${slug}-mark.svg);--mw:${mw}px;--mh:${mh}px;--mx:${mx.toFixed(3)}px;--my:${my.toFixed(3)}px`)
    }
  }

  // leaders: out of the card at the middle of each composeDrains entry, up a riser in the gap, into the tool's mark.
  // The first entry turns nearest the card, so the three never cross.
  const body = el.querySelector<HTMLElement>('.p-body')!, svg = el.querySelector<SVGSVGElement>('.ld')!, card = el.querySelector<HTMLElement>('.card')!
  const draw = () => {
    const B = body.getBoundingClientRect(), C = card.getBoundingClientRect()
    svg.setAttribute('width', String(B.width))
    svg.setAttribute('height', String(B.height))
    svg.setAttribute('viewBox', `0 0 ${B.width} ${B.height}`)
    if (innerWidth <= 1263) {
      svg.innerHTML = ''
      return
    }
    // the card's ring is the pixel outside its box: a leader starts right after it
    const x0 = Math.round(C.right - B.left) + 1
    let g = ''
    el.querySelectorAll<HTMLElement>('pre.d [data-to]').forEach((l, i) => {
      const L = l.getBoundingClientRect(), s = el.querySelector(`[data-drain="${l.dataset.to}"] .slot`)!.getBoundingClientRect()
      const y1 = Math.round(L.top + L.height / 2 - B.top) + 0.5, y2 = Math.round(s.top + s.height / 2 - B.top) + 0.5
      const xr = x0 + 12 * (i + 1) + 0.5, x2 = Math.round(s.left - B.left) - 8
      g += `<line x1="${x0}" x2="${xr}" y1="${y1}" y2="${y1}"/><line x1="${xr}" x2="${xr}" y1="${Math.min(y1, y2) - 0.5}" y2="${Math.max(y1, y2) + 0.5}"/><line x1="${xr}" x2="${x2}" y1="${y2}" y2="${y2}"/>`
    })
    svg.innerHTML = g
  }

  const layout = () => {
    paint()
    placeMarks()
    draw()
  }
  layout()
  stops.push(afterFonts(layout))
  // the leaders follow the body's height too: the file line's wrap settles once the fonts are in
  let last = ''
  const ro = new ResizeObserver(() => {
    const b = body.getBoundingClientRect(), k = `${b.width}×${b.height}`
    if (k === last) return
    last = k
    layout()
  })
  ro.observe(body)
  stops.push(() => ro.disconnect())
  stops.push(revealInView(el, el.querySelector('.fig')!, 0.35))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="drains" ref="root" class="sec" data-section="landing-drains">
    <div class="wrap">
      <div class="g12 sh c">
        <p class="lbl">
          Drains
        </p>
        <h2>Send each event to the tools<br class="br"> you already&nbsp;use</h2>
        <p class="lede">
          You choose what each tool gets: every event to Axiom and to <code>.evlog/logs</code> for your coding agent, only errors to Sentry. Each drain retries on its own, so a 429 from Axiom holds its events until <code>Retry-After</code> and no response&nbsp;waits.
        </p>
      </div>
  
      <div class="fig">
        <div class="panel r-panel lifted" role="img" aria-label="One failed checkout, POST /api/checkout 502 in 212 ms at 14:20:07, as three tools show it. Axiom, which gets every event, lists it between a cart and a search request. Sentry, which gets errors only, opened the issue FetchError: request to https://api.stripe.com/v1/payment_intents failed, reason: read ECONNRESET. The file .evlog/logs/2026-12-09.jsonl, which gets every event, holds it on line 781. Axiom answered 429 and its drain paused for 60 seconds; its pipeline still delivered every event. Delivered: Axiom 1,284, Sentry 37, the file 1,284. Dropped: 0 for each.">
          <div class="p-head">
            <span class="tn">shop</span>
            <span class="env">production</span>
          </div>
          <div class="p-body">
            <div class="dsts">
              <div class="dst" data-drain="axiom">
                <div class="dh">
                  <span class="slot"><span class="mk" /></span><span class="nm">Axiom</span><span class="rule">every event</span><span class="sts"><span class="note">429, paused 60 s</span><span><span class="dl">1,284</span> <span class="k">delivered</span></span><span><span class="dr">0</span> <span class="k">dropped</span></span></span>
                </div>
                <div class="crop tb">
                  <div class="tr th">
                    <span>_time</span><span class="m">method</span><span>path</span><span class="r">status</span><span class="r d">duration</span>
                  </div>
                  <div class="tr">
                    <span class="t">14:20:07.402</span><span class="m">GET</span><span>/api/cart</span><span class="r s">200</span><span class="r d">11ms</span>
                  </div>
                  <div class="tr on" data-event>
                    <svg class="mark" width="6" height="6" viewBox="0 0 6 6" aria-hidden="true"><circle cx="3" cy="3" r="3" /></svg><span class="t">14:20:07.588</span><span class="m">POST</span><span>/api/checkout</span><span class="r s">502</span><span class="r d">212ms</span>
                  </div>
                  <div class="tr">
                    <span class="t">14:20:07.749</span><span class="m">GET</span><span>/api/search</span><span class="r s">200</span><span class="r d">46ms</span>
                  </div>
                </div>
              </div>
              <div class="dst" data-drain="sentry">
                <div class="dh">
                  <span class="slot"><span class="mk" /></span><span class="nm">Sentry</span><span class="rule">errors only</span><span class="sts"><span><span class="dl">37</span> <span class="k">delivered</span></span><span><span class="dr">0</span> <span class="k">dropped</span></span></span>
                </div>
                <div class="crop se" data-event>
                  <p class="ti">
                    <span class="ty">FetchError</span><span class="tx">POST /api/checkout</span>
                  </p>
                  <p class="msg">
                    request to https://api.stripe.com/v1/payment_intents failed, reason: read&nbsp;ECONNRESET
                  </p>
                  <p class="meta">
                    <span class="id">SHOP-2Q</span><span>14:20:07</span><span>1 event</span>
                  </p>
                </div>
              </div>
              <div class="dst" data-drain="fs">
                <div class="dh">
                  <span class="slot"><span class="mk" /></span><span class="nm fs">.evlog/logs<span class="dt">/2026-12-09.jsonl</span></span><span class="rule">every event</span><span class="sts"><span><span class="dl">1,284</span> <span class="k">delivered</span></span><span><span class="dr">0</span> <span class="k">dropped</span></span></span>
                </div>
                <div class="crop ed" data-fade="tb">
                  <div class="ln">
                    <span class="no" /><code>"level":"info","service":"shop","environment":"production"}</code>
                  </div>
                  <div class="ln on" data-event>
                    <span class="no">781</span><code>{"method":"POST","path":"/api/checkout","requestId":"7c3e9a1f-52b4-4d0e-9b8a-0f6d2c41e8b5","user":{"id":"u_7"},"cart":{"items":2,"total":84.5},"payment":{"provider":"stripe","attempt":1},"error":{"name":"FetchError","message":"request to https://api.stripe.com/v1/payment_intents failed, reason: read ECONNRESET","stack":"FetchError: request to https://api.stripe.com/v1/payment_intents failed, reason: read ECONNRESET\n{{ spaces(4) }}at ClientRequest.&lt;anonymous&gt; (server/utils/stripe.ts:41:11)","status":502},"status":502,"durationMs":212,"duration":"212ms","timestamp":"2026-12-09T14:20:07.588Z","level":"error","service":"shop","environment":"production"}</code>
                  </div>
                </div>
              </div>
            </div>
            <svg class="ld" aria-hidden="true" />
          </div>
        </div>
  
        <figure class="card pop" aria-label="evlog.config.ts: one pipeline per drain, composed into one drain, with Sentry wrapped so it only gets errors">
          <figcaption class="r-cardh">
            evlog.config.ts<span class="m">per drain: batch 50 or 5 s, 3 attempts, buffer 1,000</span>
          </figcaption>
          <pre class="d"><span class="l"><span class="kw">import</span> <span class="pn">{</span> <span class="fn">defineEvlog</span><span class="pn">,</span> <span class="kw">type</span> DrainContext <span class="pn">}</span> <span class="kw">from</span> <span class="str">'evlog'</span></span><span class="l"><span class="kw">import</span> <span class="pn">{</span> <span class="fn">composeDrains</span> <span class="pn">}</span> <span class="kw">from</span> <span class="str">'evlog/toolkit'</span></span><span class="l"><span class="kw">import</span> <span class="pn">{</span> <span class="fn">createDrainPipeline</span> <span class="pn">}</span> <span class="kw">from</span> <span class="str">'evlog/pipeline'</span></span><span class="l"><span class="kw">import</span> <span class="pn">{</span> <span class="fn">createAxiomDrain</span> <span class="pn">}</span> <span class="kw">from</span> <span class="str">'evlog/axiom'</span></span><span class="l"><span class="kw">import</span> <span class="pn">{</span> <span class="fn">createSentryDrain</span> <span class="pn">}</span> <span class="kw">from</span> <span class="str">'evlog/sentry'</span></span><span class="l"><span class="kw">import</span> <span class="pn">{</span> <span class="fn">createFsDrain</span> <span class="pn">}</span> <span class="kw">from</span> <span class="str">'evlog/fs'</span></span><span class="l" /><span class="l"><span class="kw">const</span> pipeline <span class="pn">=</span> <span class="fn">createDrainPipeline</span><span class="pn">&lt;</span>DrainContext<span class="pn">&gt;({</span></span><span class="l">  onDropped<span class="pn">: (</span>events<span class="pn">,</span> error<span class="pn">,</span> reason<span class="pn">) =&gt;</span> <span class="fn">console</span><span class="pn">.</span><span class="fn">warn</span><span class="pn">(</span>reason<span class="pn">,</span> error<span class="pn">),</span></span><span class="l"><span class="pn">})</span></span><span class="l"><span class="kw">const</span> axiom <span class="pn">=</span> <span class="fn">pipeline</span><span class="pn">(</span><span class="fn">createAxiomDrain</span><span class="pn">())</span></span><span class="l"><span class="kw">const</span> sentry <span class="pn">=</span> <span class="fn">pipeline</span><span class="pn">(</span><span class="fn">createSentryDrain</span><span class="pn">({</span> issues<span class="pn">:</span> <span class="kw">true</span> <span class="pn">}))</span></span><span class="l"><span class="kw">const</span> fs <span class="pn">=</span> <span class="fn">pipeline</span><span class="pn">(</span><span class="fn">createFsDrain</span><span class="pn">())</span></span><span class="l"><span class="kw">export default</span> <span class="fn">defineEvlog</span><span class="pn">({</span></span><span class="l">  drain<span class="pn">:</span> <span class="fn">composeDrains</span><span class="pn">([</span></span><span class="l" data-to="axiom">    axiom<span class="pn">,</span></span><span class="l" data-to="sentry">    ctx <span class="pn">=&gt; {</span> <span class="kw">if</span> <span class="pn">(</span>ctx<span class="pn">.</span>event<span class="pn">.</span>level <span class="pn">===</span> <span class="str">'error'</span><span class="pn">)</span> <span class="fn">sentry</span><span class="pn">(</span>ctx<span class="pn">) },</span></span><span class="l" data-to="fs">    fs<span class="pn">,</span></span><span class="l">  <span class="pn">]),</span></span><span class="l"><span class="pn">})</span></span></pre>
          <pre class="p"><span class="l"><span class="kw">const</span> pipeline <span class="pn">=</span></span><span class="l">  <span class="fn">createDrainPipeline</span><span class="pn">&lt;</span>DrainContext<span class="pn">&gt;({</span></span><span class="l">    onDropped<span class="pn">: (</span>events<span class="pn">,</span> error<span class="pn">,</span> reason<span class="pn">) =&gt;</span></span><span class="l">      <span class="fn">console</span><span class="pn">.</span><span class="fn">warn</span><span class="pn">(</span>reason<span class="pn">,</span> error<span class="pn">),</span></span><span class="l">  <span class="pn">})</span></span><span class="l"><span class="kw">const</span> axiom <span class="pn">=</span> <span class="fn">pipeline</span><span class="pn">(</span><span class="fn">createAxiomDrain</span><span class="pn">())</span></span><span class="l"><span class="kw">const</span> sentry <span class="pn">=</span> <span class="fn">pipeline</span><span class="pn">(</span></span><span class="l">  <span class="fn">createSentryDrain</span><span class="pn">({</span> issues<span class="pn">:</span> <span class="kw">true</span> <span class="pn">}),</span></span><span class="l"><span class="pn">)</span></span><span class="l"><span class="kw">const</span> fs <span class="pn">=</span> <span class="fn">pipeline</span><span class="pn">(</span><span class="fn">createFsDrain</span><span class="pn">())</span></span><span class="l"><span class="kw">export default</span> <span class="fn">defineEvlog</span><span class="pn">({</span></span><span class="l">  drain<span class="pn">:</span> <span class="fn">composeDrains</span><span class="pn">([</span></span><span class="l">    axiom<span class="pn">,</span></span><span class="l">    ctx <span class="pn">=&gt; {</span></span><span class="l">      <span class="kw">if</span> <span class="pn">(</span>ctx<span class="pn">.</span>event<span class="pn">.</span>level <span class="pn">===</span> <span class="str">'error'</span><span class="pn">) {</span></span><span class="l">        <span class="fn">sentry</span><span class="pn">(</span>ctx<span class="pn">)</span></span><span class="l">      <span class="pn">}</span></span><span class="l">    <span class="pn">},</span></span><span class="l">    fs<span class="pn">,</span></span><span class="l">  <span class="pn">]),</span></span><span class="l"><span class="pn">})</span></span></pre>
        </figure>
      </div>
    </div>
  </section>
</template>

<style>
/* One failed checkout, read where the team reads it: a row in Axiom, an issue in Sentry, a line in today's file under
   .evlog/logs. The config that sent it lies over the panel's left side, and one leader runs from each entry of
   composeDrains to the tool it feeds, so the code that routes sits next to what it routed. Each tool's header carries
   what its own pipeline counted; Axiom's also says it answered 429 and its drain paused. */
.lp #drains {
  .sh.c { text-align: center; }
  .sh.c .lbl { justify-content: center; }
  .sh.c h2 { grid-column: 3 / span 8; padding-right: 0; }
  .sh.c .lede { grid-column: 4 / span 6; margin-top: var(--sp24); }
  .lede code { white-space: nowrap; }

  /* --cw: the card's width, set by its header (file name and the pipeline defaults on one line) */
  .fig { --cw: 528px; --card-h: 472px; }
  .panel { position: relative; border: 0; border-radius: var(--r-lg); box-shadow: var(--shadow-panel); }
  .p-head { display: flex; align-items: center; gap: var(--sp12); height: 48px; padding: 0 var(--sp24); box-shadow: inset 0 -1px var(--edge); }
  .p-head .tn { font: 500 14px/20px var(--sans); color: var(--fg); }
  .p-head .env { font: var(--t-code); color: var(--fg-3); }

  /* the card's column, the leaders' gap, then one block per destination */
  .p-body { position: relative; display: grid; grid-template-columns: var(--cw) var(--sp48) minmax(0, 1fr); min-height: calc(var(--card-h) + 2 * var(--sp24)); padding: var(--sp24); }
  .dsts { grid-column: 3; display: flex; flex-direction: column; gap: var(--sp16); min-width: 0; }

  /* a destination: its mark, its name, what the config sends it, what its pipeline counted; then the tool itself */
  .dh { display: flex; align-items: center; gap: var(--sp8); height: 40px; white-space: nowrap; }
  .dh .nm { font: 500 14px/20px var(--sans); color: var(--fg); }
  .dh .nm.fs { font: var(--t-code); }
  .dh .rule { margin-left: var(--sp4); font: var(--t-code); color: var(--fg-2); }
  .dh .sts { display: flex; gap: var(--sp16); margin-left: auto; font: var(--t-code); color: var(--fg); }
  .dh .sts .k { color: var(--fg-3); }
  .dh .note { color: var(--diff-del-fg); }
  .slot { position: relative; flex: none; width: 24px; height: 24px; }
  .mk { position: absolute; inset: 0; background: var(--fg); -webkit-mask: var(--src) var(--mx) var(--my) / var(--mw) var(--mh) no-repeat; mask: var(--src) var(--mx) var(--my) / var(--mw) var(--mh) no-repeat; }
  .crop { border-radius: var(--r1); background: var(--lift-2); font: var(--t-code); }

  /* Axiom: the query result, its own column names, one row per event */
  .tb { padding-bottom: var(--sp4); }
  .tr { display: grid; grid-template-columns: 96px 48px minmax(0, 1fr) 48px 64px; column-gap: var(--sp16); align-items: center; height: 28px; padding: 0 var(--sp16); white-space: nowrap; color: var(--fg-2); }
  .tr.th { height: 32px; color: var(--fg-3); box-shadow: inset 0 -1px var(--edge); margin-bottom: var(--sp4); }
  .tr .r { text-align: right; }
  .tr .t, .tr .m { color: var(--fg-3); }
  .tr.on { position: relative; background: var(--band); color: var(--fg); }
  .tr.on .s { color: var(--diff-del-fg); }
  /* where the leaders are not drawn, the accent marks the followed event in the first tool instead */
  .tr .mark { display: none; position: absolute; left: var(--sp4); top: 11px; }
  .tr .mark circle { fill: var(--accent); }

  /* Sentry: the issue the error opened */
  .se { padding: var(--sp12) var(--sp16); }
  .se .ti { display: flex; align-items: baseline; gap: var(--sp12); }
  .se .ty { font: 500 14px/20px var(--sans); color: var(--fg); }
  .se .tx { color: var(--fg-3); }
  .se .msg { margin-top: var(--sp4); font: var(--t-ui); color: var(--fg-2); }
  .se .meta { display: flex; gap: var(--sp16); margin-top: var(--sp8); color: var(--fg-3); }
  .se .meta .id { color: var(--fg-2); }

  /* .evlog/logs: the end of today's file, one event per line, soft-wrapped; it runs on above and below */
  .ed { --fade: 20px; height: 136px; padding: var(--sp8) 0; overflow: hidden; -webkit-mask-image: linear-gradient(to bottom, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent); mask-image: linear-gradient(to bottom, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent); }
  .ed .ln { display: grid; grid-template-columns: 32px minmax(0, 1fr); column-gap: var(--sp16); padding: 0 var(--sp16) 0 var(--sp8); }
  .ed .no { text-align: right; color: var(--fg-3); }
  .ed .ln.on .no { color: var(--fg); }
  .ed code { overflow: hidden; font: inherit; color: var(--fg-3); white-space: pre-wrap; overflow-wrap: anywhere; }
  .ed .jk { color: var(--syn-key); }
  .ed .js { color: var(--syn-str); }
  .ed .jn { color: var(--syn-num); }

  /* the leaders: one per composeDrains entry, from its line at the card's edge to its tool's mark */
  .ld { position: absolute; left: 0; top: 0; pointer-events: none; }
  .ld line { stroke: var(--accent); }

  /* the evlog piece: the whole config file, over the panel's left side, as tall as the tools beside it (an editor runs
     on past its last line) */
  .card { position: absolute; left: var(--sp24); top: calc(48px + var(--sp24)); bottom: var(--sp24); width: var(--cw); --fg-3: var(--fg-3-lift); }
  .card pre { padding: var(--sp16); font: var(--t-code); color: var(--syn-key); white-space: pre; }
  .card pre .l { display: block; min-height: 20px; }
  .card pre.p { display: none; }
  /* the three entries the leaders leave from: a band to the card's edge */
  .card pre.d .l[data-to] { margin: 0 calc(-1 * var(--sp16)); padding: 0 var(--sp16); background: var(--band); }
  /* syntax: keywords and strings carry the colour; punctuation is fg-3, since --syn-punc measures under 6:1 here */
  .card .kw { color: var(--syn-kw); }
  .card .fn { color: var(--syn-fn); }
  .card .str { color: var(--syn-str); }
  .card .pn { color: var(--fg-3); }

  /* once on enter: the leaders run from the code to the tools */
  .mo &:not(.in) .ld { clip-path: inset(0 100% 0 0); }
  .mo &.in .ld { clip-path: inset(0 0 0 0); transition: clip-path .8s var(--ease) .2s; }

  /* the card beside the tools needs the whole 1200 px grid; narrower, the tools would be too narrow or the card half
     empty, so the tools take the panel's width, the card follows the panel and overlaps its foot, and the leaders go */
  @media (max-width: 1263px) {
    .p-body { display: block; min-height: 0; padding: var(--sp24) var(--sp24) var(--sp48); }
    .ld { display: none; }
    .card { position: relative; left: auto; top: auto; bottom: auto; width: auto; margin: calc(-1 * var(--sp32)) var(--sp24) 0; }
    .tr .mark { display: block; }
  }
  /* phone: Axiom keeps time, path and status; the counts go under the name; the file line wraps into more rows, so its
     crop grows to keep it whole down to its error name */
  @media (max-width: 860px) {
    .sh.c { text-align: left; }
    .sh.c .lbl { justify-content: flex-start; }
    .sh.c h2, .sh.c .lede { grid-column: 1 / -1; }
    .sh.c .lede { margin-top: var(--sp16); }
    .sh .br { display: none; }
    .p-head { padding: 0 var(--sp16); }
    .p-body { padding: var(--sp8) var(--sp16) var(--sp48); }
    .tr { grid-template-columns: 96px minmax(0, 1fr) 32px; padding: 0 var(--sp12) 0 var(--sp16); column-gap: var(--sp12); }
    .tr .m, .tr .d { display: none; }
    .dh { flex-wrap: wrap; height: auto; row-gap: 0; padding: var(--sp4) 0 var(--sp8); }
    .dh .sts { flex-basis: 100%; flex-wrap: wrap; row-gap: 0; margin-left: var(--sp32); }
    .dh .note { flex-basis: 100%; }
    .se { padding: var(--sp12); }
    .ed { height: 224px; }
    .ed .ln { padding-right: var(--sp12); column-gap: var(--sp12); }
    .card { margin-inline: var(--sp8); }
    .card .r-cardh .m { display: none; }
    .card pre { padding-inline: var(--sp12); }
    .card pre.d { display: none; }
    .card pre.p { display: block; }
    .dh .nm .dt { display: none; }
  }
}
</style>
