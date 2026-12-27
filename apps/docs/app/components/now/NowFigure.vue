<script setup lang="ts">
defineProps<{ name: string, alt?: string, framed?: boolean }>()
</script>

<template>
  <div class="figure" :class="{ 'd-block framed': framed }">
    <img
      :src="`/now/${name}.webp`"
      :alt="alt ?? ''"
      width="1731"
      height="909"
      :loading="framed ? 'lazy' : 'eager'"
      :fetchpriority="framed ? undefined : 'high'"
    >
  </div>
</template>

<style scoped>
.figure { aspect-ratio: 16 / 9; }

/* The relief sits on black. Screen drops it and keeps every darker shade of the relief. */
.figure:not(.framed) { mix-blend-mode: screen; pointer-events: none; }
.figure img { display: block; width: 100%; height: 100%; object-fit: cover; user-select: none; }

.framed { overflow: hidden; background: #0a0a0b; }
.framed img { mix-blend-mode: screen; transition: scale 900ms var(--d-ease); }
:is(a:hover, a:focus-visible) .framed img { scale: 1.025; }

@media (prefers-reduced-motion: reduce) {
  :is(a:hover, a:focus-visible) .framed img { scale: none; }
}
</style>
