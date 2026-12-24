<script setup lang="ts">
import { afterFonts, revealInView } from '~/utils/landing/dom'

defineProps<{ date: string }>()

// marks: tuned toward equal optical size
const MARKS: Record<string, { scale: number, aspect: number }> = { axiom: { scale: 0.8, aspect: 1.16 }, sentry: { scale: 0.96, aspect: 1.13 }, fs: { scale: 0.94, aspect: 1.25 } }

const root = useTemplateRef<HTMLElement>('root')
const routes = shallowRef<{ slug: string, path: string }[]>([])
const highlighted = ref('')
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
      // Reading the next span after trimming the previous one forces a layout per token during a mode switch.
      const clipped: { span: HTMLElement, keep: number }[] = []
      for (const span of c.querySelectorAll('span')) {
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
        clipped.push({ span, keep })
      }
      c.style.maxHeight = `${bound - c.getBoundingClientRect().top}px`
      for (const { span, keep } of clipped) {
        const t = span.firstChild as Text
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

  const body = el.querySelector<HTMLElement>('.p-body')!
  const card = el.querySelector<HTMLElement>('.card')!
  const pairs = [...el.querySelectorAll<HTMLElement>('pre.d [data-to]')].map((line) => {
    const slug = line.dataset.to!
    const tool = el.querySelector<HTMLElement>(`[data-drain="${slug}"]`)!
    for (const node of [line, tool]) {
      node.addEventListener('pointerenter', () => {
        highlighted.value = slug
      })
      node.addEventListener('pointerleave', () => {
        highlighted.value = ''
      })
    }
    return { line, slug, tool, slot: tool.querySelector('.slot')! }
  })

  const draw = () => {
    const bounds = body.getBoundingClientRect()
    const stacked = getComputedStyle(card).position !== 'absolute'
    const center = (r: DOMRect) => Math.floor(r.top + r.height / 2 - bounds.top) + 0.5
    const x = stacked ? 12.5 : card.getBoundingClientRect().right - bounds.left
    routes.value = pairs.map(({ line, slug, tool, slot }, i) => {
      // Run the last few pixels under each opaque frame, even at fractional zoom.
      const endX = tool.getBoundingClientRect().left - bounds.left + 6
      const endY = center(slot.getBoundingClientRect())
      if (stacked) {
        return { slug, path: `M${x} 0 V${endY - 9} q0 9 9 9 H${endX}` }
      }

      // The top destination turns first so none of the routes cross.
      const y = center(line.getBoundingClientRect())
      const turn = Math.floor(x + (endX - 6 - x) * (i + 1) / (pairs.length + 1)) + 0.5
      const r = Math.min(18, Math.abs(endY - y) / 2)
      const dy = Math.sign(endY - y) * r
      const path = `M${x - 6} ${y} H${turn - r} q${r} 0 ${r} ${dy} V${endY - dy} q0 ${dy} ${r} ${dy} H${endX}`
      return { slug, path }
    })
  }

  const editor = el.querySelector<HTMLElement>('.ed')!
  let paintedWidth = 0
  const layout = () => {
    const width = editor.offsetWidth
    if (width && width !== paintedWidth) {
      paint()
      if (document.fonts.status === 'loaded') paintedWidth = width
    }
    placeMarks()
    draw()
  }
  // A reading mode change resizes every demo, including ones far outside the viewport.
  const ro = new ResizeObserver(layout)
  const nearby = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) ro.observe(body)
    else ro.unobserve(body)
  }, { rootMargin: '600px' })
  nearby.observe(body)
  if (document.fonts.status === 'loading') stops.push(afterFonts(layout))
  stops.push(() => nearby.disconnect(), () => ro.disconnect())
  stops.push(revealInView(el, el.querySelector('.fig')!, 0.35))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="drains" ref="root" class="sec" data-section="landing-drains">
    <div class="wrap">
      <div class="g12 sh">
        <LandingTopic topic="drains" />
        <h2>Send the same error to your team and your agent</h2>
        <p class="lede story">
          Support has opened the ticket. Who else hit that error? Configure evlog to send errors to Sentry and write a local log file your coding agent can search.
        </p>
        <p class="lede technical">
          Give each evlog drain its own filter and retry policy. Axiom can pause for 60 seconds after a 429 while Sentry Logs and <code>.evlog/logs</code> still receive the 403.
        </p>
      </div>

      <div class="fig" :data-route="highlighted">
        <div class="panel r-panel lifted" role="img" aria-label="Axiom asks evlog to wait one minute. Sentry and the local file still receive the ticket error.">
          <div class="p-head">
            <span class="story">POST /api/tickets · 403 · ord_8812</span>
            <span class="tn technical">shop</span>
            <span class="env technical">production</span>
            <span class="event technical">POST /api/tickets <b>403</b> · 47 ms</span>
          </div>
          <div class="p-body">
            <div class="dsts">
              <div class="dst r-panel" data-drain="axiom">
                <div class="dh">
                  <span class="slot"><span class="mk" /></span><span class="nm">Axiom</span><span class="rule">every event</span><span class="sts"><span class="note">429, paused 60 s</span><span><span class="dl">1,284</span> <span class="k">delivered</span></span><span><span class="dr">0</span> <span class="k">dropped</span></span></span>
                </div>
                <p class="story delivery">
                  429 · Retrying in 60 seconds
                </p>
                <div class="crop tb">
                  <div class="tr th">
                    <span>_time</span><span class="m">method</span><span>path</span><span class="r">status</span><span class="r d">duration</span>
                  </div>
                  <div class="tr">
                    <span class="t">14:02:11.997</span><span class="m">GET</span><span>/api/tracking</span><span class="r s">200</span><span class="r d">182ms</span>
                  </div>
                  <div class="tr on" data-event>
                    <svg class="mark" width="6" height="6" viewBox="0 0 6 6" aria-hidden="true"><circle cx="3" cy="3" r="3" /></svg><span class="t">14:02:12.184</span><span class="m">POST</span><span>/api/tickets</span><span class="r s">403</span><span class="r d">47ms</span>
                  </div>
                  <div class="tr">
                    <span class="t">14:02:12.517</span><span class="m">POST</span><span>/api/assistant</span><span class="r s">200</span><span class="r d">864ms</span>
                  </div>
                </div>
              </div>
              <div class="dst r-panel" data-drain="sentry">
                <div class="dh">
                  <span class="slot"><span class="mk" /></span><span class="nm">Sentry</span><span class="rule">errors only</span><span class="sts"><span><span class="dl">37</span> <span class="k">delivered</span></span><span><span class="dr">0</span> <span class="k">dropped</span></span></span>
                </div>
                <p class="story delivery">
                  Error sent · TICKET_DENIED
                </p>
                <div class="crop se" data-event>
                  <p class="ti">
                    <span class="ty">EvlogError</span><span class="tx">POST /api/tickets</span>
                  </p>
                  <p class="msg">
                    Ticket creation denied · Viewers cannot open tickets
                  </p>
                  <p class="meta">
                    <span class="id">Logs</span><span>14:02:12</span><span>error</span>
                  </p>
                </div>
              </div>
              <div class="dst r-panel" data-drain="fs">
                <div class="dh">
                  <span class="slot"><span class="mk" /></span><span class="nm fs">.evlog/logs<span class="dt">/{{ date }}.jsonl</span></span><span class="rule">every event</span><span class="sts"><span><span class="dl">1,284</span> <span class="k">delivered</span></span><span><span class="dr">0</span> <span class="k">dropped</span></span></span>
                </div>
                <p class="story delivery">
                  Saved locally · actor.id = bot_7
                </p>
                <div class="crop ed" data-fade="tb">
                  <div class="ln">
                    <span class="no" /><code>"level":"info","service":"shop","environment":"production"}</code>
                  </div>
                  <div class="ln on" data-event>
                    <span class="no">781</span><code>{"method":"POST","path":"/api/tickets","requestId":"3e414dd1-2445-4b97-96c0-626fcb24bc25","team":{"id":"acme","region":"EU"},"order":{"id":"ord_8812","status":"held"},"actor":{"id":"bot_7","role":"viewer"},"error":{"name":"EvlogError","code":"TICKET_DENIED","message":"Ticket creation denied","data":{"why":"Viewers cannot open tickets","fix":"Ask a workspace admin to review the role"},"status":403},"status":403,"durationMs":47,"duration":"47ms","timestamp":"{{ date }}T14:02:12.184Z","level":"error","service":"shop","environment":"production"}</code>
                  </div>
                </div>
              </div>
            </div>
            <svg class="ld" aria-hidden="true">
              <g v-for="(route, index) in routes" :key="route.slug" :class="{ tracing: highlighted === route.slug }" :style="{ '--order': index }">
                <path class="wire" :d="route.path" />
                <path class="pulse" :d="route.path" pathLength="100" />
                <path v-if="highlighted === route.slug" class="pulse trace" :d="route.path" pathLength="100" />
              </g>
            </svg>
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
/* One denied request, read where the team reads it: a row in Axiom, a log in Sentry, a line in today's file under
   .evlog/logs. The config that sent it lies over the panel's left side, and one leader runs from each entry of
   composeDrains to the tool it feeds, so the code that routes sits next to what it routed. Each tool's header carries
   what its own pipeline counted; Axiom's also says it answered 429 and its drain paused. */
