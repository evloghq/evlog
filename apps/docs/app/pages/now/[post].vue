<script setup lang="ts">
import type { NowPost } from '~/utils/now'

// Not `slug`: that parameter names a docs page.
const route = useRoute('now-post')
const path = `/now/${route.params.post}`
const posts = inject<ComputedRef<NowPost[]>>('now')!
const post = posts.value.find(item => item.path === path)
const { data: page, error } = await useDocsPage(path)
if (error.value) {
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
}
if (!post || !page.value) {
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
}

const next = computed(() => {
  const index = posts.value.findIndex(item => item.path === path)
  return posts.value[index + 1] ?? posts.value.find(item => item.path !== path)
})
const parts = computed(() => ({ opening: page.value! }))
const minutes = computed(() => extractPreview(page.value)?.readingMinutes)
const toc = computed<TocLink[]>(() =>
  ((page.value?.meta as { toc?: { links?: TocLink[] } } | undefined)?.toc?.links ?? []).map(({ id, text, depth }) => ({ id, text, depth })))
useDocsScrollSpy(toc)

const url = `${useSiteConfig().url}${path}`
const image = `${useSiteConfig().url}/og${path}.png`
const author = { name: 'Hugo Richard', url: 'https://hugorcd.com/', sameAs: ['https://github.com/HugoRCD', 'https://x.com/hugorcd'] }
// Dates come from Git, on the server only. A draft committed before its date was not modified after it.
const modified = useState(`modified:${path}`, () => {
  if (import.meta.client) return post.date
  const { contentCommitDates } = useRuntimeConfig() as unknown as { contentCommitDates: Record<string, string | undefined> }
  const commit = contentCommitDates[path.slice(1)]
  return commit && commit > post.date ? commit : post.date
})

useSeoMeta({
  title: () => page.value?.data.seo?.title ?? post.title,
  description: post.description,
  ogTitle: post.title,
  ogDescription: post.description,
  ogType: 'article',
  ogUrl: url,
  articlePublishedTime: post.date,
  articleModifiedTime: modified,
  twitterCreator: '@hugorcd',
})
useShareImage(() => path, () => post.title)
useHead({ link: [{ rel: 'canonical', href: url }] })
useSchemaOrg([
  defineArticle({
    '@type': 'BlogPosting',
    'headline': post.title,
    'description': post.description,
    image,
    'datePublished': post.date,
    'dateModified': modified.value,
    author,
  }),
  defineBreadcrumb({
    itemListElement: [
      { name: 'Home', item: '/' },
      { name: 'Now', item: '/now' },
      { name: post.title, item: url },
    ],
  }),
])
</script>

<template>
  <NowShell>
    <header class="post-head">
      <div class="relative z-1 max-w-[43rem]">
        <NuxtLink to="/now" class="text-[15px]/6 text-muted transition-colors hover:text-highlighted">
          Now
        </NuxtLink>
        <h1 class="mt-5 text-[38px]/[1.05] font-normal tracking-[-0.045em] text-balance text-highlighted sm:text-[52px] lg:text-[60px]/[1.03]">
          {{ headline(post.title) }}
        </h1>
        <p class="mt-6 max-w-[34rem] text-[17px]/7 text-pretty text-muted">
          {{ post.description }}
        </p>
        <p class="mt-7 flex flex-wrap gap-x-5 gap-y-1 text-[14px]/6 text-dimmed">
          <a :href="author.url" class="text-default transition-colors hover:text-highlighted">{{ author.name }}</a>
          <time :datetime="post.date">{{ formatDay(post.date) }}</time>
          <span v-if="minutes">{{ minutes }} min read</span>
        </p>
      </div>
      <NowCover v-if="post.cover" :name="post.cover" :alt="post.alt" class="post-cover" />
      <NowFigure v-else-if="post.figure" :name="post.figure" :alt="post.alt" class="post-figure" />
    </header>

    <div class="flex justify-between gap-14">
      <article class="post-body min-w-0 flex-1 text-[16.5px]/[1.75] text-default/90">
        <DocsMarkdown :parts complete />
        <NowVisit :path :sections="toc" />
      </article>
      <aside v-if="toc.length" class="sticky top-20 hidden h-fit w-[14rem] shrink-0 self-start xl:block">
        <p class="mb-3 text-[12px] font-medium text-dimmed">
          On this page
        </p>
        <DocsToc :links="toc" />
      </aside>
    </div>

    <nav v-if="next" aria-label="Another post" class="mt-20 max-w-[44rem]">
      <NowCard :post="next" />
    </nav>
  </NowShell>
</template>

<style scoped>
.post-head {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 640px;
  padding-block: 96px 48px;
}

.post-head:has(.post-figure) { min-height: 580px; }

.post-cover {
  position: absolute;
  top: 50%;
  right: -2%;
  width: 46%;
  max-width: 540px;
  translate: 0 -50%;
}

.post-figure {
  position: absolute;
  top: 50%;
  /* The subject fills the middle 66% of the image. This ends it on the page's margin. */
  right: -9.5%;
  width: 56%;
  translate: 0 -46%;
}

/* Text keeps its measure. A figure the reader operates takes the rest of the row, up to the table of contents. */
.post-body > section,
.post-body :deep(.comark-content > *) { max-width: 44rem; }
.post-body :deep(.comark-content > .d-figure) { max-width: 57rem; margin-block: 3.25rem; }

.post-body :deep(.comark-content > p:first-child) {
  margin-top: 0;
  color: var(--ui-text-highlighted);
  font-size: 19px;
  line-height: 1.65;
}

@media (min-width: 1024px) and (max-width: 1279px) {
  .post-head:has(.post-figure) > div:first-child { max-width: 52%; }
}

@media (max-width: 1023px) {
  .post-head, .post-head:has(.post-figure) { min-height: 0; padding-block: 112px 40px; }
  .post-head:has(.post-figure) { padding-top: calc(48px + 46vw); }
  .post-figure { top: 24px; right: auto; left: -17%; width: 100%; translate: none; }
  .post-cover { right: -18%; width: 70%; max-width: 440px; opacity: .4; }
}

@media (max-width: 639px) {
  .post-head:has(.post-cover) { padding-top: 98vw; }
  .post-head:has(.post-figure) { padding-top: calc(56px + 60vw); }
  .post-figure { top: 40px; left: -20%; width: 140%; }
  .post-cover { top: 0; right: auto; left: 0; width: 100%; max-width: none; translate: none; opacity: 1; }
}
</style>
