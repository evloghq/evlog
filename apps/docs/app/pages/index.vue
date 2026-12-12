<script setup lang="ts">
import { joinURL } from 'ufo'
import { afterFonts, clearLandingFlags, landingFlags, wholeWidth } from '~/utils/landing/dom'
import '~/assets/css/landing.css'

// The landing belongs to the site, not to a version: its title and description are read from the version served at
// the root.
const { data: page } = await useAsyncData('landing', () => prodContent.get('/'), { pick: ['data'] })
if (!page.value) {
  throw createError({ statusCode: 404, statusMessage: 'Landing page not found', fatal: true })
}

const fm = computed<Record<string, any>>(() => page.value?.data ?? {})

// What the page text does not say: the license, the price, the category and the accounts that are the same
// product.
const siteUrl = useSiteConfig().url
const identity = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': `${siteUrl}/#identity`,
  name: 'evlog',
  url: siteUrl,
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Node.js, Bun, Deno, Cloudflare Workers, all major browsers',
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  license: 'https://github.com/evloghq/evlog/blob/main/LICENSE',
  author: { '@type': 'Person', name: 'HugoRCD', url: 'https://hugorcd.com/' },
  sameAs: ['https://github.com/evloghq/evlog', 'https://www.npmjs.com/package/evlog', 'https://x.com/hugorcd'],
}

useHead({
  titleTemplate: '',
  script: [
    { type: 'application/ld+json', innerHTML: JSON.stringify(identity) },
    { innerHTML: `(${landingFlags})(document, navigator)`, tagPosition: 'head' },
  ],
  link: ['geist-300', 'geist-400', 'geist-500', 'commit-mono-400'].map(file => ({
    rel: 'preload',
    href: `/landing/fonts/${file}.woff`,
    as: 'font',
    type: 'font/woff',
    crossorigin: '',
  })),
})

useSeoMeta({
  title: () => fm.value.seo?.title || fm.value.title,
  description: () => fm.value.seo?.description || fm.value.description,
  ogTitle: () => fm.value.seo?.title || fm.value.title,
  ogDescription: () => fm.value.seo?.description || fm.value.description,
  ogImage: joinURL(siteUrl, '/og.png'),
  ogImageWidth: 1200,
  ogImageHeight: 630,
  twitterSite: '@hugorcd',
  twitterCreator: '@hugorcd',
})

// a visit that arrives by client-side navigation never ran the head script before its first paint
if (import.meta.client) landingFlags(document, navigator)

// Hydrate with the prerendered day before switching the examples to the visitor's UTC day.
const now = useState('landing-now', () => Date.now())
const today = computed(() => new Date(now.value).toISOString().slice(0, 10))
const yesterday = computed(() => new Date(now.value - 86_400_000).toISOString().slice(0, 10))
const root = useTemplateRef<HTMLElement>('root')
let stop = () => {}
// a label's width is fractional; each button is widened to the next whole pixel once the fonts are in, so its trailing
// icon and everything after it in the row stay on the device grid
onMounted(() => {
  now.value = Date.now()
  stop = afterFonts(() => wholeWidth(root.value!.querySelectorAll<HTMLElement>('main .btn')))
})
onBeforeUnmount(() => {
  stop()
  clearLandingFlags()
})
</script>

<template>
  <div ref="root" class="lp">
    <LandingHero />
    <main>
      <LandingCore />
      <LandingSampling />
      <LandingDrains :key="today" :date="today" />
      <LandingAgent />
      <LandingSignals />
      <LandingAi />
      <LandingAudit />
      <LandingPr />
      <LandingOnboard :expired-on="yesterday" />
      <LandingClose />
    </main>
  </div>
</template>
