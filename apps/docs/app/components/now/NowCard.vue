<script setup lang="ts">
import type { NowPost } from '~/utils/now'

defineProps<{ post: NowPost }>()
</script>

<template>
  <NuxtLink :to="post.path" class="group/card block items-center gap-x-10 md:group-last/item:group-odd/item:grid md:group-last/item:group-odd/item:grid-cols-2" data-section="now-card">
    <NowFigure v-if="post.figure" :name="post.figure" framed />
    <div v-else class="film d-block">
      <img
        :src="`/now/${post.cover}.webp`"
        alt=""
        width="1000"
        height="1260"
        loading="lazy"
      >
    </div>
    <div class="mt-6 md:group-last/item:group-odd/item:mt-0">
      <h2 class="text-[22px]/[1.3] font-[450] tracking-[-0.025em] text-balance text-highlighted">
        {{ headline(post.title) }}
      </h2>
      <p class="mt-2 max-w-[33rem] text-[15.5px]/[1.65] text-pretty text-muted">
        {{ post.description }}
      </p>
      <time :datetime="post.date" class="mt-4 block text-[13.5px] text-dimmed">{{ formatDay(post.date) }}</time>
    </div>
  </NuxtLink>
</template>

<style scoped>
.film {
  position: relative;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: #0a0a0b;
}

/* The full render, turned until its cable crosses the card. */
.film img {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 54%;
  translate: -50% -50%;
  rotate: 34deg;
  mask-image: linear-gradient(29deg, #0000 10%, #0002 17%, #0008 25%, #000d 32%, #000 38%, #000 64%, #000d 70%, #0008 76%, #0002 84%, #0000 91%);
  transition: scale 900ms var(--d-ease);
}

a:is(:hover, :focus-visible) .film img { scale: 1.025; }

@media (prefers-reduced-motion: reduce) {
  a:is(:hover, :focus-visible) .film img { scale: none; }
}
</style>
