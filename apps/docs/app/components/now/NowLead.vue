<script setup lang="ts">
import type { NowPost } from '~/utils/now'

defineProps<{ post: NowPost }>()
</script>

<template>
  <NuxtLink :to="post.path" class="lead group/lead" data-section="now-lead">
    <div class="relative z-1 max-w-[40rem]">
      <h2 class="text-[38px]/[1.05] font-normal tracking-[-0.045em] text-balance text-highlighted sm:text-[52px] lg:text-[60px]/[1.03]">
        {{ headline(post.title) }}
      </h2>
      <p class="mt-5 max-w-[33rem] text-[17px]/7 text-pretty text-muted">
        {{ post.description }}
      </p>
      <p class="mt-8 flex items-center gap-5 text-[14px]">
        <span class="lead-go">
          Read the article
          <UIcon name="i-lucide-arrow-right" class="size-4 transition-transform duration-300 ease-(--d-ease) group-hover/lead:translate-x-0.5" />
        </span>
        <time :datetime="post.date" class="text-dimmed">{{ formatDay(post.date) }}</time>
      </p>
    </div>
    <NowCover v-if="post.cover" :name="post.cover" class="lead-cover" />
    <NowFigure v-else-if="post.figure" :name="post.figure" class="lead-figure" />
  </NuxtLink>
</template>

<style scoped>
.lead {
  position: relative;
  display: flex;
  align-items: center;
  gap: 56px;
  min-height: 540px;
  margin-bottom: 72px;
}

.lead-go {
  display: inline-flex;
  align-items: center;
  gap: 28px;
  height: 44px;
  padding: 0 16px 0 18px;
  clip-path: polygon(8px 0, 100% 0, 100% 100%, 0 100%, 0 8px);
  background: radial-gradient(60% 190% at 50% 0, #ffffff99, #0000) 0 0 / 200% 100% no-repeat, linear-gradient(#cfd1d4, #b4b7bc);
  color: #0c0d10;
  transition: background-position 600ms var(--d-ease);
}

.lead:is(:hover, :focus-visible) .lead-go { background-position: 100% 0, 0 0; }

.lead-cover {
  position: absolute;
  top: 50%;
  right: -2%;
  width: 46%;
  max-width: 540px;
  translate: 0 -53%;
}

.lead-figure {
  position: absolute;
  top: 50%;
  right: -9.5%;
  width: 56%;
  translate: 0 -50%;
}

@media (max-width: 1023px) {
  .lead { min-height: 460px; }
  .lead-cover { right: -18%; width: 70%; max-width: 420px; opacity: .45; }
  .lead:has(.lead-figure) { padding-top: 46vw; }
  .lead-figure { top: -24px; right: auto; left: -17%; width: 100%; translate: none; }
}

@media (max-width: 639px) {
  .lead { display: block; min-height: 0; margin-bottom: 64px; }
  .lead:has(.lead-cover) { padding-top: 104vw; }
  .lead:has(.lead-figure) { padding-top: 62vw; }
  .lead-cover { top: -20px; right: auto; left: 0; width: 100%; max-width: none; translate: none; opacity: 1; }
  .lead-figure { left: -20%; width: 140%; }
}

@media (prefers-reduced-motion: reduce) {
  .lead-go { transition: none; }
}
</style>
