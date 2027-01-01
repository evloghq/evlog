<script setup lang="ts">
const { data: releases } = await useFetch('/api/releases', { key: 'releases' })

const { title, description } = changelog
const url = `${useSiteConfig().url}/now/changelog`
useSeoMeta({ title: 'Changelog: every release', description, ogTitle: 'evlog changelog', ogDescription: description })
useShareImage(() => '/now/changelog', () => 'evlog changelog')
useHead({ link: [{ rel: 'canonical', href: url }] })
useSchemaOrg([
  defineWebPage({ '@type': 'CollectionPage' }),
  defineBreadcrumb({ itemListElement: [{ name: 'Home', item: '/' }, { name: 'Now', item: '/now' }, { name: title, item: url }] }),
])

// Backticks are the only Markdown left in a change: odd parts are code.
const spans = (text: string) => text.split('`')
</script>

<template>
  <NowShell>
    <NowHead :title />
    <ol v-if="releases" class="mt-16">
      <li
        v-for="release in releases"
        :id="`v${release.version}`"
        :key="release.version"
        class="grid scroll-mt-20 gap-x-10 gap-y-5 border-t border-(--d-line) py-12 lg:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <div class="self-start lg:sticky lg:top-24">
          <h2 class="flex items-baseline gap-2.5 text-[22px]/7 font-[450] tracking-[-0.02em] text-highlighted">
            <a :href="release.url" class="underline decoration-transparent underline-offset-4 transition-colors hover:decoration-(--ui-text-dimmed)">{{ release.version.replace(/-beta.*/, '') }}</a>
            <span v-if="release.beta" class="text-[14px] leading-none font-normal tracking-normal text-dimmed">{{ release.version.replace(/.*-beta\./, ' beta ') }}</span>
          </h2>
          <time :datetime="release.date" class="mt-1 block text-[14px]/6 text-dimmed">{{ formatDay(release.date) }}</time>
        </div>
        <div class="max-w-[46rem] min-w-0">
          <p v-if="headlines[release.version]" class="mb-7 text-[22px]/[1.35] font-[450] tracking-[-0.025em] text-balance text-highlighted">
            {{ headlines[release.version] }}
          </p>
          <component
            :is="group.label === 'Fixed' && release.groups.length > 1 ? 'details' : 'section'"
            v-for="group in release.groups"
            :key="group.label"
            class="group/changes mt-7 first:mt-0"
          >
            <component
              :is="group.label === 'Fixed' && release.groups.length > 1 ? 'summary' : 'h3'"
              class="flex w-fit items-center gap-2 text-[14px]/6 font-medium text-highlighted"
              :class="{ 'cursor-pointer list-none text-muted transition-colors hover:text-highlighted': group.label === 'Fixed' && release.groups.length > 1 }"
            >
              {{ group.label }}
              <span class="font-normal text-dimmed">{{ group.changes.length }}</span>
              <UIcon v-if="group.label === 'Fixed' && release.groups.length > 1" name="i-lucide-chevron-down" class="size-3.5 transition-transform group-open/changes:rotate-180" />
            </component>
            <ul class="mt-2.5 space-y-2.5 text-[15.5px]/[1.65] text-muted">
              <li v-for="change in group.changes" :key="change.text">
                <template v-for="(part, i) in spans(change.text)" :key="i">
                  <code v-if="i % 2" class="font-mono text-[.87em] text-default">{{ part }}</code><template v-else>
                    {{ part }}
                  </template>
                </template>
                <a v-if="change.pr" :href="change.pr" class="ml-1.5 text-[13.5px] whitespace-nowrap text-dimmed transition-colors hover:text-highlighted">#{{ change.pr.split('/').pop() }}</a>
              </li>
            </ul>
          </component>
        </div>
      </li>
    </ol>
    <p v-else class="mt-16 text-[17px]/7 text-muted">
      GitHub did not answer, so the releases are missing here. Read them
      <a href="https://github.com/evloghq/evlog/releases" class="text-highlighted underline underline-offset-4">on GitHub</a>.
    </p>
  </NowShell>
</template>
