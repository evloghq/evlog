<script setup lang="ts">
import { revealInView } from '~/utils/landing/dom'

const slow = [
  { time: '14:10:42', id: 'usr_7016', items: 5, duration: '2.14s' },
  { time: '14:35:23', id: 'usr_58ec', items: 5, duration: '2.11s' },
  { time: '14:27:07', id: 'usr_e30b', items: 3, duration: '2.08s' },
  { time: '14:35:42', id: 'usr_e927', items: 2, duration: '2.04s' },
]
const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}
onMounted(() => {
  stop = revealInView(root.value!, root.value!.querySelector('.timing')!, 0.5)
})
onBeforeUnmount(() => stop())
</script>

<template>
  <section id="agent" ref="root" class="sec wrap" data-section="landing-agent">
    <header class="sh g12">
      <p class="lbl">
        <NuxtLink to="/cli/logs">
          Coding agents
        </NuxtLink>
      </p>
      <h2>Why did checkout slow down?</h2>
      <p class="lede">
        Your agent runs <code>evlog logs slow</code> and finds that all 2,914 slow checkouts missed the tax cache. The fix is one line in the cache key.
      </p>
    </header>

    <div class="fig r-panel lifted">
      <figure class="session">
        <figcaption class="r-cardh">
          <i aria-hidden="true" /> ~/shop <span class="m">eu-west-1 · a41f9c2</span>
        </figcaption>
        <div class="body">
          <p class="prompt">
            checkout got slow in eu-west-1 after a41f9c2, fix it
          </p>
          <code>pnpm <em>evlog logs slow</em> --path <span>/api/checkout</span> --where <span>region=eu-west-1</span> --since <span>50m</span> --limit <span>4</span></code>
          <div class="sample">
            <p>4 of 2,914 events · slower than 500ms</p>
            <div v-for="event in slow" :key="event.id" class="row">
              <span>{{ event.time }}</span><span class="ok">200</span><span class="duration">{{ event.duration }}</span><span class="user">{{ event.id }} · {{ event.items }} items</span><span>tax.cache=<b>miss</b></span>
            </div>
          </div>
          <code>pnpm <em>evlog logs slow</em> --path <span>/api/checkout</span> --where <span>region=eu-west-1</span> --where <b>tax.cache=miss</b> --since <span>50m</span> --json | jq .matched</code>
        </div>
        <p class="result-line" data-focal>
          <strong>2,914 of 2,914</strong> missed the tax cache
        </p>
      </figure>

      <aside class="ev" aria-label="One slow checkout in eu-west-1 as a production wide event, the kind the agent reads">
        <header class="r-cardh">
          POST /api/checkout <span class="m"><span class="ok">200</span> · 1.90s</span>
        </header>
        <div class="body">
          <div class="timing">
            <p class="result-line">
              Tax lookup <strong>1,525 ms</strong>
            </p>
            <div class="track" aria-hidden="true">
              <i />
            </div>
            <p>0 ms <span>1,900 ms</span></p>
          </div>
          <dl>
            <dt>tax.cache</dt><dd>miss</dd>
            <dt>tax.country</dt><dd>DE</dd>
            <dt>user</dt><dd>usr_c7ee · free</dd>
            <dt>cart</dt><dd>3 items · 95 EUR</dd>
            <dt>region</dt><dd>eu-west-1</dd>
            <dt>requestId</dt><dd>d2836575-3cb1-4280-9b06-758295899694</dd>
            <dt>commitHash</dt><dd>a41f9c2e7d0b5c93f1a6e8b24d07c5a9e3f1b6d2</dd>
          </dl>
        </div>
      </aside>

      <figure class="fix">
        <figcaption>
          <code>server/utils/tax.ts</code>
          <p>The cache key holds the cart id, so no two checkouts share an entry. Keying it by country.</p>
        </figcaption>
        <div class="diff">
          <code>- const key = `${cart.country}:${cart.id}`</code>
          <code>+ const key = cart.country</code>
        </div>
      </figure>
    </div>
  </section>
