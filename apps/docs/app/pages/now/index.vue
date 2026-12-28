<script setup lang="ts">
const { data: page, error } = await useDocsPage('/now')
if (error.value) {
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
}
const fm = computed<Record<string, any>>(() => page.value?.data ?? {})

useSeoMeta({
  title: () => fm.value.seo?.title,
  description: () => fm.value.description,
  ogTitle: () => `evlog now: ${fm.value.seo?.title.toLowerCase()}`,
  ogDescription: () => fm.value.description,
})
useShareImage(() => '/now', () => 'evlog now')
useHead({ link: [{ rel: 'canonical', href: `${useSiteConfig().url}/now` }] })
useSchemaOrg([defineWebPage({ '@type': 'CollectionPage' })])
</script>

<template>
  <NowShell>
    <NowHead title="Now" />
    <NowArticles />
    <NowReleases />
  </NowShell>
</template>
