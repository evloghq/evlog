<script setup lang="ts">
import { joinURL } from 'ufo'
// The landing belongs to the site, not to a version: it is read from the version served at the root,
// so its links always lead to the current docs.
const { data: page } = await useAsyncData('landing', () => prodContent.get('/'))
if (!page.value) {
  throw createError({ statusCode: 404, statusMessage: 'Landing page not found', fatal: true })
}

const fm = computed<Record<string, any>>(() => page.value?.data ?? {})

// What the page text does not say: the license, the price, the category and the accounts that are the same
// product. The FAQ is read back from the accordion the page renders, so the two never disagree.
const identity = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': 'https://www.evlog.dev/#identity',
  name: 'evlog',
  url: 'https://www.evlog.dev',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Node.js, Bun, Deno, Cloudflare Workers, all major browsers',
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  license: 'https://github.com/evloghq/evlog/blob/main/LICENSE',
  author: { '@type': 'Person', name: 'HugoRCD', url: 'https://hugorcd.com/' },
  sameAs: ['https://github.com/evloghq/evlog', 'https://www.npmjs.com/package/evlog', 'https://x.com/hugorcd'],
}
const faq = faqSchema(page.value?.nodes)

useHead({
  titleTemplate: '',
  script: [identity, ...(faq ? [faq] : [])].map(schema => ({ type: 'application/ld+json', innerHTML: JSON.stringify(schema) })),
  link: [{ rel: 'preload', href: '/fonts/GeistPixel-Line.woff2', as: 'font', type: 'font/woff2', crossorigin: '' },],
})

useSeoMeta({
  title: () => fm.value.seo?.title || fm.value.title,
  description: () => fm.value.seo?.description || fm.value.description,
  ogTitle: () => fm.value.seo?.title || fm.value.title,
  ogDescription: () => fm.value.seo?.description || fm.value.description,
  ogImage: joinURL(useSiteConfig().url, '/og.png'),
  ogImageWidth: 1200,
  ogImageHeight: 630,
  twitterSite: '@hugorcd',
  twitterCreator: '@hugorcd',
})
</script>

<template>
  <main>
    <MarkdownDocument
      v-if="page"
      :value="page"
    />
  </main>
</template>
