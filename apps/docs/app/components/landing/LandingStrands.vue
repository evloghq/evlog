<script setup lang="ts">
import { useElementVisibility, useEventListener, usePreferredReducedMotion } from '@vueuse/core'

const canvas = useTemplateRef('canvas')
const fallback = useTemplateRef('fallback')
const visible = useElementVisibility(canvas)
const motion = usePreferredReducedMotion()
const animate = computed(() => visible.value && motion.value !== 'reduce')
const renderer = shallowRef<Awaited<ReturnType<typeof import('~/utils/landing/gpu').createStrands>>>()

function dispose() {
  renderer.value?.dispose()
  renderer.value = undefined
}

const firstShow = watch(animate, async (shown) => {
  if (!shown || !navigator.gpu) return
  firstShow()
  const target = canvas.value!
  const { createStrands } = await import('~/utils/landing/gpu')
  const effect = await createStrands(target, dispose)
  if (canvas.value === target) renderer.value = effect
  else effect?.dispose()
})

let u = 0.45
let v = 0.5
let request = 0
let bounds: DOMRect | undefined
useEventListener('resize', () => {
  bounds = undefined
})

watch([animate, renderer], ([shown, effect]) => {
  if (shown) effect?.render(u, v)
  else {
    bounds = undefined
    cancelAnimationFrame(request)
    request = 0
  }
})
onBeforeUnmount(() => {
  cancelAnimationFrame(request)
  dispose()
})

function follow(event: PointerEvent) {
  if (!animate.value || event.pointerType === 'touch') return
  bounds ??= (event.currentTarget as HTMLElement).getBoundingClientRect()
  u = (event.clientX - bounds.left) / bounds.width
  v = (event.clientY - bounds.top) / bounds.height
  if (request) return
  request = requestAnimationFrame(() => {
    request = 0
    if (renderer.value) renderer.value.render(u, v)
    else fallback.value!.style.transform = `translate(${(u - .5) * 48}px, ${(v - .5) * 20}px)`
  })
}

defineExpose({ follow })
</script>

<template>
  <span class="strands" :class="{ live: animate && renderer }">
    <svg ref="fallback" viewBox="0 0 264 96" fill="none" preserveAspectRatio="none">
      <g stroke="#84B2FE" stroke-linecap="round">
        <path
          v-for="n in 17"
          :key="n"
          :d="`M0 ${n * 5 + 3} C74 ${n * 5 + 3} 92 ${48 + (9 - n) * 1.3} 154 48`"
          :stroke-dasharray="n % 3 ? '0.5 4' : undefined"
          :opacity="n % 3 ? .65 : .32"
        />
      </g>
      <path d="M154 48H264" stroke="#A0C4FF" />
      <circle cx="154" cy="48" r="2.5" fill="#F4F8FE" />
    </svg>
    <canvas ref="canvas" />
  </span>
</template>

<style>
.lp .mast .strands {
  position: relative;
  margin-inline: -18px;
  svg, canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  svg {
    background: radial-gradient(circle at 58.33% 50%, #619CFE, #1672FE66 6px, transparent 30px);
    mask-image: linear-gradient(90deg, transparent, black 25% 74%, transparent);
  }
  svg path { stroke-width: 1; }
  canvas, &.live svg { opacity: 0; }
  &.live canvas { opacity: 1; }
}
</style>
