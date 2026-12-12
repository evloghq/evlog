import { readdirSync } from 'node:fs'
import type { ComarkPlugin } from 'comark'
import { type ContentOptions, comarkContent } from 'comark-content'
import markdown from 'comark-content/plugins/markdown'
import yaml from 'comark-content/plugins/yaml'
import security from 'comark/plugins/security'
import emoji from 'comark/plugins/emoji'
import toc from 'comark/plugins/toc'
import { pageComponents, pageParts } from '../app/utils/pageCache'
import { takeFacts } from '../app/utils/pageHeader'

/** Frontmatter kept in the manifest, so `list()` and `navigation()` render without reading bodies. */
const LISTING_FIELDS = ['title', 'description', 'navigation', 'icon', 'layout']

// Bump CONTENT_PARSER_VERSION in `server/utils/cache.ts` when these plugins or their options change cached output.
// The highlighter is `highlighter.ts` at the app root, passed in so the snapshot module can load it too.
const comarkPlugins = (highlighter: ComarkPlugin) => [
  highlighter,
  toc({ depth: 3 }),
  emoji(),
  security({
    blockedTags: ['script', 'iframe', 'embed', 'form', 'base', 'meta', 'link', 'style'],
    allowDataImages: false,
  }),
]

/**
 * The parser, in one place for:
 * - The build-time snapshot
 * - The runtime instance
 */
function create(options: Pick<ContentOptions, 'source' | 'cache' | 'basePath' | 'hooks'>, highlighter: ComarkPlugin) {
  return comarkContent({
    source: options.source,
    hooks: options.hooks,
    plugins: [
      markdown({
        comark: { plugins: comarkPlugins(highlighter) },
        listingFields: LISTING_FIELDS,
      }),
      yaml({ listingFields: LISTING_FIELDS }),
    ],
    cache: options.cache,
    basePath: options.basePath,
  })
}

/** An instance serving requests, cached per content SHA. */
export function createRuntimeContentInstance(
  options: Pick<ContentOptions, 'source' | 'cache' | 'basePath'>,
  highlighter: ComarkPlugin,
) {
  return create(options, highlighter)
}

/**
 * The throwaway instance the build-time snapshot is parsed with (`modules/snapshot/`).
 */
export function createBuildContentInstance(options: Pick<ContentOptions, 'source'>, highlighter: ComarkPlugin) {
  const files = new Set(readdirSync(new URL('../app/components/content/', import.meta.url)))
  return create({
    ...options,
    hooks: {
      // Only the opening competes with the page request. Demos further down
      // the guide load when the renderer mounts the rest of the article.
      'file:parsed': ({ file }) => {
        if (!file?.nodes.length || file.data.navigation === false) return
        const { opening } = pageParts(takeFacts(file.nodes), true)
        const components = pageComponents(opening.nodes).filter(name => files.has(`${name}.vue`))
        file.data.navigation = { ...file.data.navigation, components }
      },
    },
  }, highlighter)
}
