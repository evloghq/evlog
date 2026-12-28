<script setup lang="ts">
// `NowArticles` answers 404 when there are no posts, which is also what a failed lookup leaves.
const { error } = await useDocsPage('/now')
if (error.value) {
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
}

const description = 'Articles about building and running evlog: upgrades, measurements and what we got wrong.'
useSeoMeta({ title: 'Articles', description, ogTitle: 'evlog now: articles', ogDescription: description })
useShareImage(() => '/now', () => 'evlog now')
// The same articles as `/now`, without the changelog.
useHead({ link: [{ rel: 'canonical', href: `${useSiteConfig().url}/now` }] })
</script>

<template>
  <NowShell>
    <NowHead title="Articles" />
    <NowArticles />
  </NowShell>
</template>
