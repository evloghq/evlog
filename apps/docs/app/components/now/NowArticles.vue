<script setup lang="ts">
import type { NowPost } from '~/utils/now'

const posts = inject<ComputedRef<NowPost[]>>('now')!
if (!posts.value.length) {
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
}
</script>

<template>
  <NowLead :post="posts[0]!" />
  <ul class="grid gap-x-10 gap-y-16 md:grid-cols-2">
    <li v-for="post in posts.slice(1)" :key="post.path" class="group/item md:last:odd:col-span-2">
      <NowCard :post />
    </li>
  </ul>
</template>
