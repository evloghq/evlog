<script setup lang="ts">
import { afterFonts, revealInView, spaces, wholeWidth } from '~/utils/landing/dom'

const requests = [
  { time: '14:02:11.997', path: 'GET /api/tracking', status: 200, label: 'Tracking', outcome: 'The depot needs an apartment number', to: '#resolution' },
  { time: '14:02:12.184', path: 'POST /api/tickets', status: 403, label: 'Ticket request', outcome: 'bot_7 has read-only access', to: '#errors' },
  { time: '14:02:12.517', path: 'POST /api/assistant', status: 200, label: 'Chat reply', outcome: '“I’ve opened a ticket.”', to: '#ai' },
  { time: '16:25:03.682', path: 'POST /api/tickets', status: 201, label: 'Support', outcome: 'A person opens ticket #421', to: '#resolution' },
] as const
const statuses = { 200: 'OK', 201: 'Created', 403: 'Forbidden' }
const wide = ref(true)
watch(wide, value => trackEvent('landing_comparison_changed', { view: value ? 'wide_event' : 'http_status' }))
const fields = [
  { key: 'team', value: 'acme', detail: 'EU', line: 6 },
  { key: 'order', value: 'ord_8812', detail: 'Held at depot', line: 9 },
  { key: 'actor', value: 'bot_7', detail: 'Viewer', line: 12 },
]
const pinned = ref('')
const preview = ref<string>()
const root = useTemplateRef<HTMLElement>('root')
const stops: (() => void)[] = []

function previewField(event: PointerEvent) {
  if (event.pointerType !== 'touch' && event.target instanceof Element) {
    preview.value = event.target.closest<HTMLElement>('[data-k]')?.dataset.k
  }
}

