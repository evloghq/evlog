<script setup lang="ts">
defineProps<{ options: string[], label: string }>()
const model = defineModel<number>({ required: true })
</script>

<template>
  <div role="group" :aria-label="label" class="switch flex w-fit max-w-full bg-(--ui-bg) p-0.5">
    <button
      v-for="(option, i) in options"
      :key="option"
      type="button"
      class="min-h-8 px-3 py-1 text-left text-[13px]/5 transition-colors duration-150"
      :class="model === i ? 'bg-(--d-raised-strong) text-highlighted' : 'text-dimmed hover:text-default'"
      :aria-pressed="model === i"
      @click="model = i"
    >
      {{ option }}
    </button>
  </div>
</template>

<style scoped>
.switch { box-shadow: 0 0 0 var(--hair) var(--d-line); }
</style>
