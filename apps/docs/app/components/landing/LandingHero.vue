<script setup lang="ts">
import { useIntersectionObserver, usePreferredReducedMotion } from '@vueuse/core'
import { createRackWheel } from '~/utils/landing/rack-wheel'
import { versionLink } from '~/utils/versions'

const beta = configuredVersions().find(entry => entry.prerelease && entry.url && entry.badge)
const demos = [
  {
    to: '/learn/simple-logging', name: 'Simple logging',
    output: [['INFO  [auth]', 'User logged in'], ['WARN  [cache]', 'Cache miss']],
    code: ['log.info(\'auth\', \'User logged in\')', 'log.warn(\'cache\', \'Cache miss\')'],
  },
  {
    to: '/learn/lifecycle', name: 'Request context',
    output: [['user.id', 'usr_c7ee'], ['user.plan', 'free']],
    code: ['const log = useLogger(event)', 'log.set({ user: { id, plan } })'],
  },
  {
    to: '#core', name: 'Wide events',
    output: [['POST /api/tickets', '47 ms'], ['ord_8812 · bot_7', '403 Forbidden']],
    code: ['log.set({ order: { id: order.id } })', 'log.set({ actor: { id: actor.id } })'],
  },
  {
    to: '#errors', name: 'Structured errors',
    output: [['Why', 'Viewers cannot open tickets'], ['Fix', 'Ask an admin to review access']],
    code: ['why: \'Viewers cannot open tickets\',', 'fix: \'Ask an admin to review access\''],
  },
  {
    to: '/learn/redaction', name: 'Redaction',
    output: [['Email', 'a***@***.com'], ['Card number', '****1111']],
    code: ['defineEvlog({ redact: true })', '// On by default in production'],
  },
  {
    to: '#sampling', name: 'Sampling',
    output: [['Routine requests', 'Sample 10%'], ['1 s or slower', 'Keep all']],
    code: ['rates: { info: 10 },', 'keep: [{ duration: 1000 }]'],
  },
  {
    to: '#drains', name: 'Drains',
    output: [['Cloud', 'Axiom'], ['Local copy', '.evlog/logs']],
    code: ['const drain = composeDrains([', '  axiom, createFsDrain()])'],
  },
  {
    to: '#agent', name: 'Coding agents',
    output: [['Ticket requests denied', '19'], ['From bot_7', '17']],
    code: ['evlog logs --path /api/tickets \\', '  --status 403 --where team.id=acme'],
  },
  {
    to: '#signals', name: 'Signals',
    output: [['Chat returned', '200 OK'], ['False promise', '0.93 confidence']],
    code: ['ask: \'Did the bot overpromise?\',', 'keep: 0.8,'],
  },
  {
    to: '#ai', name: 'AI tracing',
    output: [['Model calls', '3'], ['openTicket', 'Failed after 47 ms']],
    code: ['const ai = createAILogger(log)', 'createEvlogIntegration(ai)'],
  },
  {
    to: '#audit', name: 'Audit logs',
    output: [['bot_7', 'editor → viewer'], ['Changed by', 'Theo Martin']],
    code: ['log.audit({ action: \'member.role\',', '  actor, target, reason, changes })'],
  },
  {
    to: '#pr', name: 'Pull requests',
    output: [['Observability score', '74 / 100'], ['Minimum score', '77 · Check failed']],
    code: ['evlog map --format github \\', '  --min-score 77'],
  },
]
const selected = ref(demos.findIndex(demo => demo.to === '#core'))
const showCode = ref(false)
const deck = useTemplateRef<HTMLElement>('deck')
const display = useTemplateRef<HTMLElement>('display')
const light = useTemplateRef<HTMLElement>('light')
const direction = ref(1)
const motion = usePreferredReducedMotion()
const active = computed(() => demos[selected.value]!)

watch([selected, showCode], ([index, code], [previous]) => {
  trackEvent('landing_example_changed', {
    example: active.value.to,
    action: index === previous ? 'switch_view' : 'select',
    view: code ? 'code' : 'output',
  })
})