onMounted(() => {
  const el = root.value!
  // a name sets its item's width; whole pixels keep every mark after it on the device grid
  stops.push(afterFonts(() => wholeWidth(el.querySelectorAll<HTMLElement>('.fw li'))))
  stops.push(revealInView(el, el.querySelector('.requests')!, 0.3))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="core" ref="root" class="sec" data-section="landing-core">
    <div class="wrap">
      <header class="sh g12">
        <LandingTopic topic="core" />
        <h2>“Where’s my order? I never heard back.”</h2>
        <p class="lede story">
          The assistant promised a ticket. Support can’t find it. Ask your coding agent to log the order ID with evlog. Each request gets one searchable entry, so you can follow the order across the app.
        </p>
        <p class="lede technical">
          The chat returned 200. Support can’t find the ticket. Each handler adds the order ID with <code>log.set()</code>. evlog emits one wide event per request. Filter by <code>order.id</code> to find all four.
        </p>
      </header>

      <div class="requests fig r-panel lifted">
        <div class="lookup">
          <code>order.id <span>=</span> 'ord_8812'</code>
          <div role="group" aria-label="Compare request logs">
            <button type="button" :aria-pressed="!wide" @click="wide = false">
              HTTP status
            </button>
            <button type="button" :aria-pressed="wide" @click="wide = true">
              With evlog
            </button>
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <a v-for="(request, i) in requests" :key="request.time" :href="request.to" :style="{ '--step': i }">
            <time class="technical">{{ request.time }}</time>
            <span class="path technical">{{ request.path }}</span>
            <span class="story moment"><time>{{ request.time.slice(0, 5) }}</time>{{ request.label }}</span>
            <span class="status" :class="{ denied: request.status === 403 }">{{ request.status }}</span>
            <span class="outcome">
              <span :aria-hidden="wide">{{ statuses[request.status] }}</span>
              <span :aria-hidden="!wide">{{ request.outcome }}</span>
            </span>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12m-5-5 5 5 5-5" /></svg>
          </a>
        </div>
      </div>

      <p class="explain lede technical">
        The 403 carries the bot’s role because you added it with <code>log.set()</code>. In <NuxtLink to="/learn/structured-errors" prefetch-on="interaction">
          <code>createError()</code>
        </NuxtLink> you write <code>why</code> access failed and how to <code>fix</code> it.
      </p>
      <div
        class="g12 cf"
        :data-active="pinned || preview"
        @pointerover="previewField"
        @pointerleave="preview = undefined"
        @keydown.esc="pinned = ''"
      >
        <div class="ed technical" aria-label="Nuxt ticket handler">
          <div class="bar">
            <i aria-hidden="true" />server/api/tickets.post.ts <span>3 log.set() calls</span>
          </div>
          <pre class="src"><span class="cl" style="--i:0"><span class="n">1</span><code><span class="kw">import</span> <span class="p">{</span> createError <span class="p">}</span> <span class="kw">from</span> <span class="s">'evlog'</span></code></span><span class="cl" style="--i:0"><span class="n">2</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:0"><span class="n">3</span><code><span class="kw">export</span> <span class="kw">default</span> <span class="fn">defineEventHandler</span><span class="p">(</span><span class="kw">async</span> <span class="p">(</span>event<span class="p">)</span> <span class="p">=&gt;</span> <span class="p">{</span></code></span><span class="cl" style="--i:2"><span class="n">4</span><code>  <span class="kw">const</span> log <span class="p">=</span> <span class="fn">useLogger</span><span class="p">(</span>event<span class="p">)</span></code></span><span class="cl" style="--i:2"><span class="n">5</span><code>  <span class="kw">const</span> <span class="p">{</span> team <span class="p">}</span> <span class="p">=</span> <span class="kw">await</span> <span class="fn">requireTeamSession</span><span class="p">(</span>event<span class="p">)</span></code></span><span class="cl m" data-k="team" style="--i:2"><span class="n">6</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">team</span><span class="p">:</span> <span class="p">{</span> <span class="ky">id</span><span class="p">:</span> team<span class="p">.</span>id<span class="p">,</span> <span class="ky">region</span><span class="p">:</span> team<span class="p">.</span>region <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">7</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">8</span><code>  <span class="kw">const</span> order <span class="p">=</span> <span class="kw">await</span> <span class="fn">getTeamOrder</span><span class="p">(</span>event, team<span class="p">.</span>id<span class="p">)</span></code></span><span class="cl m" data-k="order" style="--i:2"><span class="n">9</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">order</span><span class="p">:</span> <span class="p">{</span> <span class="ky">id</span><span class="p">:</span> order<span class="p">.</span>id<span class="p">,</span> <span class="ky">status</span><span class="p">:</span> order<span class="p">.</span>status <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">10</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">11</span><code>  <span class="kw">const</span> actor <span class="p">=</span> <span class="kw">await</span> <span class="fn">getActor</span><span class="p">(</span>event, team<span class="p">)</span></code></span><span class="cl m" data-k="actor" style="--i:2"><span class="n">12</span><code>  log<span class="p">.</span><span class="fn">set</span><span class="p">({</span> <span class="ky hk">actor</span><span class="p">:</span> <span class="p">{</span> <span class="ky">id</span><span class="p">:</span> actor<span class="p">.</span>id<span class="p">,</span> <span class="ky">role</span><span class="p">:</span> actor<span class="p">.</span>role <span class="p">}</span> <span class="p">})</span></code></span><span class="cl" style="--i:0"><span class="n">13</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">14</span><code>  <span class="kw">const</span> canWrite <span class="p">=</span> <span class="fn">canOpenTicket</span><span class="p">(</span>actor<span class="p">)</span></code></span><span class="cl" style="--i:2"><span class="n">15</span><code>  <span class="kw">if</span> <span class="p">(</span>!canWrite<span class="p">)</span> <span class="p">{</span></code></span><span class="cl th" style="--i:4"><span class="n">16</span><code>    <span class="kw">throw</span> <span class="fn">createError</span><span class="p">({</span></code></span><span class="cl" style="--i:6"><span class="n">17</span><code>      <span class="ky">status</span><span class="p">:</span> 403<span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">18</span><code>      <span class="ky">code</span><span class="p">:</span> <span class="s">'TICKET_DENIED'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">19</span><code>      <span class="ky">message</span><span class="p">:</span> <span class="s">'Ticket creation denied'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">20</span><code>      <span class="ky">why</span><span class="p">:</span> <span class="s">'Viewers cannot open tickets'</span><span class="p">,</span></code></span><span class="cl" style="--i:6"><span class="n">21</span><code>      <span class="ky">fix</span><span class="p">:</span> <span class="s">'Ask a workspace admin to review the role'</span><span class="p">,</span></code></span><span class="cl" style="--i:4"><span class="n">22</span><code>    <span class="p">})</span></code></span><span class="cl" style="--i:2"><span class="n">23</span><code>  <span class="p">}</span></code></span><span class="cl" style="--i:0"><span class="n">24</span><code>{{ spaces(1) }}</code></span><span class="cl" style="--i:2"><span class="n">25</span><code>  <span class="kw">return</span> <span class="fn">openTicket</span>(order, actor)</code></span><span class="cl" style="--i:0"><span class="n">26</span><code><span class="p">})</span></code></span></pre>
        </div>

        <aside id="errors" class="tm" aria-label="Why the ticket request failed">
          <p class="story reason">
            <strong>Try HTTP status, then With evlog.</strong> A 403 tells your agent the request was denied. Logging the assistant’s role tells it why.
          </p>
          <div class="request technical" data-focal>
            <div class="route">
              <strong>POST</strong> /api/tickets
              <span>403</span> 47ms
            </div>
            <div class="fields" role="group" aria-label="Highlight a field in the handler and terminal">
              <p>Viewers can’t open tickets</p>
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
          <pre class="out"><span class="tl" style="--hang:5"><span class="d">14:02:12.184</span> <span class="e">ERROR</span> <span class="k">[shop]</span> POST /api/tickets <span class="e">403</span> <span class="d">in 47ms</span></span><span class="tl" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">error:</span> <span class="e">Ticket creation denied</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="d">at Object.handler (server/api/tickets.post.ts:16)</span></span><span class="tl" style="--hang:10"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="d">{{ spaces(1) }}</span> <span class="d">15</span> <span class="t">┃</span> <span class="d">  if (!canWrite) {</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="e">❯</span> <span class="e">16</span> <span class="t">┃</span> <span class="d">    throw createError({</span></span><span class="tl" style="--hang:10"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="r g" style="--c:13" />  <span class="t">│  │  </span><span class="d">{{ spaces(1) }}</span> <span class="d">17</span> <span class="t">┃</span> <span class="d">      status: 403,</span></span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="d">Code:</span> TICKET_DENIED</span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  ├─</span> <span class="why">Why:</span> Viewers cannot open tickets</span><span class="tl" style="--hang:8"><i class="r" style="--c:2" /><i class="r e" style="--c:5" /><i class="s" style="--c:5" />  <span class="t">│  └─</span> <span class="fix">Fix:</span> Ask a workspace admin to review the role</span><span class="tl" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">requestId:</span> 3e414dd1-2445-4b97-96c0-626fcb24bc25</span><span class="tl m" data-k="team" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">team:</span> id=acme region=EU</span><span class="tl m" data-k="order" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">order:</span> id=ord_8812 status=held</span><span class="tl m" data-k="actor" style="--hang:5"><i class="r" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">├─</span> <span class="k">actor:</span> id=bot_7 role=viewer</span><span class="tl" style="--hang:5"><i class="r e" style="--c:2" /><i class="s" style="--c:2" />  <span class="t">└─</span> <span class="k">region:</span> eu-west-1</span></pre>
        </aside>
      </div>

      <div class="fw technical">
        <!-- eslint-disable vue/singleline-html-element-content-newline -->
        <p><NuxtLink class="ln" to="/integrate/frameworks/overview" prefetch-on="interaction">One integration per framework</NuxtLink>. Handlers call the same <code>useLogger()</code> and <code>log.set()</code> in each.</p>
        <ul aria-label="Framework integrations">
          <li><NuxtLink to="/integrate/frameworks/nuxt" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/nuxt-mark.svg);--w:20px;--h:13px;--bw:20px;--mx:0px;--my:3.5px" />Nuxt</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/nextjs" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/next-mark.svg);--w:14.5px;--h:14.5px;--bw:15px;--mx:0.5px;--my:3px" />Next.js</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/nitro" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/nitro-mark.svg);--w:14.5px;--h:14.5px;--bw:15px;--mx:0.5px;--my:3px" />Nitro</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/sveltekit" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/sveltekit-mark.svg);--w:14.5px;--h:17.5px;--bw:15px;--mx:0.5px;--my:1.5px" />SvelteKit</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/react-router" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/react-router-mark.svg);--w:24px;--h:13px;--bw:24px;--mx:0px;--my:3.5px" />React Router</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/nestjs" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/nestjs-mark.svg);--w:15.5px;--h:15.5px;--bw:16px;--mx:0.5px;--my:2.5px" />NestJS</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/hono" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/hono-mark.svg);--w:15px;--h:19px;--bw:15px;--mx:0px;--my:0.5px" />Hono</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/express" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/express-mark.svg);--w:21px;--h:15.5px;--bw:21px;--mx:0px;--my:2.5px" />Express</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/fastify" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/fastify-mark.svg);--w:20.5px;--h:13px;--bw:21px;--mx:0.5px;--my:3.5px" />Fastify</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/elysia" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/elysia-mark.svg);--w:14px;--h:18px;--bw:14px;--mx:0px;--my:1px" />Elysia</NuxtLink></li><li><NuxtLink to="/integrate/frameworks/orpc" prefetch-on="interaction"><i style="--src:url(/landing/frameworks/orpc-mark.svg);--w:15px;--h:15px;--bw:15px;--mx:0px;--my:2.5px" />oRPC</NuxtLink></li>
        </ul>
        <p>Coming from pino, winston or OpenTelemetry? <NuxtLink class="ln" to="/reference/vs-other-loggers" prefetch-on="interaction">See how evlog compares</NuxtLink>.</p>
        <!-- eslint-enable vue/singleline-html-element-content-newline -->
      </div>
    </div>
  </section>
