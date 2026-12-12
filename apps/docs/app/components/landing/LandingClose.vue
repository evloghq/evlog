<script setup lang="ts">
import { version } from 'evlog/package.json'
import { startClose } from '~/utils/landing/close'

const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}

onMounted(() => {
  stop = startClose(root.value!)
})
onBeforeUnmount(() => stop())
</script>

<template>
  <section id="start" ref="root" class="sec wrap" data-section="landing-close">
    <div class="bk">
      <div class="sh g12">
        <h2>Add evlog to your&nbsp;app</h2>
        <p class="lede">
          One command finds your framework, installs evlog, wires it in and writes the rules your coding agent follows.
        </p>
        <div class="do">
          <LandingCommand />
          <NuxtLink class="btn" to="/start/quick-start">
            Read the quick start<svg class="ar" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5h7.5M6.5 3.5l3 3-3 3" /></svg>
          </NuxtLink>
        </div>
      </div>
      <figure class="scene" aria-label="A successful checkout lights up the receipts task on the server. The checkout event shows that the shop sent the receipt.">
        <div class="stage" aria-hidden="true">
          <picture><source media="(max-width: 860px)" srcset="/landing/close/poster-390.webp"><img class="poster" src="/landing/close/poster-1264.webp" alt="" decoding="async"></picture>
          <canvas />
          <svg class="ov" />
          <div class="model" />
        </div>
        <div class="ev" data-ev>
          <p class="eh">
            <span class="d" data-ts>14:09:42.716</span> <span class="v">INFO</span> <span class="d">[shop]</span> <span class="rq"><span class="v">POST /api/checkout</span> <span class="v">200</span> <span class="d">in <span data-du>2.08s</span></span></span>
          </p>
          <ul class="tree">
            <li><span class="k">user:</span> <span class="m">id=usr_c7ee plan=free</span></li>
            <li><span class="k">cart:</span> <span class="m">items=3 total=95</span></li>
            <li><span class="k">tax:</span> <span class="m">cache=miss lookupMs=1525</span></li>
            <li><span class="k">payment:</span> <span class="m">stripe status=succeeded</span></li>
            <li class="f" data-focal data-new>
              <span class="a">receipt:</span> <span class="v">sent=true ms=176</span>
            </li>
            <li><span class="k">region:</span> <span class="m">eu-west-1</span></li>
          </ul>
        </div>
      </figure>
    </div>
    <footer class="foot">
      <div class="f-top g12">
        <div class="sign">
          <a class="brand" href="#" aria-label="evlog"><svg class="sym" viewBox="0 0 16 16" aria-hidden="true"><circle class="ring" cx="8" cy="8" r="6.5" /><circle class="dot" cx="8" cy="8" r="3" /></svg><span class="wm">evlog</span></a>
          <p class="tag">
            Observability for you and your agents
          </p>
          <p class="st">
            <span>v{{ version }}</span><span>MIT</span><span>0 dependencies</span>
          </p>
        </div>
        <nav class="links" aria-label="evlog links">
          <div><p>Docs</p><ul><li><NuxtLink class="ln" to="/start/introduction">
            Introduction
          </NuxtLink></li><li><NuxtLink class="ln" to="/start/why-evlog">
            Why evlog
          </NuxtLink></li><li><NuxtLink class="ln" to="/start/quick-start">
            Quick start
          </NuxtLink></li></ul></div>
          <div><p>Source</p><ul><li><a class="ln" href="https://github.com/evloghq/evlog">GitHub</a></li><li><a class="ln" href="https://www.npmjs.com/package/evlog">npm</a></li><li><a class="ln" href="https://github.com/evloghq/evlog/releases">Changelog</a></li></ul></div>
          <div><p>Agents</p><ul><li><NuxtLink class="ln" to="/reference/agent-skills">
            Agent skills
          </NuxtLink></li><li><NuxtLink class="ln" to="/reference/mcp">
            Docs MCP
          </NuxtLink></li><li><a class="ln" href="/llms.txt">llms.txt</a></li></ul></div>
        </nav>
      </div>
    </footer>
  </section>
</template>

