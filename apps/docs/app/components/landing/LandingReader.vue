<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { readingAnchorIndex } from '~/utils/landing/dom'
import { examples } from '~/utils/landing/examples'

const technical = defineModel<boolean>({ required: true })
const selected = ref(technical.value)
const chapters = Object.values(examples)
const current = ref(0)
const visible = ref(false)
let sections: HTMLElement[] = []
let fade: Animation[] = []
let pin: { index: number, scroll: number, top: number } | undefined

function atEnd() {
  return scrollY + innerHeight >= document.documentElement.scrollHeight - 1
}

function locate() {
  const edge = parseFloat(getComputedStyle(sections[0]!).scrollMarginTop) + 64
  visible.value = sections[0]!.getBoundingClientRect().top < innerHeight * 0.65
  current.value = atEnd()
    ? sections.length - 1
    : Math.max(0, sections.findLastIndex(section => section.getBoundingClientRect().top <= edge))
}

onMounted(() => {
  sections = [...document.querySelectorAll<HTMLElement>('.lp main > .sec')]
  locate()
  useEventListener('scroll', locate, { passive: true })
  useEventListener('resize', () => {
    pin = undefined
    locate()
  })
})
onBeforeUnmount(() => fade.forEach(animation => animation.cancel()))

function panels(section: Element) {
  const blocks = sections.flatMap(el => el === section
    ? [...el.querySelectorAll('.fig, .cf, .explain, .fw, .reply')]
    : [el])
  return blocks.filter(el => {
    const { top, bottom } = el.getBoundingClientRect()
    return bottom > 0 && top < innerHeight
  })
}

async function changeView(event: Event) {
  selected.value = (event.target as HTMLInputElement).valueAsNumber === 1
  fade.forEach(animation => animation.cancel())
  if (selected.value === technical.value) return

  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
  const mast = parseFloat(getComputedStyle(sections[0]!).scrollMarginTop)
  const landmarks = document.querySelectorAll('.lp main > .sec, .lp main .fig, #errors, #resolution')
  // Collapsing a demo can bring another heading into view. A reversal must use the original landmark.
  const previous = pin?.scroll === scrollY ? pin : undefined
  const index = previous?.index ?? readingAnchorIndex(Array.from(landmarks, el => el.getBoundingClientRect().top), mast, innerHeight)
  const anchor = landmarks[index]!
  const section = anchor.closest('.sec')!
  if (motion) {
    const outgoing = panels(section).map(el => el.animate({ opacity: [1, 0.18] }, { duration: 60, fill: 'forwards' }))
    fade = outgoing
    await Promise.allSettled(outgoing.map(animation => animation.finished))
    if (fade !== outgoing || selected.value === technical.value || !anchor.isConnected) return
    outgoing.forEach(animation => animation.cancel())
  }

  const bottom = atEnd()
  const y = previous?.top ?? anchor.getBoundingClientRect().top
  technical.value = selected.value
  trackEvent('landing_mode_changed', { mode: selected.value ? 'technical' : 'guided', section: section.getAttribute('data-section') })
  await nextTick()
  const bounds = anchor.getBoundingClientRect()
  // Keep the last 80px in view if collapsing a long code sample would hide it entirely.
  const target = Math.max(y, mast - Math.max(0, bounds.height - 80))
  window.scrollTo({ top: bottom ? document.documentElement.scrollHeight : scrollY + bounds.top - target, behavior: 'instant' })
  pin = { index, scroll: scrollY, top: y }
  locate()
  if (motion) {
    fade = panels(section).map(el => el.animate({ opacity: [0.18, 1] }, { duration: 155, easing: 'ease-out' }))
  }
}
</script>

<template>
  <div class="reader plate" :class="{ visible, detailed: selected }" data-section="landing-reader">
    <label class="depth">
      <span class="chosen d-pill" />
      <span class="mode">Guided</span>
      <span class="mode">Technical</span>
      <input
        type="range"
        min="0"
        max="1"
        step="1"
        aria-label="Reading mode for the whole story"
        :aria-valuetext="selected ? 'Technical' : 'Guided'"
        :value="selected ? 1 : 0"
        @input="changeView"
      >
    </label>
    <div class="chapter" :title="chapters[current]?.useCase ?? 'Get started'">
      <i v-for="(_, i) in chapters.length + 1" :key="i" :class="{ read: i < current, now: i === current }" />
      <span class="sr">{{ current + 1 }} of {{ chapters.length + 1 }}: {{ chapters[current]?.useCase ?? 'Get started' }}</span>
    </div>
  </div>
</template>

<style>
.lp .reader.plate {
  position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom)); z-index: 6;
  display: flex; width: max-content; height: 40px; padding: 4px; color: var(--fg);
  filter: drop-shadow(0 8px 16px #000A);
  translate: -50% 18px; opacity: 0; pointer-events: none;
  transition: translate .5s var(--ease), opacity .3s ease;
  &.visible, &:focus-within { translate: -50% 0; opacity: 1; pointer-events: auto; }
  .depth { position: relative; display: grid; grid-template-columns: 1fr 1fr; }
  /* Inset by 4px, a 6px cut runs parallel to the 8px cut of the frame. */
  .chosen { --cut: calc(6px * .7071); --face: #24262B; position: absolute; inset: 0 50% 0 0; transition: translate .22s var(--ease); }
  &.detailed .chosen { translate: 100% 0; }
  .mode { position: relative; display: grid; place-items: center; padding-inline: 16px; font: 500 13px/20px var(--sans); letter-spacing: -.01em; color: var(--fg-3-lift); transition: color .15s; }
  .depth:hover .mode { color: var(--fg-2); }
  &:not(.detailed) .chosen + .mode, &.detailed .chosen + .mode + .mode { color: var(--fg); }
  .depth:has(:focus-visible) .chosen { --d-edge: var(--ink-blue); }
  .depth input { position: absolute; inset: -6px 0; width: 100%; height: 44px; opacity: 0; cursor: pointer; touch-action: pan-y; }
  .chapter { display: flex; align-items: center; gap: 3px; padding-inline: 14px 12px; }
  .chapter i { width: 2px; height: 10px; background: var(--rim); transition: background-color .3s, scale .3s var(--ease); }
  .chapter .read { background: var(--fg-3-lift); }
  .chapter .now { background: var(--ink-blue); scale: 1 1.6; }
  @media (max-width: 640px) {
    bottom: calc(12px + env(safe-area-inset-bottom));
  }
}
</style>
