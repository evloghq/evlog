<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'

defineProps<{ compact?: boolean }>()
const { open } = useContentSearch()
const { getKbdKey } = useKbd()
const intent = useSearchIntent()
const { start, stop } = useTimeoutFn(() => {
  intent.value = true
}, 120, { immediate: false })
</script>

<template>
  <button
    type="button"
    class="group/search flex h-9 items-center rounded-(--d-r-md) transition-[color,border-color,background-color,transform] duration-150 motion-safe:active:scale-[0.97]"
    :class="compact
      ? 'w-9 justify-center text-muted hover:bg-(--d-raised-strong) hover:text-highlighted'
      : 'w-full gap-2.5 border border-(--d-line) px-[9px] text-[13.5px] text-dimmed hover:border-(--d-line-strong) hover:text-muted'"
    @pointerenter="start()"
    @pointerleave="stop"
    @focus="intent = true"
    @click="open = true"
  >
    <svg viewBox="0 0 16 16" class="motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-(--d-ease) motion-safe:group-hover/search:-rotate-12 motion-safe:group-hover/search:scale-110" :class="compact ? 'size-[17px]' : 'size-3.5 shrink-0'" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" stroke-width="1.4" />
      <path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
    </svg>
    <span :class="compact ? 'sr-only' : 'flex-1 text-left'">Search</span>
    <kbd v-if="!compact" class="flex gap-0.5 font-sans text-[11px] text-dimmed">
      <span v-for="key in [getKbdKey('meta'), 'K']" :key class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) px-1 ring-1 ring-(--d-line) ring-inset transition-[color,box-shadow,transform] duration-150 group-hover/search:text-muted group-hover/search:ring-(--d-line-strong) motion-safe:group-active/search:translate-y-px">{{ key }}</span>
    </kbd>
  </button>
</template>
