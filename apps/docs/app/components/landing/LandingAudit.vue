<script setup lang="ts">
import { afterFonts, revealInView, wholeWidth } from '~/utils/landing/dom'

const root = useTemplateRef<HTMLElement>('root')
const stops: (() => void)[] = []

onMounted(() => {
  const el = root.value!
  // a bordered chip draws its edges on the device grid only at a whole-pixel width and a whole-pixel offset
  stops.push(afterFonts(() => wholeWidth(el.querySelectorAll<HTMLElement>('.hd .t > h3, .hd .chip'))))
  // the detail is at least tall enough for the card, laid over its right, to start 16 px under the focal row
  const grid = el.querySelector<HTMLElement>('.fig .g12')!, detail = el.querySelector<HTMLElement>('.detail')!, card = el.querySelector<HTMLElement>('.card')!
  const room = () => {
    const hang = parseFloat(getComputedStyle(grid).paddingBottom)
    detail.style.setProperty('--room', innerWidth > 860 ? `${Math.ceil(card.offsetHeight - hang + 16)}px` : '0px')
  }
  room()
  const ro = new ResizeObserver(room)
  ro.observe(card)
  stops.push(() => ro.disconnect())
  stops.push(revealInView(el, el.querySelector('.fig')!, 0.35, false))
})
onBeforeUnmount(() => {
  for (const stop of stops) stop()
})
</script>