</template>

<style>
.lp #agent {
  .fig { --pi: var(--sp24); --miss: #ffbf79; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); font: var(--t-code); color: var(--fg-2); overflow: hidden; }
  .fig code { display: block; font: var(--t-code); overflow-wrap: anywhere; }
  .session { display: flex; flex-direction: column; background: var(--ground); }
  .r-cardh { height: 44px; padding: 0 var(--pi); background: var(--surface); }
  .r-cardh i { width: 9px; height: 9px; margin-right: 36px; border-radius: 50%; background: #f87b74; box-shadow: 15px 0 #f4c065, 30px 0 #72ca8e; }
  .ev { border-left: 1px solid var(--edge); background: var(--surface-2); }
  .body { display: grid; gap: var(--sp20); padding: var(--pi); }
  .prompt { display: flex; gap: var(--sp12); background: var(--wash); border-left: 2px solid var(--bar-blue); padding: var(--sp12); font: var(--t-cmd); color: var(--fg); }
  .prompt::before { content: '❯'; color: var(--ink-blue); }
  .session code { position: relative; padding-left: var(--sp20); }
  .session code::before { content: '$'; position: absolute; left: 0; color: var(--syn-kw); user-select: none; }
  .session em { color: var(--syn-str); font-style: normal; }
  .session code span { color: var(--fg); }
  .sample { border-left: 1px solid var(--lead); margin-left: 3px; padding-left: var(--sp16); }
  .sample p, .row span:first-child, .timing p:last-child, dt { color: var(--fg-3-lift); }
  .sample p { margin-bottom: var(--sp8); }
  .row { display: flex; justify-content: space-between; line-height: 24px; }
  .ok { color: var(--diff-add-fg); }
  .duration { color: var(--fg); }
  .session b, dd:first-of-type { color: var(--miss); font-weight: 400; }
  .session .result-line { margin-top: auto; padding: var(--sp20) var(--pi); border-top: 1px solid var(--edge); background: linear-gradient(105deg, var(--wash), var(--surface)); }
  .session strong { margin-right: var(--sp4); }
  .timing p { display: flex; justify-content: space-between; flex-wrap: wrap; gap: var(--sp4); }
  .track { height: 16px; margin: var(--sp16) 0 var(--sp8); background: var(--lead); border-radius: 2px; }
  .track i { display: block; width: calc(1525 / 1900 * 100%); height: 100%; background: repeating-linear-gradient(-55deg, transparent 0 4px, #fff3 4px 6px), var(--bar-blue); border-radius: inherit; transform-origin: left; }
  .mo &:not(.in) .track i { transform: scaleX(0); }
  .mo &.in .track i { transition: transform .8s var(--ease); }
  dl { display: grid; grid-template-columns: 12ch minmax(0, 1fr); gap: var(--sp16); border-top: 1px solid var(--edge); padding-top: var(--sp20); }
  dd { color: var(--fg); overflow-wrap: anywhere; }
  .fix { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: var(--pi); align-items: center; padding: var(--pi); border-top: 1px solid var(--edge); }
  .fix figcaption code { color: var(--fg-3); margin-bottom: var(--sp8); }
  .fix p { font: var(--t-body); color: var(--fg); text-wrap: pretty; }
  .diff { border-radius: var(--r-sm); overflow: hidden; }
  .diff code { padding: var(--sp8) var(--sp12); }
  .diff code:first-child { background: var(--diff-del-bg); color: var(--diff-del-fg); }
  .diff code:last-child { background: var(--diff-add-bg); color: var(--diff-add-fg); }
  @media (max-width: 1000px) {
    .fig { --pi: var(--sp16); }
    .row .user { display: none; }
  }
  @media (max-width: 860px) {
    .fig { grid-template-columns: minmax(0, 1fr); }
    .ev { border-left: none; border-top: 1px solid var(--edge); }
    .session strong { display: block; }
    .fix { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 340px) {
    .sample { padding-left: 0; margin-left: 0; border: none; }
  }
}
</style>
