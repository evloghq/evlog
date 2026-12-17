<script setup lang="ts">
import { revealInView } from '~/utils/landing/dom'

const denied = [
  { time: '14:01:02', id: 'ord_8672', duration: '38ms' },
  { time: '14:01:17', id: 'ord_8693', duration: '45ms' },
  { time: '14:01:55', id: 'ord_8701', duration: '32ms' },
  { time: '14:02:12', id: 'ord_8812', duration: '47ms' },
]
const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}
onMounted(() => {
  stop = revealInView(root.value!, root.value!.querySelector('.scope')!, 0.5)
})
onBeforeUnmount(() => stop())
</script>

<template>
  <section id="agent" ref="root" class="sec wrap" data-section="landing-agent">
    <header class="sh g12">
      <LandingTopic topic="agent" />
      <h2>Ask your agent how often this happened</h2>
      <p class="lede story">
        Give your coding agent access to the local logs. With <code>evlog logs</code>, it can count failures for this assistant and check the code that sent the reply. You don’t have to paste a stack trace into chat.
      </p>
      <p class="lede technical">
        The evlog CLI filters local events by route, status and time. Add <code>--where actor.id=bot_7</code> to the workspace query and read <code>matched</code> from the JSON result.
      </p>
    </header>

    <div class="fig r-panel lifted">
      <figure class="session">
        <figcaption class="r-cardh">
          <i aria-hidden="true" /> ~/shop <span class="m">acme · 14:03 UTC</span>
        </figcaption>
        <div class="body">
          <p class="prompt">
            how many ticket requests failed for bot_7 in Acme in the last 10 minutes?
          </p>
          <code class="technical">pnpm <em>evlog logs</em> --path <span>/api/tickets</span> --where <span>team.id=acme</span> --status <span>403</span> --since <span>10m</span> --limit <span>4</span></code>
          <div class="sample">
            <p>4 of 19 events · access denied</p>
            <div v-for="event in denied" :key="event.id" class="row">
              <span>{{ event.time }}</span><span class="err">403</span><span class="duration">{{ event.duration }}</span><span class="order">{{ event.id }}</span><span>actor.id=<b>bot_7</b></span>
            </div>
          </div>
          <code>pnpm <em>evlog logs</em> --path <span>/api/tickets</span> --where <span>team.id=acme</span> --status <span>403</span> --where <b>actor.id=bot_7</b> --since <span>10m</span> --json | jq .matched</code>
        </div>
        <p class="result-line" data-focal>
          <strong>17 of 19</strong> logged denials came from bot_7
        </p>
      </figure>

      <aside class="ev" aria-label="The denied request for order ord_8812">
        <header class="r-cardh">
          POST /api/tickets <span class="m"><span class="err">403</span> · 47ms</span>
        </header>
        <div class="body">
          <div class="scope">
            <p class="result-line story">
              From the assistant <strong>17 of 19</strong>
            </p>
            <p class="result-line technical">
              Denied requests from bot_7 <strong>17</strong>
            </p>
            <div class="track" aria-hidden="true">
              <i />
            </div>
            <p>0 <span>19 denials</span></p>
          </div>
          <dl>
            <dt>actor.id</dt><dd>bot_7</dd>
            <dt>actor.role</dt><dd>viewer</dd>
            <dt>order.id</dt><dd>ord_8812</dd>
            <dt>team.id</dt><dd>acme</dd>
            <dt>error.code</dt><dd>TICKET_DENIED</dd>
            <dt>requestId</dt><dd>3e414dd1-2445-4b97-96c0-626fcb24bc25</dd>
          </dl>
        </div>
      </aside>

      <figure class="fix">
        <figcaption>
          <code>server/api/assistant.post.ts</code>
          <p>Only promise a ticket once it exists. If the request fails, give the customer a way to reach support.</p>
        </figcaption>
        <div class="diff">
          <code>- return reply.text</code>
          <code>+ if (ticketDenied) return supportLink</code>
          <code>+ return reply.text</code>
        </div>
      </figure>
    </div>
  </section>
</template>

<style>
.lp #agent {
  .fig { --pi: var(--sp24); --actor: #ffbf79; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); font: var(--t-code); color: var(--fg-2); overflow: hidden; }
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
  .sample p, .row span:first-child, .scope p:last-child, dt { color: var(--fg-3-lift); }
  .sample p { margin-bottom: var(--sp8); }
  .row { display: flex; justify-content: space-between; line-height: 24px; }
  .err { color: var(--diff-del-fg); }
  .duration { color: var(--fg); }
  .session b, dd:first-of-type { color: var(--actor); font-weight: 400; }
  .session .result-line { margin-top: auto; padding: var(--sp20) var(--pi); border-top: 1px solid var(--edge); background: linear-gradient(105deg, var(--wash), var(--surface)); }
  .session strong { margin-right: var(--sp4); }
  .scope p { display: flex; justify-content: space-between; flex-wrap: wrap; gap: var(--sp4); }
  .track { height: 16px; margin: var(--sp16) 0 var(--sp8); background: var(--lead); border-radius: 2px; }
  .track i { display: block; width: calc(17 / 19 * 100%); height: 100%; background: repeating-linear-gradient(-55deg, transparent 0 4px, #fff3 4px 6px), var(--bar-blue); border-radius: inherit; transform-origin: left; }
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
  .diff code + code { background: var(--diff-add-bg); color: var(--diff-add-fg); }
  @media (max-width: 1000px) {
    .fig { --pi: var(--sp16); }
    .row .order { display: none; }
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
.lp [data-view=story] #agent {
  .session .sample, .session .result-line, .ev .r-cardh, dl, .fix code, .diff { display: none; }
  .ev { display: grid; align-content: center; }
  .fix { display: block; }
}
</style>