.lp #drains {
  .lede code { white-space: nowrap; }

  /* --cw: the card's width, set by its header (file name and the pipeline defaults on one line) */
  .fig { --cw: 528px; --card-h: 472px; }
  .panel { position: relative; border: 0; box-shadow: var(--shadow-panel); }
  .p-head { display: flex; align-items: center; gap: var(--sp12); height: 48px; padding: 0 var(--sp24); box-shadow: inset 0 calc(-1 * var(--hair)) var(--edge); }
  .p-head .tn { font: 500 14px/20px var(--sans); color: var(--fg); }
  .p-head .env { font: var(--t-code); color: var(--fg-3); }
  .p-head .event { margin-left: auto; font: var(--t-code); color: var(--fg); }
  .event b { font-weight: 400; color: var(--diff-del-fg); }

  /* the card's column, the leaders' gap, then one block per destination */
  .p-body { position: relative; isolation: isolate; display: grid; grid-template-columns: var(--cw) 104px minmax(0, 1fr); min-height: calc(var(--card-h) + 2 * var(--sp24)); padding: var(--sp24); }
  .dsts { grid-column: 3; display: flex; flex-direction: column; gap: var(--sp16); min-width: 0; }
  .dst { background: var(--lift-2); box-shadow: 0 0 0 var(--hair) var(--edge); transition: box-shadow .2s; }

  /* a destination: its mark, its name, what the config sends it, what its pipeline counted; then the tool itself */
  .dh { display: flex; align-items: center; gap: var(--sp8); padding-inline: var(--sp12); height: 44px; box-shadow: inset 0 calc(-1 * var(--hair)) var(--edge); white-space: nowrap; }
  .dh .nm { font: 500 14px/20px var(--sans); color: var(--fg); }
  .dh .nm.fs { font: var(--t-code); }
  .dh .rule { margin-left: var(--sp4); font: var(--t-code); color: var(--ink-blue); }
  .dh .sts { display: flex; gap: var(--sp16); margin-left: auto; font: var(--t-code); color: var(--fg); }
  .dh .sts .k { color: var(--fg-3); }
  .dh .note { color: var(--syn-num); }
  .slot { position: relative; flex: none; width: 24px; height: 24px; }
  .mk { position: absolute; inset: 0; background: var(--fg); -webkit-mask: var(--src) var(--mx) var(--my) / var(--mw) var(--mh) no-repeat; mask: var(--src) var(--mx) var(--my) / var(--mw) var(--mh) no-repeat; }
  .crop { font: var(--t-code); }

  /* Axiom: the query result, its own column names, one row per event */
  .tb { padding-bottom: var(--sp4); }
  .tr { display: grid; grid-template-columns: 96px 48px minmax(0, 1fr) 48px 64px; column-gap: var(--sp16); align-items: center; height: 28px; padding: 0 var(--sp16); white-space: nowrap; color: var(--fg-2); }
  .tr.th { height: 32px; color: var(--fg-3); box-shadow: inset 0 calc(-1 * var(--hair)) var(--edge); margin-bottom: var(--sp4); }
  .tr .r { text-align: right; }
  .tr .t, .tr .m { color: var(--fg-3); }
  .tr.on { position: relative; background: var(--wash); color: var(--fg); }
  .tr.on .s { color: var(--diff-del-fg); }
  .tr .mark { display: none; position: absolute; left: var(--sp4); top: 11px; }
  .tr .mark circle { fill: var(--accent); }

  /* Sentry excludes 4xx errors from issues but still ingests the log. */
  .se { padding: var(--sp12) var(--sp16); overflow-wrap: anywhere; }
  .se .ti { display: flex; align-items: baseline; gap: var(--sp12); }
  .se .ty { font: 500 14px/20px var(--sans); color: var(--diff-del-fg); }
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
  .ld { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; pointer-events: none; fill: none; }
  .ld g { color: #637EAA; transition: color .18s; }
  .ld .wire { stroke: currentColor; }
  .ld .pulse { stroke: #D6E6FF; stroke-width: 1.5; stroke-linecap: round; stroke-dasharray: 11 110; stroke-dashoffset: 12; filter: drop-shadow(0 0 3px #4088FF); }
  .ld .tracing { color: #A0C4FF; }
  &.in .pulse { animation: trace-route 1.35s ease-in-out calc(.1s + .16s * var(--order)) backwards; }
  .ld .tracing .trace { animation: trace-route .95s ease-in-out; }
  .fig[data-route="axiom"] :is([data-to="axiom"], [data-drain="axiom"]),
  .fig[data-route="sentry"] :is([data-to="sentry"], [data-drain="sentry"]),
  .fig[data-route="fs"] :is([data-to="fs"], [data-drain="fs"]) {
    &.dst { --edge: #6EA4FE; box-shadow: 0 0 0 var(--hair) var(--edge), 0 -4px 16px #2F7BFF26; }
    &.l { background: linear-gradient(90deg, #3682FE0a, #3682FE30); color: #D5E5FE; }
    .mk { background: #ABCBFE; }
  }

  /* the evlog piece: the whole config file, over the panel's left side, as tall as the tools beside it (an editor runs
     on past its last line) */
  .card { position: absolute; left: var(--sp24); top: calc(48px + var(--sp24)); bottom: var(--sp24); width: var(--cw); --fg-3: var(--fg-3-lift); }
  .card pre { padding: var(--sp16); font: var(--t-code); color: var(--syn-key); white-space: pre; }
  .card pre .l { display: block; min-height: 20px; }
  .card pre.p { display: none; }
  /* the three entries the leaders leave from: a band to the card's edge */
  .card [data-to] { margin: 0 calc(-1 * var(--sp16)); padding: 0 var(--sp16); background: var(--wash); color: var(--ink-blue); }
  /* syntax: keywords and strings carry the colour; punctuation is fg-3, since --syn-punc measures under 6:1 here */
  .card .kw { color: var(--syn-kw); }
  .card .fn { color: var(--syn-fn); }
  .card .str { color: var(--syn-str); }
  .card .pn { color: var(--fg-3); }

  @media (min-width: 1181px) {
    .dh .nm .dt { display: none; }
    .dh .sts { gap: var(--sp8); }
    .tr { column-gap: var(--sp8); padding-inline: var(--sp12); }
  }
  @media (min-width: 1181px) and (max-width: 1263px) {
    .dh .sts > :last-child { display: none; }
  }
  @media (max-width: 1180px) {
    .p-body { display: block; min-height: 0; padding: var(--sp24) var(--sp24) var(--sp48) var(--sp40); }
    .card { position: relative; left: auto; top: auto; bottom: auto; width: auto; margin: calc(-1 * var(--sp32)) var(--sp24) 0; }
    .tr .mark { display: block; }
  }
  /* phone: Axiom keeps time, path and status; the counts go under the name; the file line wraps into more rows, so its
     crop grows to keep it whole down to its error name */
  @media (max-width: 860px) {
    .p-head { padding: 0 var(--sp16); }
    .p-head .env { display: none; }
    .p-body { padding: var(--sp8) var(--sp12) var(--sp48) var(--sp32); }
    .tr { grid-template-columns: 88px minmax(0, 1fr) 44px; padding: 0 var(--sp12) 0 var(--sp16); column-gap: var(--sp12); }
    .tr .m, .tr .d { display: none; }
    .dh { flex-wrap: wrap; height: auto; row-gap: var(--sp4); padding: var(--sp12); }
    .dh .sts { flex-basis: 100%; flex-wrap: wrap; row-gap: 0; }
    .dh .note { flex-basis: 100%; }
    .se { padding: var(--sp12); }
    .ed { height: 224px; }
    .ed .ln { padding-right: var(--sp12); column-gap: var(--sp12); }
    .card { margin-inline: var(--sp8); }
    .card .r-cardh .m { display: none; }
    .card pre { padding-inline: var(--sp12); white-space: pre-wrap; overflow-wrap: anywhere; }
    .card pre.d { display: none; }
    .card pre.p { display: block; }
    .dh .nm .dt { display: none; }
  }
  @media (max-width: 389px) {
    .tr { grid-template-columns: minmax(0, 1fr) 44px; }
    .tr > :first-child:not(.mark), .tr .t, .p-head .tn { display: none; }
    .p-head .event { margin-left: 0; }
  }
}
.lp [data-view=story] #drains {
  .card, .crop, .dh .sts, .dh .rule, .dh .nm .dt { display: none; }
  .card { position: static; }
  .p-head { font: var(--t-ui); }
  .p-body { display: block; min-height: 0; padding: var(--sp20) var(--sp16) var(--sp20) var(--sp48); }
  .dst { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: var(--sp12) var(--sp16); gap: var(--sp4) var(--sp16); }
  .dh { box-shadow: none; padding: 0; height: 24px; }
  .delivery { font: var(--t-ui); color: var(--fg-2); }
  .dst:first-child .delivery { color: var(--syn-num); }
}
@keyframes trace-route { to { stroke-dashoffset: -101; } }
</style>
