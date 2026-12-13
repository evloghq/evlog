<script setup lang="ts">
import type { EventSpan } from '~/utils/events'

defineProps<{ spans: EventSpan[] }>()
</script>

<template>
  <span class="event-text"><span
    v-for="(span, i) in spans"
    :key="i"
    :class="[eventToneClass[span.tone], span.bold ? 'font-medium' : '']"
    :data-branch="span.branch"
  >{{ span.text }}</span>{{ spans.length ? '' : ' ' }}</span>
</template>

<style scoped>
.event-text {
  position: relative;
  display: block;
  min-width: 0;
  padding-left: 5ch;
  text-indent: -5ch;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* Keep the printed glyphs for selection. The trunk spans wrapped rows, the bend meets the first line. */
[data-branch] {
  color: transparent;
  --bend: calc(0.5lh - 6px);
  --rail: var(--event-rail, var(--d-rail));
}

[data-branch]::before,
[data-branch]:not([data-branch='stem'])::after {
  content: '';
  position: absolute;
  left: 2.5ch;
  border-left: 1px solid var(--rail);
  @media (prefers-reduced-motion: no-preference) {
    transition: border-color 180ms ease;
  }
}

[data-branch]::before {
  inset-block: 0;
}

[data-branch='end']::before {
  height: var(--bend);
}

[data-branch]::after {
  top: var(--bend);
  width: 1.5ch;
  height: 6px;
  border-bottom: 1px solid var(--rail);
  border-bottom-left-radius: 6px;
}
</style>