<template>
  <section id="audit" ref="root" class="sec wrap" data-section="landing-audit">
    <div class="g12 sh">
      <p class="lbl">
        <NuxtLink to="/use-cases/audit/overview">
          Audit logs
        </NuxtLink>
      </p>
      <h2>Who refunded order ord_8812?</h2>
      <p class="lede">
        Finance found a 129.00 EUR refund and needs to know who issued it and why. <code>log.audit()</code> adds the action, its actor and its target to the request’s own wide event. Wrapped in <code>signed()</code>, the drain hashes each audit event with the hash of the one before it, so a row edited or deleted later breaks the&nbsp;chain.
      </p>
    </div>

    <div class="fig">
      <div class="g12">
        <div class="pane r-panel lifted" role="region" aria-label="Audit trail for order ord_8812">
          <div class="hd">
            <div class="t">
              <h3>Audit trail</h3><span class="chip">ord_8812</span><span class="n">3 events</span>
            </div>
            <span class="src">.audit/ · hash-chain · sha256</span>
          </div>
          <div class="summary" data-focal>
            <p class="result-line">
              <strong>Theo Martin</strong> refunded <strong>€129.00</strong>
            </p>
            <p>Parcel lost in transit</p>
          </div>
          <div class="cols ch">
            <span>UTC</span><span>action</span><span>actor</span><span>outcome</span><span class="chl">prevHash / hash</span>
          </div>

          <div class="cols row gap early" data-fade="t" data-hash="d63f850eff51e59078e6c9380420ccad9ebafae9ad0a324607c115eb2db2ae74">
            <span class="rail" />
            <span class="time" />
            <span class="act"><span>Earlier events</span></span>
            <span class="chain"><span>hash</span><span class="v">d63f850e</span></span>
          </div>

          <div class="cols row" style="--pbp: 12px; --d: 0s" data-prev="d63f850eff51e59078e6c9380420ccad9ebafae9ad0a324607c115eb2db2ae74" data-hash="8e53773c2f4343e6b9c4f6ba75bc3e57c890311ff489308514228e7f8ede0046">
            <span class="rail"><i /></span>
            <span class="time">11:24:06</span>
            <span class="act"><b>order.create</b><span>POST /api/checkout</span></span>
            <span class="who"><b>usr_51d0</b><span>user</span></span>
            <span class="out">success</span>
            <span class="chain"><i class="link" /><span>prevHash</span><span class="v">d63f850e</span><span>hash</span><span class="v">8e53773c</span></span>
          </div>

          <div class="cols row" style="--pbp: 16px; --d: .2s" data-prev="8e53773c2f4343e6b9c4f6ba75bc3e57c890311ff489308514228e7f8ede0046" data-hash="9c7a378895d22b2374becfdfa61cd71cb5068a328603dc46ddb014d7873bc3cf">
            <span class="rail"><i /></span>
            <span class="time">11:24:09</span>
            <span class="act"><b>order.pay</b><span>POST /api/webhooks/payment</span></span>
            <span class="who"><b>payment-webhook</b><span>api</span></span>
            <span class="out">success</span>
            <span class="chain"><i class="link" /><span>prevHash</span><span class="v">8e53773c</span><span>hash</span><span class="v">9c7a3788</span></span>
          </div>

          <div class="cols row gap" style="--pbp: 16px; --d: .5s" data-prev="9c7a378895d22b2374becfdfa61cd71cb5068a328603dc46ddb014d7873bc3cf" data-hash="a350826d11c542a96dfa76c02232ac2a93f849b7e8525b6471ad2fe31237678d">
            <span class="rail" />
            <span class="time" />
            <span class="act"><span>Events on other targets</span></span>
            <span class="chain"><i class="link" /><span>prevHash</span><span class="v">9c7a3788</span><span>hash</span><span class="v">a350826d</span></span>
          </div>

          <div class="cols row focal" data-focal style="--pbp: 12px; --d: .8s" data-prev="a350826d11c542a96dfa76c02232ac2a93f849b7e8525b6471ad2fe31237678d" data-hash="97bf81ce105ce35e5bdc6a2d832322c795fdacd50dfc5c5f85e532da08b2d9aa">
            <span class="rail"><i /></span>
            <span class="time">15:12:43</span>
            <span class="act"><b>order.refund</b><span>POST /api/orders/ord_8812/refund</span></span>
            <span class="who"><b>Theo Martin</b><span>user · support</span></span>
            <span class="out">success</span>
            <span class="chain"><i class="link" /><span>prevHash</span><span class="v">a350826d</span><span>hash</span><span class="v">97bf81ce</span></span>
          </div>
          <div class="detail">
            <div class="fields">
              <div class="f chg"><span>changes</span>
                <p><span class="k">status</span><span class="del">paid</span> <span class="ar">→</span> <span class="add">refunded</span></p>
                <p><span class="k">refunded</span><span class="del">0.00</span> <span class="ar">→</span> <span class="add">129.00</span></p>
              </div>
              <div class="f"><span>response</span>
                <p>200 in 184 ms</p>
              </div>
              <div class="f hash"><span>hash</span>
                <p class="m">
                  <span><b>97bf81ce</b>105ce35e5bdc6a2d832322c7</span><span>95fdacd50dfc5c5f85e532da08b2d9aa</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        <figure class="card pop" aria-label="The handler that recorded the refund">
          <figcaption class="r-cardh">
            <i />server/api/orders/[id]/refund.post.ts
          </figcaption>
          <pre><span class="l">log<span class="pn">.</span><span class="fn">set</span><span class="pn">({</span> <span class="key">user</span><span class="pn">: {</span> <span class="key">role</span><span class="pn">:</span> user<span class="pn">.</span>role <span class="pn">} })</span></span><span class="l" /><span class="l">log<span class="pn">.</span><span class="fn">audit</span><span class="pn">({</span></span><span class="l">  <span class="key">action</span><span class="pn">:</span> <span class="str">'order.refund'</span><span class="pn">,</span></span><span class="l">  <span class="key">actor</span><span class="pn">: {</span> <span class="key">type</span><span class="pn">:</span> <span class="str">'user'</span><span class="pn">,</span> <span class="key">id</span><span class="pn">:</span> user<span class="pn">.</span>id<span class="pn">,</span></span><span class="l">    <span class="key">displayName</span><span class="pn">:</span> user<span class="pn">.</span>name <span class="pn">},</span></span><span class="l">  <span class="key">target</span><span class="pn">: {</span> <span class="key">type</span><span class="pn">:</span> <span class="str">'order'</span><span class="pn">,</span> <span class="key">id</span><span class="pn">:</span> order<span class="pn">.</span>id <span class="pn">},</span></span><span class="l">  <span class="key">reason</span><span class="pn">:</span> body<span class="pn">.</span>reason<span class="pn">,</span></span><span class="l">  <span class="key">changes</span><span class="pn">:</span> <span class="fn">auditDiff</span><span class="pn">(</span>order<span class="pn">,</span> refunded<span class="pn">,</span></span><span class="l">    <span class="pn">{</span> <span class="key">includeBefore</span><span class="pn">:</span> <span class="kw">true</span> <span class="pn">}),</span></span><span class="l"><span class="pn">})</span></span></pre>
        </figure>
      </div>
    </div>
  </section>
