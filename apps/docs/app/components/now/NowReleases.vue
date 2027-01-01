<script setup lang="ts">
// The latest releases, on the page's own payload: only what the strip prints.
const { data: releases } = await useFetch('/api/releases', {
  key: 'now-releases',
  transform: all => all.slice(0, 4).map(({ version, date, beta, groups }) => ({
    version, date, beta, text: headlines[version] ?? groups[0]!.changes[0]!.text.replaceAll('`', ''),
  })),
})
</script>

<template>
  <section v-if="releases" class="mt-28" aria-labelledby="changelog" data-section="now-releases">
    <div class="flex items-baseline justify-between gap-6">
      <h2 id="changelog" class="text-[32px]/[1.1] font-normal tracking-[-0.04em] text-highlighted sm:text-[40px]">
        Changelog
      </h2>
      <NuxtLink to="/now/changelog" class="group/all inline-flex items-center gap-2 text-[15px] text-muted transition-colors hover:text-highlighted">
        All releases
        <UIcon name="i-lucide-arrow-right" class="size-4 transition-transform duration-300 ease-(--d-ease) group-hover/all:translate-x-0.5" />
      </NuxtLink>
    </div>
    <ol class="mt-12 grid sm:grid-cols-2 lg:grid-cols-4">
      <li v-for="release in releases" :key="release.version" class="stop">
        <NuxtLink :to="`/now/changelog#v${release.version}`" class="group/stop block pr-8 pb-10 lg:pb-0">
          <span class="flex items-baseline gap-2.5 text-[17px]/6 font-[450] text-highlighted">
            {{ release.version.replace(/-beta.*/, '') }}
            <span v-if="release.beta" class="text-[13px] leading-none font-normal text-dimmed">{{ release.version.replace(/.*-beta\./, 'beta ') }}</span>
          </span>
          <span class="mt-2 line-clamp-3 text-[15px]/6 text-pretty text-muted transition-colors group-hover/stop:text-default">{{ release.text }}</span>
          <time :datetime="release.date" class="mt-4 block text-[13.5px] text-dimmed">{{ formatDay(release.date) }}</time>
        </NuxtLink>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.stop {
  --dot: #6d7076;
  position: relative;
  padding-top: 34px;
}

.stop:first-child { --dot: #4087fd; }

.stop::before {
  content: '';
  position: absolute;
  top: 4px;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent 20px, var(--d-line) 20px calc(100% - 13px), transparent calc(100% - 13px));
}

.stop:last-child::before { background: linear-gradient(90deg, transparent 20px, var(--d-line) 20px, transparent); }

.stop::after {
  content: '';
  position: absolute;
  top: 1px;
  left: 0;
  width: 7px;
  height: 7px;
  background: var(--dot);
  clip-path: polygon(2px 0, 100% 0, 100% 100%, 0 100%, 0 2px);
}
</style>
