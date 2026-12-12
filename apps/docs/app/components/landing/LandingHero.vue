<script setup lang="ts">
import { startHero } from '~/utils/landing/hero'

const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}

onMounted(() => {
  stop = startHero(root.value!)
})
onBeforeUnmount(() => stop())
</script>

<template>
  <section ref="root" class="hero glass" data-section="landing-hero">
    <div class="stage" aria-hidden="true">
      <picture><source media="(max-width: 860px)" srcset="/landing/hero/poster-390.webp"><img class="poster" src="/landing/hero/poster-1440.webp" alt="" fetchpriority="high" decoding="async"></picture>
      <canvas />
      <svg class="ov" />
    </div>
    <header class="nav wrap">
      <a class="brand" href="#" aria-label="evlog">
        <svg class="sym" viewBox="0 0 16 16" aria-hidden="true"><circle class="ring" cx="8" cy="8" r="6.5" /><circle class="dot" cx="8" cy="8" r="3" /></svg>
        <span class="wm">evlog</span>
      </a>
      <nav class="menu">
        <NuxtLink class="ln" to="/start/introduction">
          Docs
        </NuxtLink><a class="ln" href="#core">Wide events</a><a class="ln" href="#signals">Signals</a><a class="ln" href="#agent">Agents</a><a class="ln" href="#ai">AI</a><a class="ln" href="#drains">Drains</a><a class="ln" href="#audit">Audit</a>
      </nav>
      <div class="end">
        <a class="ln" href="https://github.com/evloghq/evlog">GitHub</a><a class="btn sm" href="#start">Get started</a>
      </div>
    </header>
    <div class="copy wrap">
      <h1>Stop digging<br>through logs</h1>
      <p class="sub">
        evlog writes one event per request: every field you set along the way, the error with its why and fix, the status and the duration. You read one event instead of searching twenty lines, and so does your coding agent.
      </p>
      <div class="actions">
        <NuxtLink class="btn" to="/start/quick-start">
          Get started<svg class="ar" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5h7.5M6.5 3.5l3 3-3 3" /></svg>
        </NuxtLink>
        <LandingCommand />
      </div>
    </div>
    <figure class="model" aria-label="The shop as a model in frosted glass: browser windows on the left send a checkout to the server, whose drawers are its routes; the server calls Redis and Postgres inside the app and Stripe and a tax API outside it. evlog turns the request into one event; the slow call to the tax API is its cause. The receipts task on top of the server has no logger and stays dark.">
      <div class="ev" data-ev />
    </figure>
  </section>
</template>

<style>
/* The model is one canvas over a poster of its first frame; labels and the event are HTML and SVG on top, placed by
   projecting the same camera. The canvas has no mask and no box: its floor is the page's ground, so its edges are not
   there to hide. */
.lp .hero.glass { position: relative; height: clamp(720px, 100svh, 980px); overflow: hidden; display: block; }
.lp .hero .stage { position: absolute; inset: 0; }
.lp .hero .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; opacity: 0; transition: opacity .3s var(--ease); }
.lp .hero.live .stage canvas { opacity: 1; }
/* frame zero, rendered at 1440 × 900; the camera's anchor scales by --k in a hero shorter than
   900 px, so the poster lines up at any size */
.lp .hero .stage .poster { position: absolute; left: calc(50% - 720px * var(--k, 1)); top: 0; width: calc(1440px * var(--k, 1)); height: calc(900px * var(--k, 1)); pointer-events: none; }
.lp .hero .stage .ov { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }

.lp .hero.glass .nav { position: relative; z-index: 3; }
.lp .hero.glass .copy { position: relative; z-index: 2; padding-top: var(--sp64); pointer-events: none; }
.lp .hero.glass .copy > * { pointer-events: auto; }
.lp .hero.glass h1 { font: var(--t-display); letter-spacing: var(--tr-display); }
.lp .hero.glass .sub { max-width: 408px; margin-top: var(--sp32); }
.lp .hero.glass .actions { margin-top: var(--sp32); }

