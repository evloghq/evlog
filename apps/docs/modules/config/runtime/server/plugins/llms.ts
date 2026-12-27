import type { NavigationItem } from 'comark-content'
import type { LLMsSection } from 'nuxt-llms'

// Registered before nuxt-agent-discovery, which rewrites index links to raw URLs and renders the full document.
export default defineNitroPlugin((nitroApp) => {
  // The sitemap follows the sidebar, which omits the landing page.
  nitroApp.hooks.hook('agent-discovery:sitemap', (event, sections) => {
    const { href } = new URL('/raw/index.md', getSiteConfig(event).url)
    const pages = sections.get('pages') ?? []
    if (!pages.some(page => page.href === href)) {
      sections.set('pages', [{ title: 'Landing page', href }, ...pages])
    }
  })

  nitroApp.hooks.hook('llms:generate', async (event, options) => {
    const site = getSiteConfig(event)
    const appConfig = useAppConfig(event)
    const siteName = appConfig.seo?.siteName || site.name || options.title || ''

    options.title ||= siteName
    options.description ||= appConfig.docs?.llms?.description || site.description || ''

    // A consumer declaring `llms.sections` with `navigation` selectors owns the sections; the bridge
    // resolves those. Otherwise the intro goes ahead of the "Documentation Sets" entry nuxt-llms seeds.
    if (!options.sections.some((section) => 'navigation' in section)) {
      const content = await getProdContent()
      const navigation = await content.navigation()
      options.sections.unshift(documentationSection(navigation, siteName))
      options.sections.push(...navigationSections(navigation))
    }

    const extraLinks = (appConfig.docs?.llms?.links ?? []) as LLMsSection['links']
    if (extraLinks?.length) {
      options.sections.push({ title: 'Optional', links: extraLinks })
    }
  })

  // nuxt-llms clones the config separately for this hook. One same-site resource link stops the
  // bridge from listing all pages, so give it the page URLs and let it prepend the landing page.
  nitroApp.hooks.hook('llms:generate:full', async (event, options) => {
    if (options.sections.some(section => 'navigation' in section)) return

    const content = await getProdContent()
    const navigation = await content.navigation()
    const links = pageLinks(navigation)
    const { sidebar }: { sidebar?: { sections: string[], steps?: string[] }[] } = useAppConfig(event)
    const order = new Map(sidebar?.flatMap(group => group.steps ?? group.sections).map((path, index) => [`/${path}`, index]))

    // Only apply the sidebar to versions it covers. A page lifted into a step has its own position.
    // `/now` has no place in the sidebar and comes after the docs.
    if (navigation.every(item => order.has(item.path) || item.path === '/now')) {
      const rank = (path: string) => order.get(path) ?? order.get(`/${path.split('/')[1]}`) ?? order.size
      links.sort((a, b) => rank(a.href) - rank(b.href))
    }
    options.sections = [{ title: 'Documentation', links }]
  })
})

/** The landing page and the top-level pages that belong to no section. */
function documentationSection(navigation: NavigationItem[], siteName: string): LLMsSection {
  return {
    title: 'Documentation',
    description: 'Every page below is available as raw markdown. Fetch any URL directly.',
    links: [
      { title: 'Landing page', description: `Overview of ${siteName}`, href: '/' },
      ...pageLinks(navigation.filter((item) => !item.children?.length)),
    ],
  }
}

/** One section per top-level directory, carrying its navigation description. */
function navigationSections(navigation: NavigationItem[]): LLMsSection[] {
  const sections: LLMsSection[] = []
  for (const item of navigation) {
    if (!item.children?.length) continue
    const links = pageLinks([item])
    if (links.length) sections.push({ title: item.title, description: item.description, links })
  }
  return sections
}

/**
 * Every page in the subtree, depth first, linked on its page URL. A directory `index.md` is both the
 * section node and its own first child, so a path seen twice is listed once, keeping its description.
 */
function pageLinks(items: NavigationItem[]): NonNullable<LLMsSection['links']> {
  const links: NonNullable<LLMsSection['links']> = []
  const collect = (entries: NavigationItem[]) => {
    for (const entry of entries) {
      if (entry.page !== false && entry.path && entry.path !== '/') {
        const seen = links.find((link) => link.href === entry.path)
        if (seen) seen.description ||= entry.description
        else links.push({ title: entry.title, description: entry.description, href: entry.path })
      }
      if (entry.children?.length) collect(entry.children)
    }
  }
  collect(items)
  return links
}
