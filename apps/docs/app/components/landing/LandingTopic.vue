<script setup lang="ts">
import { examples } from '~/utils/landing/examples'

const props = defineProps<{ topic: keyof typeof examples }>()
const example = computed(() => examples[props.topic])
</script>

<template>
  <p class="lbl">
    <NuxtLink :to="example.to" prefetch-on="interaction">
      {{ example.name }}
    </NuxtLink>
  </p>
</template>
