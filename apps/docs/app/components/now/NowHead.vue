<script setup lang="ts">
defineProps<{ title: string }>()

const tabs = [
  { label: 'All', to: '/now' },
  { label: 'Articles', to: '/now/articles' },
  { label: 'Changelog', to: '/now/changelog' },
]
</script>

<template>
  <header class="pt-28 sm:pt-32">
    <h1 class="text-[40px]/[1.05] font-normal tracking-[-0.045em] text-highlighted sm:text-[52px]">
      {{ title }}
    </h1>
    <nav aria-label="Now" class="mt-5 flex items-center gap-6 text-[15px]">
      <NuxtLink
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="py-1.5 text-dimmed transition-colors hover:text-default"
        exact-active-class="text-highlighted!"
      >
        {{ tab.label }}
      </NuxtLink>
    </nav>
  </header>
</template>