</template>

<style>
.lp #core {
  .requests { font: var(--t-cmd); }
  .lookup { display: flex; align-items: center; justify-content: space-between; gap: 0 var(--sp16); flex-wrap: wrap; padding-inline: var(--sp24); }
  .lookup code { color: var(--ink-blue); font: inherit; }
  .lookup span, .requests time { color: var(--fg-3); }
  .lookup [role=group] { display: flex; gap: var(--sp20); }
  .lookup button { position: relative; height: 48px; font: 500 13px/20px var(--sans); color: var(--fg-3); transition: color .15s; }
  .lookup button:focus-visible { outline-offset: -1px; }
  .lookup button::after { content: ''; position: absolute; inset: auto 0 -1px; height: 2px; border-radius: 2px; background: var(--ink-blue); opacity: 0; scale: .7 1; transition: opacity .14s, scale .18s var(--ease); }
  .lookup button:hover, .lookup button[aria-pressed=true] { color: var(--fg); }
  .lookup button[aria-pressed=true]::after { opacity: 1; scale: 1; }
  .requests a { display: grid; grid-template-columns: 15ch 22ch 5ch 1fr auto; align-items: center; gap: var(--sp12); border-top: 1px solid var(--edge); padding: var(--sp16) var(--sp24); color: var(--fg-2); }
  .requests a:last-child { border-radius: 0 0 var(--r2) var(--r2); background: color-mix(in srgb, var(--diff-add-fg) 4%, transparent); }
  .requests a:last-child .outcome { color: var(--diff-add-fg); }
  .requests a:focus-visible { outline-offset: -2px; }
  .requests a:is(:hover, :focus-visible) { background: var(--wash); }
  .requests .status { color: var(--diff-add-fg); }
  .requests .denied { color: var(--diff-del-fg); }
  .outcome { display: grid; color: var(--fg); }
  .outcome span { grid-area: 1 / 1; }
  .outcome [aria-hidden=true] { opacity: 0; }
  .requests svg { stroke: var(--ink-blue); fill: none; }
  @media (prefers-reduced-motion: no-preference) {
    .requests svg { transition: translate .2s var(--ease); }
    .requests a:hover svg { translate: 0 3px; }
    .outcome span { transition: translate .36s var(--ease) calc(.04s * var(--step)), opacity .24s ease calc(.04s * var(--step)); }
    .outcome [aria-hidden=true] { translate: 0 6px; }
    .mo &:not(.in) .outcome { translate: 0 5px; }
    .mo &.in .outcome { transition: translate .4s var(--ease) calc(.08s * var(--step)); }
  }
  .explain { margin-top: var(--fig); max-width: 72ch; text-wrap: pretty; }
  .explain a { color: var(--ink-blue); }
  .cf { --lh: 22px; margin-top: var(--sp24); }

  .ed, .tm { --fg-3: var(--fg-3-lift); --pi: var(--sp20); border-radius: var(--r-lg); font: var(--t-code); color: var(--fg-2); }
  .ed { grid-column: 1 / span 6; background: var(--surface); box-shadow: var(--shadow-panel); }
  .tm { grid-column: 7 / span 6; display: flex; flex-direction: column; background: var(--surface-2); box-shadow: var(--shadow-pop); scroll-margin-top: calc(var(--reading-top) + var(--sp16)); }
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
  [data-k="team"] { --key: var(--ink-blue); }
  [data-k="order"] { --key: #c5a6ff; }
  [data-k="actor"] { --key: #6edaca; }
  .m::before, .m::after { content: ""; position: absolute; top: 0; bottom: 0; left: var(--bx, 0px); }
  .m::before { right: var(--bx, 0px); z-index: -1; background: color-mix(in srgb, var(--key) 7%, transparent); }
  .m::after { width: 2px; background: var(--key); }
  .tl.m { --bx: calc(-1 * var(--sp20)); }
  .cl.m .hk, .cl.m .fn, .tl.m .k { color: var(--key); }
  .m::before, .m::after { opacity: var(--highlight, 1); transition: opacity .2s var(--ease); }
  .cf[data-active="team"] [data-k]:not([data-k="team"]),
  .cf[data-active="order"] [data-k]:not([data-k="order"]),
  .cf[data-active="actor"] [data-k]:not([data-k="actor"]) {
    --highlight: 0;
  }

  .fw { margin-top: var(--fig); padding-top: var(--sp24); box-shadow: inset 0 1px var(--rule); }
  .fw p { font: var(--t-ui); color: var(--fg-2); }
  .fw p code { font: var(--t-ui); font-family: var(--mono); color: var(--fg); }
  .fw ul { display: flex; flex-wrap: wrap; gap: var(--sp16) var(--sp40); margin-top: var(--sp20); list-style: none; }
  .fw ul + p { margin-top: var(--sp20); }
  .fw li { display: flex; font: var(--t-ui); color: var(--fg-3); white-space: nowrap; }
  .fw li a { display: flex; align-items: center; gap: var(--sp8); transition: color .2s var(--ease); }
  .fw li a:hover { color: var(--fg); }
  /* the mark's box is whole pixels; the mark sits inside it on half pixels */
  .fw li i { flex: none; width: var(--bw); height: 20px; background: currentColor; -webkit-mask: var(--src) var(--mx) var(--my) / var(--w) var(--h) no-repeat; mask: var(--src) var(--mx) var(--my) / var(--w) var(--h) no-repeat; }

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
    .requests { font: var(--t-code); }
    .lookup { padding-inline: var(--sp16); }
    .requests a { grid-template-columns: auto 1fr auto auto; gap: var(--sp4) var(--sp8); padding: var(--sp12) var(--sp16); }
    .requests .outcome { grid-column: 1 / 4; font: var(--t-ui); }
    .requests svg { grid-area: 1 / 4 / 3; }
    .ed, .tm { grid-column: 1 / -1; }
    .tm { grid-row: 1; margin-bottom: var(--sp16); }
    .fw ul { gap: var(--sp16) var(--sp24); }
  }
  @media (max-width: 440px) {
    .lookup code { width: 100%; padding-top: var(--sp12); }
    .lookup button { height: 44px; }
  }
  @media (max-width: 420px) {
    .ed .bar span { display: none; }
    .requests time { display: none; }
    .requests a { grid-template-columns: 1fr auto auto; }
    .requests .outcome { grid-column: 1 / 3; }
    .requests svg { grid-area: 1 / 3 / 3; }
  }
}

.lp [data-view=story] #core {
  .requests { font: var(--t-body); }
  .requests a { grid-template-columns: 28% 5ch 1fr auto; }
  .requests .status, .lookup code { font: var(--t-cmd); }
  .moment { display: flex; align-items: center; gap: var(--sp16); font: var(--t-ui); }
  .moment time { display: block; font: var(--t-code); }
  .tm { grid-column: 1 / -1; box-shadow: none; background: none; }
  .tm .bar, .out { display: none; }
  .reason { font: var(--t-body); color: var(--fg-2); text-wrap: pretty; }
  .reason strong { font-weight: 500; color: var(--fg); margin-right: var(--sp8); }
  @media (max-width: 860px) {
    .requests a { grid-template-columns: 1fr auto auto; }
    .moment { gap: var(--sp8); }
    .requests .outcome { grid-column: 1 / 3; }
    .requests svg { grid-area: 1 / 3 / 3; }
  }
}
</style>
