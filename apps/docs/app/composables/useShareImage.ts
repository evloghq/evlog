import { joinURL, withoutTrailingSlash } from 'ufo'

export function useShareImage(path: () => string, alt: () => string) {
  const site = useSiteConfig()
  const image = computed(() => joinURL(site.url, `${withoutTrailingSlash(`/og${path()}`)}.png`))
  useSeoMeta({
    ogImage: image,
    ogImageAlt: alt,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageType: 'image/png',
    twitterImage: image,
    twitterImageAlt: alt,
  })
  // Without one, the site's logo becomes the image of the page.
  useSchemaOrg(computed(() => [defineWebPage({ primaryImageOfPage: image.value })]))
}
