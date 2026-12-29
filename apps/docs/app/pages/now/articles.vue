<script setup lang="ts">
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