function select(index: number) {
  if (!demos[index] || index === selected.value) return
  direction.value = Math.sign(index - selected.value)
  selected.value = index
  // NuxtLink replaces its anchor when switching between a fragment and a docs route.
  if (document.activeElement?.matches('.rack .slot, .rack .display a')) {
    nextTick(() => display.value?.querySelector('a')?.focus())
  }
}

const wheel = createRackWheel()
let screenVisible = false
useIntersectionObserver(display, ([entry]) => {
  screenVisible = entry?.intersectionRatio === 1
}, { threshold: 1 })

function scrollRack(event: WheelEvent) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || !event.cancelable) return
  const next = selected.value + Math.sign(event.deltaY)
  if (wheel(event, screenVisible && next >= 0 && next < demos.length)) select(next)
}

function reflect(event: PointerEvent) {
  if (event.pointerType === 'touch' || motion.value === 'reduce' || !deck.value || !light.value) return
  const { left, top, width, height } = deck.value.getBoundingClientRect()
  const x = (event.clientX - left) / width - 0.5
  const y = (event.clientY - top) / height - 0.5
  light.value.style.transform = `translate3d(${x * 90}%, ${y * 62}%, 0)`
}
</script>

<template>
  <section class="hero" data-section="landing-hero">
    <div class="copy wrap">
      <a v-if="beta" class="announcement" :href="versionLink(beta)">
        <span>{{ beta.label }} {{ beta.badge }}</span>
        Read the docs
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12M9 3l5 5-5 5" /></svg>
      </a>
      <h1>
        <span><span>Observability</span><br>for you<br class="wide"> and <br class="narrow">your agents</span>
      </h1>
      <p class="sub">
        <!-- eslint-disable-next-line vue/singleline-html-element-content-newline -->
        evlog is a TypeScript observability library that records <NuxtLink to="/learn/wide-events" prefetch-on="interaction">one wide event per request</NuxtLink>. See what happened in production and <a href="#pr">catch missing logs before you merge</a>.
      </p>
      <LandingActions>
        Fix your logs
      </LandingActions>
    </div>
    <figure class="rack" aria-label="Explore evlog examples">
      <div class="chassis" aria-hidden="true">
        <img
          src="/landing/hero/rack-satin.webp"
          alt=""
          width="2000"
          height="1800"
          fetchpriority="high"
          draggable="false"
        >
        <div class="reflection">
          <div ref="light" class="softbox" />
        </div>
      </div>
      <div
        ref="deck"
        class="deck"
        :style="{ '--direction': direction, '--selected': selected }"
        @wheel="scrollRack"
        @pointermove="reflect"
        @keydown.up.prevent="select(selected - 1)"
        @keydown.down.prevent="select(selected + 1)"
        @keydown.home.prevent="select(0)"
        @keydown.end.prevent="select(demos.length - 1)"
      >
        <button
          v-for="row in [-2, -1, 1, 2]"
          :key="row"
          type="button"
          class="slot"
          :disabled="!demos[selected + row]"
          :aria-hidden="!demos[selected + row]"
          :aria-label="demos[selected + row]?.name"
          :style="{ '--row': row, '--offset': row < 0 ? -6.05 : 6.05 }"
          @click="select(selected + row)"
        >
          <span class="track" aria-hidden="true">
            <span v-for="({ name }, index) in demos" :key="name"><span>{{ String(index + 1).padStart(2, '0') }}</span>{{ name }}</span>
          </span>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
        </button>
        <i class="led" aria-hidden="true" />
        <div ref="display" class="display">
          <NuxtLink :to="active.to" aria-describedby="example" prefetch-on="interaction">
            <span :key="selected">{{ active.name }}</span>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13 13 3M4 3h9v9" /></svg>
          </NuxtLink>
          <div class="modes" :class="{ source: showCode }">
            <button type="button" :aria-pressed="!showCode" @click="showCode = false">
              Output
            </button>
            <button type="button" :aria-pressed="showCode" @click="showCode = true">
              Code
            </button>
          </div>
          <div
            id="example"
            class="readout"
            :class="{ request: active.to === '#core' }"
            aria-live="polite"
            aria-atomic="true"
          >
            <div :key="`${selected}-${showCode}`">
              <template v-if="showCode">
                <code v-for="line in active.code" :key="line">{{ line }}</code>
              </template>
              <template v-else>
                <p v-for="[label, value] in active.output" :key="label">
                  {{ label }}<span>{{ value }}</span>
                </p>
              </template>
            </div>
          </div>
          <div class="dial" role="group" aria-label="Scroll through examples">
            <button type="button" aria-label="Previous example" :aria-disabled="selected === 0" @click="select(selected - 1)">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 10 5-5 5 5" /></svg>
            </button>
            <span class="scale" aria-hidden="true" :style="{ '--count': demos.length }">
              <i v-for="demo in demos" :key="demo.name" />
            </span>
            <button type="button" aria-label="Next example" :aria-disabled="selected === demos.length - 1" @click="select(selected + 1)">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
            </button>
          </div>
        </div>
      </div>
      <figcaption class="scroll-hint" @wheel="scrollRack">
        <svg viewBox="0 0 12 18" aria-hidden="true">
          <rect x=".75" y=".75" width="10.5" height="16.5" rx="5.25" />
          <path d="M6 4.5v3" />
        </svg>
        Scroll to explore
      </figcaption>
    </figure>
  </section>
