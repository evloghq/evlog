<script setup lang="ts" generic="T">
defineProps<{ items: T[], current: number, last?: number }>()
defineEmits<{ select: [index: number] }>()
const name = useId()
</script>

<template>
  <div role="radiogroup" class="stages relative -mx-2">
    <span aria-hidden="true" class="stage-line" :style="{ transform: `scaleY(${current / (items.length - 1)})` }" />
    <span aria-hidden="true" class="stage-cursor" :style="{ transform: `translateY(${current * 100}%)` }" />
    <label
      v-for="(item, i) in items"
      :key="i"
      class="stage relative flex h-7 cursor-pointer items-center gap-2.5 rounded-(--d-r-md) px-2 text-muted has-disabled:cursor-default has-disabled:opacity-40 not-has-disabled:hover:bg-white/4 not-has-disabled:hover:text-highlighted motion-safe:transition-[opacity,color,background-color]"
      :data-current="current === i || undefined"
    >
      <input
        type="radio"
        class="sr-only"
        :name
        :value="i"
        :disabled="last !== undefined && i > last"
        :checked="current === i"
        @click="$emit('select', i)"
      >
      <span class="size-[5px] shrink-0 rounded-full bg-(--d-rail)" aria-hidden="true" />
      <slot :item />
    </label>
  </div>
</template>

<style scoped>
.stages::before,
.stage-line {
  content: '';
  position: absolute;
  inset: 0.875rem auto 0.875rem calc(0.5rem + 2px);
  width: 1px;
  background: var(--d-rail);
}

.stage-line {
  transform-origin: top;
  background: var(--d-signal-text);
  opacity: 0.55;
}

.stage-cursor {
  position: absolute;
  inset: 0 0 auto;
  z-index: 1;
  pointer-events: none;
  height: 1.75rem;
  border-radius: var(--d-r-md);
  background: linear-gradient(90deg, color-mix(in srgb, var(--d-signal) 13%, transparent), transparent);
}

.stage-cursor::before {
  content: '';
  position: absolute;
  top: calc(50% - 2.5px);
  left: 0.5rem;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--d-signal-text);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--d-signal) 28%, var(--d-raised));
}

.stage[data-current] {
  color: var(--ui-text-highlighted);
}

.stage:has(:focus-visible) {
  outline: 1px solid var(--d-signal-text);
}

@media (prefers-reduced-motion: no-preference) {
  .stage-cursor,
  .stage-line { transition: transform 270ms var(--d-ease); }
}
</style>
