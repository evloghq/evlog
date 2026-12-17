<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'

const props = defineProps<{
  target: HTMLElement | null
  source:() => string
  language?: string
  framework?: string
}>()

const long = ref(false)
const wrap = ref(false)

// Framework groups render every example. Only the visible one has a width.
function measure() {
  const { target } = props
  if (!target || wrap.value) return
  const pre = target.matches('pre') ? target : [...target.querySelectorAll('pre')].find(el => el.clientWidth)
  long.value = Boolean(pre && pre.scrollWidth > pre.clientWidth)
}

useResizeObserver(() => props.target, measure)
watch(wrap, measure, { flush: 'post' })
</script>

<template>
  <div class="flex shrink-0 items-center gap-0.5">
    <button
      v-if="long"
      type="button"
      aria-label="Wrap lines"
      :aria-pressed="wrap"
      :title="wrap ? 'Unwrap lines' : 'Wrap lines'"
      class="d-wrap group/wrap grid size-7 place-items-center rounded-(--d-r-md) text-dimmed transition-colors duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-(--d-signal-text)"
      @click="wrap = !wrap"
    >
      <svg
        viewBox="0 0 16 16"
        class="size-4"
        fill="none"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M2 3.5h10M2 12.5h3" />
        <path d="M2 8h9.75a2.25 2.25 0 0 1 0 4.5H8.5" />
        <path d="m10 10.5-2 2 2 2" class="transition-transform duration-200 ease-(--d-ease) motion-safe:group-hover/wrap:-translate-x-px" />
      </svg>
    </button>
    <DocsCopyButton :source compact @copied="trackEvent('code_copied', { language, framework, section: articleSection(target) })" />
  </div>
</template>
