import type { NavigationItem } from 'comark-content'

/** Sitemap source for `@nuxtjs/sitemap`: the pages of the version served at `/`, dated by their last commit. */
export default defineEventHandler(async (event) => {
  const { contentCommitDates } = useRuntimeConfig(event) as { contentCommitDates: Record<string, string> }
  const content = await getProdContent()
  const navigation = await content.navigation()

  const urls = new Map<string, string | undefined>([['/', contentCommitDates.index], ['/logos', undefined]])
  const collect = (items: NavigationItem[]) => {
    for (const item of items) {
      if (item.page !== false && item.path && !urls.has(item.path)) urls.set(item.path, item.stem && contentCommitDates[item.stem])
      if (item.children?.length) collect(item.children)
    }
  }
  collect(navigation)

  return [...urls].map(([loc, lastmod]) => (lastmod ? { loc, lastmod } : { loc }))
})
