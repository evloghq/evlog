import type { NavigationItem } from 'comark-content'
import { nowPosts } from '../../../app/utils/now'
import type { Release } from '../../../app/utils/releases'

/** Sitemap source for `@nuxtjs/sitemap`: the pages of the version served at `/`, dated by their last commit. */
export default defineEventHandler(async (event) => {
  const { contentCommitDates } = useRuntimeConfig(event) as { contentCommitDates: Record<string, string> }
  const content = await getProdContent()
  const navigation = await content.navigation()

  const urls = new Map<string, string | undefined>([['/', contentCommitDates.index]])
  const collect = (items: NavigationItem[]) => {
    for (const item of items) {
      if (item.page !== false && item.path && !urls.has(item.path)) urls.set(item.path, item.stem && contentCommitDates[item.stem])
      if (item.children?.length) collect(item.children)
    }
  }
  collect(navigation)
  if (urls.has('/now')) {
    // GitHub may not answer: the pages stay listed, without a date.
    const released = await $fetch<Release[]>('/api/releases').then(([release]) => release?.date, () => undefined)
    urls.set('/now/changelog', released)
    const published = nowPosts(navigation).map(({ path, date }) => {
      const lastmod = [urls.get(path) ?? '', date].sort().at(-1)!
      urls.set(path, lastmod)
      return lastmod
    })
    urls.set('/now', [...published, released ?? '', urls.get('/now') ?? ''].sort().at(-1))
  }

  return [...urls].map(([loc, lastmod]) => (lastmod ? { loc, lastmod } : { loc }))
})
