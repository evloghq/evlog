<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { createRackWheel } from '~/utils/landing/rack-wheel'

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
    output: [['POST /api/checkout', '1.20 s'], ['usr_c7ee · 3 items', '402 Card declined']],
    code: ['log.set({ user: { id: user.id } })', 'log.set({ cart: { items: 3 } })'],
  },
  {
    to: '#errors', name: 'Structured errors',
    output: [['Why', 'Card declined by issuer'], ['Fix', 'Try another payment method']],
    code: ['why: \'Card declined by issuer\',', 'fix: \'Try another payment method\''],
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
    output: [['Slow checkouts', '2,914'], ['Tax cache misses', '2,914']],
    code: ['evlog logs slow --since 50m \\', '  --path /api/checkout'],
  },
  {
    to: '#signals', name: 'Signals',
    output: [['Checkout returned', '200 OK'], ['Payment pending', 'No order created']],
    code: ['ask: \'Did checkout fail?\',', 'keep: 0.8'],
  },
  {
    to: '#ai', name: 'AI tracing',
    output: [['Model calls', '3'], ['refundOrder', 'Failed after 4.81 s']],
    code: ['const ai = createAILogger(log)', 'const model = ai.wrap(baseModel)'],
  },
  {
    to: '#audit', name: 'Audit logs',
    output: [['Refund · ord_8812', '€129.00'], ['Issued by', 'Theo Martin']],
    code: ['log.audit({ action: \'order.refund\',', '  actor, target, reason })'],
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

function select(index: number) {
  if (!demos[index] || index === selected.value) return
  direction.value = Math.sign(index - selected.value)
  selected.value = index
  // NuxtLink replaces its anchor when switching between a fragment and a docs route.
  if (document.activeElement?.matches('.rack .slot, .rack .display a')) {
    nextTick(() => display.value?.querySelector('a')?.focus({ preventScroll: true }))
  }
}

const wheel = createRackWheel()

// During hydration Vue can attach the hero listeners before it sets the rack refs.
function scrollRack(event: WheelEvent) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || !display.value || !deck.value) return
  const next = selected.value + Math.sign(event.deltaY)
  const screen = display.value.getBoundingClientRect()
  const step = wheel(event, event.cancelable && !!(event.target as Element).closest('.deck, .scroll-hint')
    && next >= 0 && next < demos.length && screen.top >= 0 && screen.bottom <= window.innerHeight)
  if (step) select(selected.value + step)
}

function reflect(event: PointerEvent) {
  if (event.pointerType === 'touch' || motion.value === 'reduce' || !deck.value || !light.value) return
  const { left, top, width, height } = deck.value.getBoundingClientRect()
  const x = Math.atan(2 * (event.clientX - left) / width - 1)
  const y = Math.atan(2 * (event.clientY - top) / height - 1)
  light.value.style.transform = `translate3d(${x * 29 + 7}%, ${y * 31}%, 0)`
}
</script>

