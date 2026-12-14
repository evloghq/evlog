<script setup lang="ts">
const props = defineProps<{ href?: string, target?: string }>()
const external = computed(() => /^https?:\/\//.test(props.href ?? ''))
const events = inject(DOCS_PREVIEW)!
</script>

<template>
  <NuxtLink
    :to="props.href"
    :target="props.target ?? (external ? '_blank' : undefined)"
    class="text-highlighted underline decoration-(--d-line-strong) decoration-1 underline-offset-[5px] transition-[text-decoration-color] duration-150 hover:decoration-(--d-signal-bright)"
    v-on="events"
  >
    <slot />
  </NuxtLink>
</template>
