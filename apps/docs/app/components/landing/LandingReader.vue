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
  <div class="reader" :class="{ visible, detailed: selected }" data-section="landing-reader">
    <div class="chapter" :title="chapters[current]?.useCase ?? 'Get started'">
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="13.5" />
        <circle
          cx="14"
          cy="14"
          r="13.5"
          pathLength="1"
          stroke-dasharray="1"
          :stroke-dashoffset="1 - (current + 1) / (chapters.length + 1)"
        />
      </svg>
      <span class="count">{{ String(current + 1).padStart(2, '0') }}<span class="sr"> of {{ chapters.length + 1 }}: {{ chapters[current]?.useCase ?? 'Get started' }}</span></span>
    </div>
    <label class="depth">
      <span>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 4Q5 2 1.5 3v10Q5 12 8 14q3-2 6.5-1V3Q11 2 8 4v10" /></svg>
        Guided
      </span>
      <span>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5-3.5 3.5 3.5 3.5m7-7L15 8l-3.5 3.5M9.5 2l-3 12" /></svg>
        Technical
      </span>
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
  </div>
</template>

<style>
.lp .reader {
  position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom)); z-index: 6;
  display: flex; width: max-content; align-items: center; gap: 6px; padding: 4px 4px 4px 6px; border-radius: 99px;
  background: #111318eb; backdrop-filter: blur(16px);
  box-shadow: 0 0 0 1px #ffffff21, 0 6px 24px #0007;
  translate: -50% 18px; opacity: 0; pointer-events: none;
  transition: translate .5s var(--ease), opacity .3s ease;
  &.visible, &:focus-within { translate: -50% 0; opacity: 1; pointer-events: auto; }
  .chapter { display: grid; place-items: center; font: 11px/1 var(--mono); color: var(--fg-2); }
  .chapter > * { grid-area: 1 / 1; }
  .count { text-box: trim-both cap alphabetic; }
  .chapter svg { width: 28px; rotate: -90deg; fill: none; stroke: #393d46; }
  .chapter circle + circle { stroke: var(--ink-blue); stroke-linecap: round; transition: stroke-dashoffset .55s var(--ease); }
  .depth { position: relative; display: grid; grid-template-columns: 1fr 1fr; border-radius: inherit; }
  .depth::before { content: ''; position: absolute; inset: 0 50% 0 0; border-radius: inherit; background: #ffffff12; transition: translate .18s var(--ease); }
  .depth span { position: relative; display: flex; align-items: center; height: 32px; justify-content: center; gap: 6px; padding-inline: 12px; font: 500 13px/20px var(--sans); color: #a2a5b0; transition: color .15s; }
  .depth svg { width: 14px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; transition: color .15s; }
  .depth svg path { stroke-width: 1.2; }
  &.detailed .depth::before { translate: 100% 0; }
  .depth:hover span { color: var(--fg-2); }
  &:not(.detailed) .depth span:first-child, &.detailed .depth span:nth-child(2) {
    color: var(--fg);
    svg { color: var(--ink-blue); }
  }
  .depth:has(:focus-visible)::before { outline: 1px solid var(--ink-blue); }
  .depth input { position: absolute; inset: -6px 0; width: 100%; height: 44px; opacity: 0; cursor: pointer; touch-action: pan-y; }
  @media (max-width: 640px) {
    bottom: calc(12px + env(safe-area-inset-bottom));
    .depth span { padding-inline: 9px; }
  }
}
</style>