</template>

<style>
/* One panel from an admin view a team builds on evlog audit events, and the handler that wrote the focal entry.
   The panel runs the full grid. The handler lies on columns 9 to 12 over the right of the refund's detail, which the
   detail's fields leave empty, at least 16 px under the focal row, and hangs --hang under the panel. */
.lp #audit {
  .fig .g12 { --hang: var(--sp48); align-items: end; padding-bottom: var(--hang); }

  .pane { grid-area: 1 / 1 / 2 / -1; align-self: stretch; position: relative; border: 0; border-radius: var(--r-lg); box-shadow: var(--shadow-panel); }
  .hd { display: flex; align-items: center; justify-content: space-between; gap: var(--sp24); height: 56px; padding: 0 var(--sp24); box-shadow: inset 0 -1px 0 var(--rule-2); }
  /* the rule is drawn inside the 56 px, so the 24 px chip centres on a whole pixel */
  .hd .t { display: flex; align-items: center; gap: var(--sp12); }
  .hd h3 { font: 500 14px/20px var(--sans); letter-spacing: 0; color: var(--fg); }
  .chip { display: inline-flex; align-items: center; height: 24px; padding: 0 var(--sp8); background: var(--band); border-radius: var(--r-sm); font: var(--t-code); color: var(--fg); }
  .hd .n { font: var(--t-ui); color: var(--fg-3); }
  .hd .src { font: var(--t-code); color: var(--fg-3); }

  /* columns: rail · time · action + route · actor + type · outcome · · prevHash / hash */
  .cols { display: grid; grid-template-columns: 16px 72px 240px 176px 80px minmax(0, 1fr) 136px; column-gap: var(--sp24); padding-inline: var(--sp24); }
  .ch { padding-block: var(--sp12); border-bottom: 1px solid var(--rule); font: var(--t-code); color: var(--fg-3); }
  .ch span:first-child { grid-column: 2; }
  .ch .chl { display: none; }

  /* first baselines line up across the 12 px mono, 14 px mono and 14 px sans cells */
  .row { --pt: 16px; --pb: 16px; position: relative; padding-block: var(--pt) var(--pb); align-items: baseline; }
  .row + .row { border-top: 1px solid var(--rule); }
  /* context rows sit one step back; the focal row takes the full foreground */
  .row .time { grid-column: 2; font: var(--t-code); color: var(--fg-3); }
  .row .act { grid-column: 3; display: flex; flex-direction: column; }
  .row .act b { font: 400 14px/20px var(--mono); color: var(--fg-2); }
  .row .act span { font: var(--t-code); color: var(--fg-3); white-space: nowrap; }
  .row .who { grid-column: 4; display: flex; flex-direction: column; }
  .row .who b { font: var(--t-ui); color: var(--fg-2); font-weight: 400; }
  .row .who span { font: var(--t-ui); color: var(--fg-3); }
  .row .out { grid-column: 5; font: var(--t-ui); color: var(--fg-2); }
  .chain { grid-column: 7; display: grid; grid-template-columns: max-content max-content; justify-content: end; column-gap: var(--sp8); font: var(--t-code); color: var(--fg-3); position: relative; }
  .chain .v { color: var(--fg-2); }

  /* the rail: one hairline through the order's history, a hollow dot per event, the focal event in the accent */
  .rail { grid-column: 1; grid-row: 1; position: relative; align-self: stretch; margin-block: calc(-1 * var(--pt)) calc(-1 * var(--pb)); }
  .rail::before { content: ""; position: absolute; left: 7px; width: 1px; top: 0; bottom: 0; background: var(--line); }
  .row + .row .rail::before { top: -1px; }
  /* the trail runs on above its first row: the chain's earlier events trail off under a top fade */
  .row.early { --pt: 20px; --fade: 40px; -webkit-mask-image: linear-gradient(to bottom, transparent, #000 var(--fade)); mask-image: linear-gradient(to bottom, transparent, #000 var(--fade)); }
  .row.focal .rail::before { bottom: auto; height: calc(var(--pt) + 10px); }
  .rail i { position: absolute; left: 4.5px; top: calc(var(--pt) + 7px); width: 6px; height: 6px; border-radius: 50%; background: var(--lift-1); box-shadow: inset 0 0 0 1px var(--fg-3); }
  .row.focal .rail i { background: var(--accent); box-shadow: none; }
  .row.focal .rail i::after { content: ""; position: absolute; left: -4.5px; top: -4.5px; width: 15px; height: 15px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--accent-ring); }

  /* events on other targets sit between the order's own: the rail goes dotted, the chain keeps running */
  .row.gap { --pt: 12px; --pb: 12px; }
  .row.gap .rail::before { background: repeating-linear-gradient(to bottom, var(--line) 0 2px, transparent 2px 6px); }
  .row.gap .act span { font: var(--t-ui); color: var(--fg-3); white-space: normal; }
  .row.gap .chain .v { color: var(--fg-3); }

  /* each prevHash is the hash right above it: a bracket ties the pair across the row boundary */
  .link { position: absolute; right: -14px; width: 6px; top: calc(-1 * (var(--pt) + 1px + var(--pbp) + 11px)); height: calc(var(--pt) + var(--pbp) + 22px); border: 1px solid var(--line); border-left: 0; transform-origin: top; }
  .row.focal .link { border-color: var(--fg-3); }

  .row.focal, .summary { background: var(--wash); }
  .summary { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: var(--sp4) var(--sp16); padding: var(--sp20) var(--sp24); color: var(--fg-2); }
  .row.focal .time, .row.focal .out, .row.focal .act b { color: var(--fg); }
  .row.focal .who b { color: var(--ink-blue); }
  .row.focal .chain .v { color: var(--fg); }
  /* the script sets --room: the card's height, less its hang, plus 16 px, so the card never reaches the focal row */
  .detail { min-height: var(--room, 0px); padding: var(--sp32) var(--sp24) var(--sp48) var(--sp64); border-radius: 0 0 var(--r-lg) var(--r-lg); background: var(--lift-2); }
  .fields { display: grid; grid-template-columns: 224px 192px; gap: var(--sp24) var(--sp32); }
  .f { display: flex; flex-direction: column; }
  .f > span { font: var(--t-code); color: var(--fg-3); margin-bottom: var(--sp4); }
  .f p { font: var(--t-ui); color: var(--fg-2); }
  .f .m { font: var(--t-code); color: var(--fg-2); }
  .f .k { display: inline-block; width: 72px; font: var(--t-code); color: var(--fg-3); }
  /* changes is auditDiff's patch: the value it replaced, then the value it wrote */
  .f .del, .f .add { padding: 0 var(--sp4); border-radius: var(--r-sm); }
  .f .del { color: var(--diff-del-fg); background: var(--diff-del-bg); }
  .f .add { color: var(--diff-add-fg); background: var(--diff-add-bg); }
  .f .ar { color: var(--fg-3); }
  .f.chg p + p { margin-top: var(--sp4); }
  .f.hash { grid-column: 1 / span 2; }
  .f.hash .m span { display: block; }
  .f.hash .m b { font-weight: 400; color: var(--fg); }

  /* the handler behind the focal entry: over the detail's empty right, hanging --hang under the panel */
  .card { grid-area: 1 / 9 / 2 / -1; margin: 0 var(--sp24) calc(-1 * var(--hang)) 0; z-index: 1; --fg-3: var(--fg-3-lift); }
  .card .r-cardh i { width: 20px; height: 13px; flex: none; background: var(--fg-3); -webkit-mask: url(/landing/frameworks/nuxt-mark.svg) center / contain no-repeat; mask: url(/landing/frameworks/nuxt-mark.svg) center / contain no-repeat; }
  .card pre { padding: var(--sp16) var(--sp16) var(--sp20); font: var(--t-code); color: var(--fg-2); white-space: pre-wrap; }
  .card .r-cardh { height: auto; min-height: 40px; padding-block: var(--sp8); white-space: normal; overflow-wrap: anywhere; }
  .card pre .l { display: block; min-height: 20px; }
  /* syntax: keywords and strings carry the colour; punctuation is fg-3, since --syn-punc measures under 6:1 on the card */
  .card .kw { color: var(--syn-kw); }
  .card .str { color: var(--syn-str); }
  .card .fn { color: var(--syn-fn); }
  .card .key { color: var(--syn-key); }
  .card .pn { color: var(--fg-3); }

  /* once on enter: the chain brackets draw top to bottom, then the focal ring settles */
  .mo &:not(.in) .link { transform: scaleY(0); }
  .mo &:not(.in) .row.focal .rail i::after { opacity: 0; transform: scale(.4); }
  .mo &.in .link { transition: transform .5s var(--ease) var(--d, 0s); }
  .mo &.in .row.focal .rail i::after { transition: opacity .5s var(--ease) 1.2s, transform .5s var(--ease) 1.2s; }

  @media (max-width: 1263px) {
    .card { grid-area: 1 / 8 / 2 / -1; }
    .fields { grid-template-columns: 224px 120px; }
  }
  @media (max-width: 1000px) {
    .cols { column-gap: var(--sp12); grid-template-columns: 16px 72px 240px 144px 64px minmax(0, 1fr) 136px; }
  }
  @media (max-width: 860px) {
    .sh h2, .sh .lede { grid-column: 1 / -1; }
    .sh h2 { padding-right: 0; }
    .hd { height: auto; flex-direction: column; align-items: flex-start; gap: var(--sp4); padding: var(--sp16); }
    .cols { grid-template-columns: 20px max-content minmax(0, 1fr) max-content; column-gap: var(--sp12); padding-inline: var(--sp16); }
    .ch span { display: none; }
    .ch .chl { display: block; grid-column: 4; }
    .row .time { grid-column: 2; grid-row: 1; }
    .row .act { grid-column: 3; grid-row: 1; }
    .row .act span { display: none; }
    .row .who { grid-column: 2 / span 2; grid-row: 2; flex-direction: row; gap: var(--sp8); }
    .row .out { display: none; }
    .chain { grid-column: 4; grid-row: 1 / span 2; }
    .chain > span:not(.v) { display: none; }
    .chain { grid-template-columns: max-content; }
    .rail { grid-row: 1 / span 2; }
    .link { right: -8px; width: 4px; }
    .row.gap .time { display: none; }
    .row.gap .act { grid-column: 2 / span 2; }
    .row.gap .act span { display: block; }

    .summary { padding: var(--sp16); }
    .detail { padding: var(--sp20) var(--sp16) var(--sp24) var(--sp48); }
    .fields { grid-template-columns: minmax(0, 1fr); }
    .f.hash { grid-column: 1; }
    .fig .g12 { padding-bottom: 0; }
    .detail { min-height: 0; }
    .card { grid-area: 2 / 1 / 3 / -1; margin: var(--sp16) 0 0; }
  }
  @media (max-width: 370px) {
    .cols { column-gap: var(--sp8); padding-inline: var(--sp8) var(--sp12); }
    .row .act b { font: var(--t-code); }
    .detail { padding-left: var(--sp16); }
    .f .m { overflow-wrap: anywhere; }
  }
}
</style>