<template>
  <section class="hero" data-section="landing-hero" @wheel="scrollRack" @pointermove="reflect">
    <header class="nav wrap">
      <a class="brand" href="#" aria-label="evlog">
        <svg class="sym" viewBox="0 0 16 16" aria-hidden="true"><circle class="ring" cx="8" cy="8" r="6.5" /><circle class="dot" cx="8" cy="8" r="3" /></svg>
        <span class="wm">evlog</span>
      </a>
      <nav class="end">
        <NuxtLink class="ln" to="/start/introduction">
          Docs
        </NuxtLink>
        <NuxtLink class="ln" to="/cli/overview">
          CLI
        </NuxtLink>
        <a class="ln" href="https://github.com/evloghq/evlog">GitHub ↗</a>
      </nav>
    </header>
    <div class="copy wrap">
      <h1>
        <span><span>Observability</span><br>for you<br>and your agents</span>
      </h1>
      <p class="sub">
        Debug production without piecing together scattered logs. evlog captures the user, timing, and errors in <a href="#core">one wide event per request</a>.
      </p>
      <div class="actions">
        <NuxtLink class="btn" to="/start/quick-start">
          Fix your logs<svg class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12m-5-5 5 5-5 5" /></svg>
        </NuxtLink>
        <LandingCommand agent />
        <LandingCommand />
      </div>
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
          <NuxtLink :to="active.to" aria-describedby="example">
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
      <figcaption class="scroll-hint">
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
  grid-template-rows: auto 1fr;
  min-height: clamp(650px, 96svh, 920px);
}
.lp .hero .nav { position: relative; z-index: 1; height: 80px; grid-template-columns: 1fr auto; }
.lp .hero .nav .end .ln { display: inline-block; }
.lp .hero .copy { position: relative; z-index: 1; align-self: center; padding-bottom: var(--sp80); pointer-events: none; }
.lp .hero .copy > :not(.actions) { width: fit-content; pointer-events: auto; }
.lp .hero h1 { font-size: min(6.15vw, 86px); font-weight: 400; line-height: 1.025; letter-spacing: -.065em; }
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
.lp .hero .sub a:hover { text-decoration: underline #94b5ff; text-underline-offset: .2em; }
.lp .hero .actions { gap: 0 20px; margin-top: 28px; }
.lp .hero .actions > * { pointer-events: auto; }
.lp .hero .btn { gap: 10px; height: 40px; padding: 0 15px 0 17px; font-size: 14px; border-radius: 13px; }
.lp .hero .btn:focus-visible, .lp .hero .cmd:has(:focus-visible) { outline: 2px solid #90baff; outline-offset: 3px; }
.lp .hero .cmd {
  width: auto;
  height: 40px;
  padding: 0 23px 0 0;
  font-size: 13px;
  color: #abb1be;
  background: none;
  box-shadow: none;
  transition: color .2s;
}
.lp .hero .cmd.prompt {
  font: 540 14px/20px var(--font-sans);
  letter-spacing: -.022em;
  color: #d6dae2;
}
.lp .hero .cmd:hover, .lp .hero .cmd:hover .cp { color: white; }
.lp .hero .cmd .c { color: inherit; }
.lp .hero .cmd .p { display: none; }
.lp .hero .cmd .cp {
  position: absolute;
  inset: 0;
  justify-items: end;
  width: 100%;
  height: 100%;
  margin: 0;
  color: #989fac;
}
.lp .hero .cmd .cp :is(path, rect) { stroke-width: 1.25; }
.lp .hero .cmd.done .cp { color: #a7d7ff; }
.lp .hero .cmd .cp:hover, .lp .hero .cmd .cp:focus-visible { background: none; box-shadow: none; }
.lp .hero .cmd .tip {
  left: 50%;
  right: auto;
  translate: -50% 0;
  width: max-content;
  justify-content: center;
  bottom: auto;
  top: 100%;
  gap: 5px;
  height: 32px;
  padding: 0 10px;
  color: #e1e5ed;
  letter-spacing: -.01em;
  background: #17191e;
  border-radius: 9px;
  box-shadow: inset 0 0 0 1px #ffffff14, 0 4px 12px #0005;
}
.lp .hero .prompt .tip { min-width: 192px; }
.lp .hero .tip svg { font-size: 14px; }
.lp .hero .tip svg:first-child { color: #f09a74; }
.lp .hero .tip svg:last-child { color: #c0b9fc; margin-right: 5px; }
.lp .hero .cmd:has(:focus-visible) .tip { opacity: 1; transform: none; }
@media (hover: hover) {
  .lp .hero .cmd:hover .tip { opacity: 1; transform: none; transition-delay: .16s; }
}
@media (min-width: 1000px) {
  .lp .hero .cmd + .cmd { margin-left: 20px; }
  .lp .hero .cmd + .cmd::before { content: ""; position: absolute; left: -20px; width: 1px; height: 14px; background: #ffffff2e; }
}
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
  top: calc(50% + clamp(250px, 48svh - 48px, 412px));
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
  .lp .rack .softbox { transition: transform .32s var(--ease), opacity .5s; }
  .lp .hero:hover .softbox { opacity: 1; }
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
.lp .rack .dial button[aria-disabled="true"] { opacity: .2; cursor: default; }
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

@media (min-width: 861px) and (max-width: 999px) {
  .lp .hero .actions { max-width: 40vw; }
}
@media (max-width: 860px) {
  .lp .hero { --rack: clamp(580px, 164vw, 880px); display: block; min-height: 0; }
  .lp .hero .nav { height: 64px; }
  .lp .hero .copy { padding-block: clamp(40px, 7vh, 72px) 0; }
  .lp .hero h1 { font-size: min(12.3vw, 76px); }
  .lp .hero .sub { max-width: 380px; font: var(--t-body); margin-top: var(--sp20); }
  .lp .hero .actions { margin-top: var(--sp24); column-gap: 16px; }
  .lp .hero .btn { padding: 0 14px; gap: var(--sp8); }
  .lp .hero .rack {
    position: relative;
    left: calc(50% - .54 * var(--rack));
    top: auto;
    margin-top: calc(-.07 * var(--rack));
  }
  .lp .rack .scroll-hint { top: 90%; left: 54%; }
  .lp .rack .chassis { mask-image: linear-gradient(transparent 8%, black 24% 78%, transparent 98%); }
}
@media (max-width: 360px) {
  .lp .hero .rack { left: calc(50% - .57 * var(--rack)); }
  .lp .rack .scroll-hint { left: 57%; }
  .lp .hero .actions { column-gap: 10px; }
  .lp .hero .btn { padding: 0 10px; gap: 5px; font-size: 13px; }
  .lp .hero .cmd.prompt { font-size: 13px; }
}
@media (max-width: 999px) {
  .lp .hero .prompt .tip { top: auto; bottom: 100%; height: 26px; }
}
</style>
