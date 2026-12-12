<script setup lang="ts">
defineProps<{ label: string }>()
const checked = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="group/change relative flex cursor-pointer items-start gap-3 px-4 py-1.5 text-muted hover:bg-(--d-raised-strong) has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-(--d-signal-text) motion-safe:transition-colors @max-[24rem]:gap-2 @max-[24rem]:pl-3">
    <input v-model="checked" type="checkbox" :aria-label="label" class="peer sr-only">
    <span
      aria-hidden="true"
      class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-(--d-r-sm) text-transparent ring-1 ring-(--ui-text-dimmed) ring-inset group-hover/change:ring-(--ui-text-highlighted) peer-checked:bg-(--ui-text-highlighted) peer-checked:text-(--ui-bg) peer-checked:ring-transparent motion-safe:transition-colors"
    >
      <UIcon name="i-lucide-check" class="size-3.5" />
    </span>
    <slot />
  </label>
</template>
