<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'

defineProps<{ compact?: boolean }>()
const { open } = useContentSearch()
const { getKbdKey } = useKbd()
const intent = useSearchIntent()
// Warm the command palette chunks + search worker as soon as the pointer rests on the trigger.
const { start, stop } = useTimeoutFn(() => {
  intent.value = true
}, 40, { immediate: false })

function trigger() {
  intent.value = true
  open.value = true
}
</script>

<template>
  <button
    type="button"
    class="d-search-btn group/search relative flex h-9 items-center rounded-(--d-r-md) transition-[color,border-color,background-color,box-shadow] duration-150"
    :class="compact
      ? 'w-9 justify-center text-muted hover:bg-(--d-raised-strong) hover:text-highlighted'
      : 'w-full gap-2 bg-(--d-raised) px-2.5 text-[13px] text-muted shadow-[inset_0_0_0_1px_var(--d-line)] hover:bg-(--d-raised-strong)/75 hover:text-default hover:shadow-[inset_0_0_0_1px_var(--d-line-strong)]'"
    :aria-label="compact ? 'Search docs' : undefined"
    @pointerenter="start()"
    @pointerleave="stop"
    @pointerdown="intent = true"
    @focus="intent = true"
    @click="trigger"
  >
    <svg
      viewBox="0 0 16 16"
      class="shrink-0 text-dimmed transition-colors duration-150 group-hover/search:text-highlighted"
      :class="compact ? 'size-[17px]' : 'size-3.5'"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.35" />
      <path d="m10.35 10.35 3.15 3.15" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
    </svg>
    <span :class="compact ? 'sr-only' : 'flex-1 text-left'">Search</span>
    <kbd v-if="!compact" class="flex items-center gap-0.5 font-mono text-[10.5px] leading-none text-dimmed">
      <span
        v-for="key in [getKbdKey('meta'), 'K']"
        :key
        class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) bg-(--ui-bg)/70 px-1 shadow-[inset_0_0_0_1px_var(--d-line)] transition-[color,box-shadow] duration-150 group-hover/search:text-muted group-hover/search:shadow-[inset_0_0_0_1px_var(--d-line-strong)]"
      >{{ key }}</span>
    </kbd>
  </button>
</template>

<style scoped>
.d-search-btn:active {
  background-color: var(--d-raised-strong);
}
</style>