.lp .hero .model { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.lp .hero .model > .ev, .lp .hero .model > [data-at] { position: absolute; left: 0; top: 0; will-change: transform; }
.lp .hero .model > .ev { visibility: hidden; }
.lp .hero .model > [data-placed] { visibility: visible; }
.lp .hero .model > [hidden] { display: none; }

/* labels, one grammar for every volume: a dot on the roof's back-left corner, a riser, the path on it */
.lp .hero .dir { display: flex; flex-direction: column; font: var(--t-code); color: var(--fg-2); white-space: nowrap; }
.lp .hero .dir .n { color: var(--fg); }
.lp .hero .dir .k { color: var(--fg-3); }

.lp .hero .ev { --mid: 12px; --ind: 24px; --tx: 8px; font: var(--t-cmd); color: var(--fg-2); white-space: nowrap; }
.lp .hero .ev .eh { height: 48px; }
.lp .hero .ev .rq { display: block; }
.lp .hero .ev .d, .lp .hero .ev .k { color: var(--fg-3); }
.lp .hero .ev .v { color: var(--fg); }
.lp .hero .ev .m { color: var(--fg-2); }
.lp .hero .ev .a { color: var(--acc-ink); }
.lp .hero .ev .tree { margin-top: 12px; }
.lp .hero .ev .tree li { transition: opacity .3s var(--ease), transform .3s var(--ease); }
.lp .hero .ev .tree li:nth-child(2) { transition-delay: .04s; }
.lp .hero .ev .tree li:nth-child(3) { transition-delay: .08s; }
.lp .hero .ev .tree li:nth-child(4) { transition-delay: .12s; }
.lp .hero .ev.swap .tree li { transition: none; opacity: 0; transform: translateY(4px); }
.still .lp .hero .ev .tree li { transition: none; }

.lp .hero .ov .hair { stroke: var(--fg-3); stroke-width: 1; fill: none; }
.lp .hero .ov .riser { stroke: var(--line); stroke-width: 1; fill: none; }
.lp .hero .ov .ldot { fill: var(--fg-3); }
.lp .hero .ov .dot { fill: var(--accent); }
.lp .hero .ov .ring { fill: none; stroke: var(--accent); stroke-opacity: .6; }
.lp .hero .ov .ring.off { stroke: var(--fg-3); stroke-opacity: 1; }

@media (max-width: 1180px) {
  .lp .hero.glass .sub { max-width: 400px; }
}
@media (max-width: 860px) {
  .lp .hero.glass { height: 1040px; }
  .lp .hero .stage .poster { left: calc(50% - 195px); width: 390px; height: 1040px; }
  .lp .hero.glass .copy { padding-top: var(--sp32); }
  .lp .hero.glass .sub { margin-top: var(--sp24); }
  .lp .hero.glass .actions .cmd { width: 100%; }
  .lp .hero .ev { --mid: 10px; --ind: 20px; --tx: 6px; font: var(--t-code); }
  .lp .hero .ev .eh { height: 40px; }
  .lp .hero .ev .tree { margin-top: 8px; }
  /* the floor's light reaches under the slot on the phone: the page's own ground behind the type, never a box */
  .lp .hero .ev::before { content: ""; position: absolute; inset: -24px -20px -24px -20px; z-index: -1; background: radial-gradient(closest-side, rgba(8, 8, 10, .92), rgba(8, 8, 10, .8) 60%, rgba(8, 8, 10, 0)); }
}

/* the routes, printed on the drawers' lit fronts in the ground's ink, sheared onto the face by hero.ts */
.lp .hero .model > .route { transform-origin: 0 0; font: 500 12px/12px var(--mono); color: #0B0B0E; white-space: nowrap; letter-spacing: 0; }
.lp .hero .dir.bound { flex-direction: row; gap: 8px; }
.lp .hero .ev .du { color: var(--fg-3); }
.lp .hero .ev.run .du { color: var(--fg-2); }
</style>