<style>
/* The lit frame doubles as the poster for reduced motion and browsers without WebGPU. */
.lp #start {
  .bk { position: relative; height: 720px; }
  .sh { position: relative; z-index: 2; pointer-events: none; }
  .sh > * { pointer-events: auto; }
  .sh h2 { font: var(--t-display); letter-spacing: -.055em; }
  .sh .lede { grid-column: 1 / span 4; margin-top: var(--sp32); }
  /* 48: the copy button's "Copied" rises 36 px above the field */
  .do { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp12); margin-top: var(--sp48); }
  .do .cmd { height: 46px; border-radius: 15px; padding-inline: 16px 8px; }

  .scene { position: absolute; inset: 0 calc(-1 * var(--pad)); }
  .stage { position: absolute; inset: 0; }
  .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; opacity: 0; transition: opacity .3s var(--ease); }
  .stage.live canvas { opacity: 1; }
  /* the lit frame, rendered at 1264 × 720 with its anchor at 702, 474; under 1264 px the model scales by --ck about
     its anchor, --cx (close.ts) */
  .poster { position: absolute; left: calc(var(--cx, calc(50% + 70px)) - 702px * var(--ck, 1)); top: calc(474px * (1 - var(--ck, 1))); width: calc(1264px * var(--ck, 1)); height: calc(720px * var(--ck, 1)); pointer-events: none; }
  .ov { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
  .model { position: absolute; inset: 0; pointer-events: none; }
  .model > * { position: absolute; left: 0; top: 0; will-change: transform; }
  .model > [hidden] { display: none; }

  .dir { display: flex; flex-direction: column; font: var(--t-code); color: var(--fg-2); white-space: nowrap; }
  .dir .k { color: var(--fg-3); }
  .dir.bound { flex-direction: row; gap: var(--sp8); }
  .ov .riser { stroke: var(--line); stroke-width: 1; fill: none; }
  .ov .ldot { fill: var(--fg-3); }
  .ov .hair { stroke: var(--fg-3); stroke-width: 1; fill: none; }
  .ov .dot { fill: var(--accent); }
  .ov .ring { fill: none; stroke: var(--accent); stroke-opacity: .6; }
  .ov .ring.off { stroke: var(--fg-3); stroke-opacity: 1; }

  .ev { --mid: 12px; --ind: 24px; --tx: 8px; position: absolute; left: 0; top: 0; visibility: hidden; font: var(--t-cmd); color: var(--fg-2); white-space: nowrap; will-change: transform; }
  .ev[data-placed] { visibility: visible; }
  .ev .eh { min-height: 48px; }
  .ev .rq { display: block; }
  .ev .d, .ev .k { color: var(--fg-3); }
  .ev .v { color: var(--fg); }
  .ev .m { color: var(--fg-2); }
  .ev .a { color: var(--ink-blue); }
  .ev [data-new] { overflow: hidden; background: linear-gradient(90deg, transparent, var(--wash) var(--ind) 75%, transparent); }

  .foot { margin-top: var(--sp96); padding-top: var(--sp48); box-shadow: inset 0 1px var(--rule); }
  .f-top { align-items: stretch; }
  .sign { grid-column: 1 / span 6; display: flex; flex-direction: column; align-items: flex-start; }
  .sign .brand { gap: var(--sp12); }
  .sign .sym { width: 24px; height: 24px; }
  .sign .wm { font: 500 24px/32px var(--sans); letter-spacing: -.02em; }
  .sign .tag { margin-top: var(--sp12); font: var(--t-ui); color: var(--fg-2); }
  .st { display: flex; gap: var(--sp24); margin-top: auto; padding-top: var(--sp24); font: var(--t-code); color: var(--fg-3); }
  .links { grid-column: 9 / -1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: var(--gut); }
  .links p { margin-bottom: var(--sp16); font: var(--t-ui); color: var(--ink-blue); }
  .links ul { display: grid; row-gap: var(--sp8); list-style: none; font: var(--t-ui); white-space: nowrap; }

  @media (max-width: 1180px) {
    .sh .lede { grid-column: 1 / span 5; }
    /* the model scales down here and the event does not: it takes the code size, so it stays inside the grid */
    .ev { --mid: 10px; --ind: 20px; --tx: 6px; font: var(--t-code); }
    .ev .eh { min-height: 40px; }
    .ev .tree { margin-top: var(--sp8); }
    .links { grid-column: 8 / -1; }
  }
  @media (max-width: 860px) {
    .bk { height: auto; }
    .sh .lede { grid-column: 1 / -1; margin-top: var(--sp16); }
    .do { margin-top: var(--sp40); }
    .do > * { min-width: 100%; max-width: 100%; }
    .do .btn { justify-content: center; }
    .do .btn .ar { margin: 0; }
    .scene { position: relative; inset: auto; margin: var(--sp16) calc(-1 * var(--pad)) 0; }
    .stage { position: relative; height: 288px; }
    .poster { left: calc(var(--cx, calc(50% - 16px)) - 179px); top: 0; width: 390px; height: 288px; }
    /* Resizing from desktop leaves the projected camera coordinates on the event. */
    .ev { --mid: 10px; --ind: 20px; --tx: 6px; position: static; transform: none !important; visibility: visible; margin: 0 var(--pad); font: var(--t-code); }
    .ev .eh { min-height: 40px; }
    .ev .tree { margin-top: var(--sp8); }
    .foot { margin-top: var(--sp64); padding-top: var(--sp32); }
    .sign, .links { grid-column: 1 / -1; }
    .links { grid-row: 1; margin-bottom: var(--sp48); }
    .st { padding-top: var(--sp32); }
  }
  @media (max-width: 359px) {
    .links { column-gap: var(--sp8); }
    .links ul { white-space: normal; }
    .st { gap: var(--sp12); }
  }
}
</style>