</template>

<style>
.lp .hero {
  --rack: min(72vw, clamp(820px, 132svh, 1080px));
  position: relative;
  overflow: hidden;
  display: grid;
  padding-top: var(--sp80);
  min-height: clamp(650px, 96svh, 920px);
}
.lp .hero .copy { position: relative; z-index: 1; align-self: center; padding-bottom: var(--sp80); pointer-events: none; }
.lp .hero .copy > :not(.actions) { width: fit-content; pointer-events: auto; }
.lp .hero .announcement {
  display: flex;
  align-items: center;
  min-height: var(--sp32);
  padding-inline: var(--sp12);
  margin-bottom: var(--sp20);
  border: 1px solid #c5d9ff20;
  border-radius: var(--sp20);
  font: var(--t-ui);
  letter-spacing: -.015em;
  color: var(--fg-2);
  background: linear-gradient(105deg, #618eff1c, transparent 74%) #ffffff05;
  transition: border-color .2s, color .2s;
  span {
    padding-right: 10px;
    margin-right: 10px;
    border-right: 1px solid #b8cbff30;
    font: 12px/14px var(--mono);
    letter-spacing: 0;
    color: #b2ceff;
  }
  svg { margin-left: 6px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
  &:is(:hover, :focus-visible) { border-color: var(--line); color: var(--fg); }
}
.lp .hero h1 { font-size: min(6.15vw, 86px); font-weight: 400; line-height: 1.025; letter-spacing: -.065em; }
.lp .hero h1 .narrow { display: none; }
@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {
  /* With negative tracking, the final y and s extend beyond the gradient's clip. */
  .lp .hero h1 span { padding-inline-end: .1em; }
  /* One inline box carries the reveal across both line breaks. */
  .lp .hero h1 > span {
    margin-inline-end: -.1em;
    background-size: 300% 100%;
    background-clip: text;
    animation: hero-ink .9s ease-in-out .1s backwards;
  }
}
@keyframes hero-ink {
  from, to {
    color: transparent;
    background-image: linear-gradient(90deg, var(--fg) 33.34%, #87aff1 45%, #b5ddff 55%, #779fea 60%, transparent 66.67%);
  }
  from { background-position-x: 100%; filter: blur(1px); }
}
.lp .hero .sub { margin-top: 26px; max-width: min(41vw, 448px); font-size: 18px; line-height: 1.55; letter-spacing: -.018em; text-wrap: balance; }
.lp .hero .sub a { color: var(--fg); }
.lp .hero .sub a[href="/learn/wide-events"] { white-space: nowrap; }
.lp .hero .sub a:hover { text-decoration: underline #94b5ff; text-underline-offset: .2em; }
.lp .hero .actions { margin-top: 28px; }
.lp .hero .actions > * { pointer-events: auto; }
@media (min-width: 861px) {
  .lp .hero::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(var(--ground) 5%, transparent 24% 77%, var(--ground) 98%);
  }
}
.lp .hero .rack {
  position: absolute;
  width: var(--rack);
  aspect-ratio: 10 / 9;
  left: calc(50% - .19 * var(--rack) + clamp(0px, 30vw - 384px, 48px));
  top: calc(50% - .45 * var(--rack));
  container-type: inline-size;
  -webkit-user-select: none;
  user-select: none;
  --phosphor: #a7d7ff;
  --halo: #4686ff;
}
.lp .rack .scroll-hint {
  position: absolute;
  z-index: 1;
  left: 57.3%;
  top: calc(50% + clamp(250px, 48svh - 64px, 396px));
  translate: -50% -50%;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  color: #a5adbc;
  font: 400 12px/1 var(--sans);
  white-space: nowrap;
}
.lp .rack .scroll-hint::before, .lp .rack .scroll-hint::after {
  content: "";
  width: 48px;
  height: 1px;
  margin-inline: 5px;
  background: linear-gradient(90deg, transparent, #a7c6ff52);
}
.lp .rack .scroll-hint::after { scale: -1 1; }
.lp .rack .scroll-hint svg { width: 11px; fill: none; stroke: currentColor; stroke-linecap: round; }
.lp .rack .scroll-hint path { stroke: var(--phosphor); stroke-width: 1.5; }
@media (hover: none) {
  .lp .rack .scroll-hint { display: none; }
}
.lp .rack .chassis {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  mask-image: linear-gradient(transparent 2%, black 24% 78%, transparent 98%);
  /* Keep the beveled edges on the same pixel grid as controls gain and lose layers. */
  transform: translateZ(0);
}
.lp .rack img { display: block; width: 100%; height: 100%; filter: saturate(.8); }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .lp .rack .slot:is(:hover, :focus-visible) svg { color: var(--phosphor); }
}
@media (prefers-reduced-motion: no-preference) {
  .lp .rack .reflection {
    position: absolute;
    inset: 0;
    mask: url(/landing/hero/rack-satin.webp) center / 100% 100% luminance;
  }
  .lp .rack .reflection::before, .lp .rack .softbox {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 6% 38%, #f6faffac, #dceaff3d 45%, transparent),
      radial-gradient(ellipse 25% 32%, #d4e8ff81, #bed9ff24 60%, transparent);
    opacity: 0;
  }
  .lp .rack .reflection::before {
    content: "";
    animation: rack-light 1.05s cubic-bezier(.3, .55, .32, 1) .55s;
  }
}
@keyframes rack-light {
  from { transform: translateX(-35%); }
  33% { opacity: .95; }
  to { transform: translateX(37%); }
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .lp .rack .softbox {
    inset: 12% 18% 12% 32%;
    background-size: 200% 132%;
    background-position: center;
    transition: opacity .18s;
  }
  .lp .rack:has(.deck:hover) .softbox { opacity: 1; }
}
.lp .rack .deck {
  position: absolute;
  left: 32.8%;
  top: 26.32cqw;
  width: 49cqw;
  height: 46cqw;
  transform-origin: left center;
  transform: skewY(-9.09deg);
  white-space: nowrap;
  font: 400 clamp(13px, 1.76cqw, 18px)/1 var(--sans);
  letter-spacing: -.012em;
}
.lp .rack .deck::before { content: ""; position: absolute; inset: 0 -4cqw 0 -5cqw; }
.lp .rack .deck :is(button, a) svg { width: max(12px, 1.62cqw); fill: none; stroke: currentColor; }
.lp .rack .slot {
  position: absolute;
  top: calc((19.5 + var(--row) * 7.8 + var(--offset)) * 1cqw);
  left: 6.4cqw;
  display: flex;
  align-items: center;
  width: 38cqw;
  height: 7cqw;
  overflow: clip;
  mask-image: linear-gradient(transparent, black 30% 70%, transparent);
  letter-spacing: inherit;
  color: #ced3dc;
  transition: color .2s;
}
.lp .rack .slot:focus-visible { mask-image: none; }
.lp .rack .slot:disabled { pointer-events: none; }
.lp .rack .slot:disabled svg { opacity: 0; }
.lp .rack .track {
  position: absolute;
  inset: 0 auto 0 5.6cqw;
  transform: translateY(calc(-100% * (var(--selected) + var(--row))));
  transition: transform .36s cubic-bezier(.22, .78, .24, 1);
}
.lp .rack .track > span { display: flex; height: 100%; gap: 1.7cqw; align-items: center; }
.lp .rack .track > span > span { color: #9ba2af; font: 400 max(10px, 1.25cqw)/1 var(--mono); letter-spacing: .04em; }
.lp .rack .slot svg { margin-left: auto; transition: opacity .2s; }
.lp .rack .slot::before {
  content: "";
  position: absolute;
  top: 50%; left: 2.6cqw;
  width: .55cqw; height: .55cqw;
  border-radius: 50%;
  background: #def0ff;
  box-shadow: 0 0 .6cqw .18cqw var(--phosphor), 0 0 1.4cqw .4cqw var(--halo);
  opacity: 0;
  transform: translate(-50%, -50%);
  transition: opacity .2s;
}
.lp .rack .slot:is(:hover, :focus-visible)::before { opacity: 1; }
.lp .rack .slot:is(:hover, :focus-visible) { color: white; }
.lp .rack .led {
  position: absolute;
  top: 50%; left: 1.8cqw;
  translate: -50% -50%;
  width: .76cqw; height: .76cqw;
  border-radius: 50%;
  background: radial-gradient(circle at 42% 38%, white 12%, var(--phosphor) 48%, var(--halo) 84%);
  box-shadow: 0 0 0 .09cqw #102035aa, 0 .11cqw .06cqw .09cqw #fff7, 0 0 .55cqw .06cqw var(--phosphor), 0 0 1.5cqw .35cqw var(--halo);
}
.lp .rack .display {
  position: absolute;
  inset: 16.5cqw auto auto 5.9cqw;
  width: 40.8cqw;
  padding-right: 3cqw;
  height: 13cqw;
  display: grid;
  grid-template-rows: 5.1cqw 1fr;
  grid-template-columns: 1fr auto;
  align-items: center;
  color: #f6f9ff;
  text-shadow: 0 0 .45cqw #709ff747, 0 .1cqw .12cqw #000a;
}
.lp .rack .display::before {
  content: "";
  position: absolute;
  pointer-events: none;
  z-index: 1;
  inset: .2cqw -1.8cqw;
  border-radius: 1.1cqw;
  opacity: .36;
  /* The same phosphor apertures cover the lit type and the dark glass. */
  background:
    radial-gradient(ellipse .65px 1.18px at .5px 50%, #ff857718, transparent),
    radial-gradient(ellipse .65px 1.18px at 1.5px 50%, #7cffe421, transparent),
    radial-gradient(ellipse .65px 1.18px at 2.5px 50%, #669aff38, transparent),
    radial-gradient(ellipse 1.65px 1.35px, transparent 48%, #00031238);
  background-size: 3px 3px;
  box-shadow: inset 0 .32cqw .65cqw #0006, inset 0 -.1cqw .35cqw #abdaff0d;
}
.lp .rack .dial {
  position: absolute;
  inset: 0 -1.65cqw 0 auto;
  width: max(24px, 4cqw);
  display: grid;
  grid-template-rows: 1fr 1fr;
  color: var(--phosphor);
}
.lp .rack .dial button {
  display: grid;
  justify-items: center;
  padding-block: .9cqw;
  opacity: .77;
  transition: opacity .2s, color .2s;
}
.lp .rack .dial button:last-child { align-items: end; }
.lp .rack .dial button[aria-disabled="true"] { opacity: 1; cursor: default; }
.lp .rack .dial button[aria-disabled="true"] svg { opacity: .2; }
.lp .rack .dial button[aria-disabled="false"]:is(:hover, :focus-visible) { opacity: 1; color: white; }
.lp .rack .dial button:focus-visible { outline-offset: -2px; }
.lp .rack .dial svg { stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.6; transition: translate .25s var(--ease); }
.lp .rack .deck:hover .dial button:first-child[aria-disabled="false"] svg { translate: 0 -.28cqw; }
.lp .rack .deck:hover .dial button:last-child[aria-disabled="false"] svg { translate: 0 .28cqw; }
.lp .rack .scale {
  position: absolute;
  inset: 3.35cqw 0;
  display: grid;
  justify-items: center;
  align-items: center;
  pointer-events: none;
}
.lp .rack .scale i { width: .68cqw; height: 1px; background: #a7d7ff57; }
.lp .rack .scale::after {
  content: "";
  position: absolute;
  top: 0;
  height: calc(100% / var(--count));
  width: 1.38cqw;
  background: linear-gradient(currentColor, currentColor) center / 100% 2px no-repeat;
  filter: drop-shadow(0 0 .32cqw var(--halo));
  transform: translateY(calc(100% * var(--selected)));
  transition: transform .36s cubic-bezier(.22, .78, .24, 1);
}
.lp .rack .display a { display: inline-flex; width: fit-content; align-items: center; gap: .8cqw; font-weight: 500; height: 5.1cqw; }
.lp .rack .display a svg { color: var(--phosphor); }
.lp .rack .display a:hover { color: var(--phosphor); }
.lp .rack .modes {
  position: relative;
  display: flex;
  height: 100%;
  font: 400 max(11px, 1.36cqw)/1 var(--sans);
}
.lp .rack .modes button { width: 7.6cqw; color: #9baac1; transition: color .25s; }
.lp .rack .modes button:is(:hover, :focus-visible, [aria-pressed="true"]) { color: var(--phosphor); }
.lp .rack .modes::after {
  content: "";
  position: absolute;
  inset: auto .7cqw 0;
  width: 6.2cqw;
  height: max(1px, .14cqw);
  background: var(--phosphor);
  box-shadow: 0 0 .65cqw var(--halo);
  transition: translate .35s var(--ease);
}
.lp .rack .modes.source::after { translate: 7.6cqw; }
.lp .rack .readout {
  grid-column: 1 / -1;
  align-self: stretch;
  padding-top: 1cqw;
  box-shadow: 0 -1px #aecfff33;
  color: #acb9cb;
  font: 400 max(10px, 1.55cqw)/2.85cqw var(--mono);
  letter-spacing: -.015em;
}
.lp .rack .readout p { display: flex; justify-content: space-between; }
.lp .rack .readout span { color: #ecf3ff; }
.lp .rack .readout code { display: block; white-space: pre; font: inherit; color: var(--phosphor); }
.lp .rack .request p:first-child { color: #daeaff; }
.lp .rack .request p:last-child span { color: #ffb39c; }
@media (prefers-reduced-motion: no-preference) {
  .lp .rack .scroll-hint path { animation: wheel-hint 1.5s ease-in-out .7s 2; }
  .lp .rack .display a span, .lp .rack .readout > div { animation: readout .28s var(--ease); }
}
@keyframes wheel-hint { 50% { transform: translateY(3px); opacity: .55; } }
@keyframes readout { from { transform: translateY(calc(.8cqw * var(--direction))); opacity: .5; } }

@media (max-width: 860px) {
  .lp .hero { --rack: clamp(568px, 158vw, 880px); display: block; min-height: 0; padding-top: var(--nav-height); }
  .lp .hero .copy { display: grid; justify-items: center; text-align: center; padding-block: clamp(32px, 5svh, 56px) 0; }
  .lp .hero h1 { font-size: min(13.6vw, 76px); }
  .lp .hero h1 .wide { display: none; }
  .lp .hero h1 .narrow { display: inline; }
  .lp .hero .sub { max-width: 420px; font: var(--t-body); margin-top: var(--sp20); }
  .lp .hero .actions { margin-top: var(--sp24); }
  .lp .hero .rack {
    position: relative;
    left: calc(50% - .563 * var(--rack));
    top: auto;
    margin-top: calc(-.09 * var(--rack));
  }
  .lp .rack .scroll-hint { top: 90%; left: 56.3%; }
  .lp .rack .chassis { mask-image: linear-gradient(transparent 8%, black 24% 78%, transparent 98%); }
}
</style>
