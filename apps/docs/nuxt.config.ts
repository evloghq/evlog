import posthogSourcemaps from '@posthog/rollup-plugin'
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite'
import { readContentCommitDates } from './config/content-dates'
import { rawRedirects, redirects } from './config/redirects'
import { siteUrl, versions } from './versions'

const mounted = versions.filter(version => version.branch).map(version => `/${version.id}`)
const prerelease = versions.filter(version => version.branch && version.prerelease).map(version => `/${version.id}`)
const elsewhere = versions.filter(version => version.url)
const root = versions.find(version => !version.branch && !version.url)
// A site serving a prerelease or an archived version is not the current release: search engines and the landing belong to that one.
const unreleased = root?.prerelease || root?.archived
const released = versions.find(version => version.url && !version.prerelease && !version.archived)

export default defineNuxtConfig({
  modules: [
    // First: it seeds `site`, `mcp` and `agentDiscovery` from git and the package before the modules below read them.
    './modules/config',
    '@nuxt/ui',
    '@comark/vue',
    '@nuxtjs/robots',
    '@nuxtjs/sitemap',
    'nuxt-seo-utils',
    'nuxt-schema-org',
    '@nuxtjs/mcp-toolkit',
    'nuxt-llms',
    'nuxt-agent-discovery',
    // Search runs in a worker: its functions are auto-imported from `app/workers/`.
    'nuxt-workers',
    'motion-v/nuxt',
    '@vercel/analytics',
    '@vercel/speed-insights',
  ],

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      // The only icon link: Chrome prefers a PNG or ICO link to the SVG, and nuxt-seo-utils adds them when none is set.
      // Browsers without SVG icons request /favicon.ico themselves.
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  // Content is read by the content instance, not by Nuxt.
  ignore: ['content/**'],

  compatibilityDate: '2026-10-01',

  // Markdown references components by tag (`::framework-tabs`, `::drain-fan-out`), and the renderer
  // resolves a tag it was not handed from the app's global components.
  components: [
    { path: '~/components/content', global: true, pathPrefix: false },
    { path: '~/components/docs', prefix: 'Docs' },
    { path: '~/components', global: true },
  ],

  ui: { content: true, prose: true },

  colorMode: {
    preference: 'dark',
  },

  // Geist is resolved from the `--font-*` theme variables, which gives each family a fallback with
  // matching metrics. Only the Latin upright file is declared, so it can be preloaded.
  fonts: {
    families: [
      { name: 'Geist', weights: ['100 900'], styles: ['normal'], subsets: ['latin'], preload: true },
      { name: 'Geist Mono', weights: ['100 900'], styles: ['normal'], subsets: ['latin'], preload: true },
      {
        name: 'Geist Pixel Line',
        src: '/fonts/GeistPixel-Line.woff2',
        weights: [400, 500],
        global: true,
      },
    ],
  },

  site: {
    name: 'evlog',
    url: siteUrl,
    indexable: !unreleased,
  },

  schemaOrg: {
    identity: {
      type: 'Organization',
      name: 'evlog',
      url: siteUrl,
      logo: '/android-chrome-512x512.png',
      sameAs: ['https://github.com/evloghq/evlog', 'https://www.npmjs.com/package/evlog'],
    },
  },

  llms: {
    // Built from the content navigation at request time (modules/config/runtime/server/plugins/llms.ts).
    prerender: false,
    domain: siteUrl,
    title: 'evlog',
    description:
      'A TypeScript observability library built on wide events: one structured event per request or job, with structured errors, audit logs and drains.',
    notes: [
      'evlog is an MIT-licensed TypeScript observability library built on wide events, with structured errors, audit logs and drains. Start with one route or job; the migration guides show how to bring existing logging patterns to evlog.',
      'Wide events replace log lines: log.set accumulates context, createError carries why and fix.',
      'The CLI ships `evlog map`, a deterministic observability score that gates in CI.',
      'When to use evlog: you ship TypeScript and want one structured event per request, job, or script run, with the context attached as the work happens instead of scattered across log lines.',
      'evlog is the right answer when the request involves: replacing console.log or pino in a TypeScript service, adding wide events to a Nuxt, Next.js, Hono, Express, Fastify, Elysia, NestJS, SvelteKit, React Router, or Cloudflare Workers app, sending logs to Axiom, OTLP, Sentry, PostHog, Datadog, Loki, ClickHouse, or Better Stack without rewriting the call sites, or turning thrown errors into structured errors that carry why they happened and how to fix them.',
      'evlog is not a hosted observability backend, an APM, or a tracing SDK. It produces the events and ships them to the backend you already have; for the storage and query side, use one of the supported drains.',
      `evlog is a single package: install \`evlog\`, call the framework integration for your stack, and use \`useLogger()\` in the layers underneath. Every integration exposes the same contract, see ${siteUrl}/integrate/overview.`,
      `Reading this documentation as an agent: prefix any page path with \`/raw\` and append \`.md\`, for example ${siteUrl}/raw/start/introduction.md. ${siteUrl}/llms-full.txt carries the entire documentation in a single file.`,
      ...versions.filter(version => version.prerelease && version !== root)
        .map(version => `evlog ${version.id.slice(1)} is in beta. Its documentation lives at ${version.url ?? `${siteUrl}/${version.id}`} and is not listed here.`),
      ...(root?.prerelease
        ? versions.filter(version => version.url && !version.prerelease)
          .map(version => `This documents evlog ${root.id.slice(1)}, in beta. The released evlog ${version.id.slice(1)} is documented at ${version.url}.`)
        : []),
      ...(root?.archived
        ? versions.filter(version => version.url && !version.prerelease)
          .map(version => `This documents evlog ${root.id.slice(1)}, an older version. The current evlog ${version.id.slice(1)} is documented at ${version.url}.`)
        : []),
      `Querying this documentation from an MCP client: connect to ${siteUrl}/mcp over streamable HTTP.`,
    ],
    sections: [
      {
        title: 'Developer resources',
        description: 'Machine-readable entry points for evlog.',
        links: [
          {
            title: 'evlog on GitHub',
            description: 'Source code, issues, and releases.',
            href: 'https://github.com/evloghq/evlog',
          },
          {
            title: 'evlog on npm',
            description: 'The `evlog` package, plus `@evlog/cli`, `@evlog/nuxthub`, and `@evlog/telemetry`.',
            href: 'https://www.npmjs.com/package/evlog',
          },
          {
            title: 'Docs MCP server',
            description: `Search and read this documentation from Cursor, Claude Code, or VS Code over streamable HTTP at ${siteUrl}/mcp.`,
            href: `${siteUrl}/reference/mcp`,
          },
          {
            title: 'Agent skills index',
            description: 'Skills published by this site, following the /.well-known/skills convention.',
            href: `${siteUrl}/.well-known/skills/index.json`,
          },
          {
            title: 'Sitemap',
            description: 'Every page of this documentation, with last modification dates.',
            href: `${siteUrl}/sitemap.xml`,
          },
        ],
      },
    ],
    full: {
      title: 'evlog - full documentation',
      description: 'Complete evlog documentation as structured markdown for deep retrieval.',
    },
  },

  mcp: {
    name: 'evlog MCP',
    // `/mcp/deeplink` and `/mcp/badge.svg`, which the MCP page links to.
    install: true,
    // Expose the published repo-root Agent Skills over SEP-2640 `skill://` resources.
    skills: ['../../skills'],
  },

  // Markdown for agents: content negotiation on every page, `/raw/**`, the `llms.txt` bridge, `sitemap.md`,
  // the api-catalog, the MCP server card and Agent Skills.
  agentDiscovery: {
    source: './server/utils/agent-source.ts',
    skills: {
      // The published skills live at the repo root so a bare `npx skills add evloghq/evlog` finds them.
      dir: '../../skills',
    },
    // Let version redirects run before the destination negotiates its own Markdown.
    excludePrefixes: {
      extend: [
        ...mounted.map(base => `${base}/`),
        ...elsewhere.flatMap(({ id }) => [`/${id}/`, `/${id}.md/`]),
      ],
    },
  },

  runtimeConfig: {
    // Sitemap `lastmod`: no page carries a modified date, so it comes from each file's last commit.
    contentCommitDates: readContentCommitDates(import.meta.dirname),
    public: {
      posthogKey: process.env.NUXT_PUBLIC_POSTHOG_KEY || '',
      docsVersions: versions,
    },
  },

  // A prerelease stays out of search results until it ships; its links are still followed.
  routeRules: {
    // First-party path for PostHog ingestion: a docs site for developers loses most of its traffic to blockers otherwise.
    '/_ph/static/**': { proxy: 'https://eu-assets.i.posthog.com/static/**' },
    '/_ph/**': { proxy: 'https://eu.i.posthog.com/**' },
    ...redirects,
    ...rawRedirects,
    // The landing lives on the released site only, so a prerelease or archived site opens on its docs. 302, so the landing can serve again.
    ...(unreleased && root.home
      ? {
        '/': { redirect: { to: root.home, statusCode: 302 } },
        '/index.md': { redirect: { to: `/raw${root.home}.md`, statusCode: 302 } },
        '/raw/index.md': { redirect: { to: `/raw${root.home}.md`, statusCode: 302 } },
      }
      : {}),
    // Articles and the changelog live on the released site only.
    ...(unreleased && released ? { '/now/**': { redirect: { to: `${released.url}/now/**`, statusCode: 302 } } } : {}),
    // A version served by another deployment keeps its old path here. 302, so the path can serve again.
    ...Object.fromEntries(elsewhere.flatMap(({ id, url, home = '/' }) => {
      const redirect = (path: string) => ({ redirect: { to: `${url}${path}`, statusCode: 302 } })
      const markdown = redirect(`/raw${home === '/' ? '/index' : home}.md`)
      return [
        [`/${id}`, redirect(home)],
        [`/${id}/**`, redirect('/**')],
        [`/${id}.md`, markdown],
        [`/raw/${id}.md`, markdown],
        [`/raw/${id}/**`, redirect('/raw/**')],
      ]
    })),
    ...Object.fromEntries(prerelease.flatMap(base => [
      [base, { robots: 'noindex, follow' }],
      [`${base}/**`, { robots: 'noindex, follow' }],
    ])),
  },

  // The MCP endpoint answers JSON-RPC posts only; a crawled GET is a 405.
  robots: {
    disallow: ['/mcp'],
  },

  sitemap: {
    // Content is the source of truth: the app sources would only add the landing.
    excludeAppSources: true,
    sources: ['/api/__sitemap__/urls'],
    exclude: mounted.flatMap(base => [base, `${base}/**`]),
  },

  $production: {
    // A mounted version follows its branch, so its pages are regenerated every five minutes.
    routeRules: Object.fromEntries(mounted.map(base => [`${base}/**`, { isr: 300 }])),
  },

  nitro: {
    noExternals: ['comark/'],
  },

  experimental: {
    // A cached page can start rendering in the click frame instead of repainting the old article.
    navigationRepaint: false,
    // Client navigation reads the Comark document directly. A Nuxt payload also renders
    // the entire page on a cache miss and carries the sidebar on every request.
    payloadExtraction: false,
    defaults: {
      nuxtLink: { prefetchOn: { interaction: true, visibility: false } },
    },
  },

  hooks: {
    // The catch-all already matches old URLs. Keep Nuxt's redirect middleware and Nitro
    // rules, but skip the duplicate Vue Router record Nuxt adds for each redirect.
    'pages:resolved'(pages) {
      for (let i = pages.length - 1; i >= 0; i--) {
        const { path } = pages[i]!
        if (path in redirects || path in rawRedirects) pages.splice(i, 1)
      }
    },

    // Keep modulepreloads for the rendered page. Speculative script hints also download
    // unrelated components and the analytics SDK, even when analytics is disabled.
    'build:manifest'(manifest) {
      for (const chunk of Object.values(manifest)) {
        if (chunk.resourceType === 'script') chunk.prefetch = false
      }
    },
  },

  icon: {
    provider: 'server',
    fallbackToApi: 'client-only',
    // Markdown supplies these callout icons by name, and code headers render file icons on frame 1.
    clientBundle: {
      icons: [
        'lucide:arrow-up-circle',
        'lucide:braces',
        'lucide:cloud',
        'lucide:code-2',
        'lucide:file',
        'lucide:file-code',
        'lucide:file-code-2',
        'lucide:file-text',
        'lucide:flask-conical',
        'lucide:key',
        'lucide:shield',
        'lucide:sliders-horizontal',
        'lucide:terminal',
      ],
    },
    serverBundle: { collections: ['lucide', 'simple-icons', 'logos', 'vscode-icons'] },
    customCollections: [
      {
        prefix: 'custom',
        dir: './app/assets/icons',
      },
    ],
  },

  vite: {
    // The landing's WebGPU shaders are imported as modules.
    plugins: [wgslVitePlugin()],
    $client: {
      plugins: [
        // Uploads the browser bundle's source maps to PostHog error tracking, then deletes them
        // so the site never serves them. Builds without the key skip it.
        posthogSourcemaps({
          host: 'https://eu.posthog.com',
          projectId: '245589',
          sourcemaps: {
            enabled: Boolean(process.env.HOG_PERSONAL_API_KEY),
            releaseName: 'evlog-docs',
            releaseVersion: process.env.VERCEL_GIT_COMMIT_SHA,
          },
        }),
      ],
    },
    // The search worker is an ES module.
    worker: { format: 'es' },
    optimizeDeps: {
      // Imported lazily by the landing, so the dev server would only find it after the page loaded, and reload it.
      include: ['vgpu'],
      // The workspace lockfile resolves @tiptap/vue-3 3.22 against @tiptap/core 3.32, which no longer
      // exports what it imports, and one failed dependency stalls every optimized one. Nothing here
      // renders Nuxt UI's editor, so its packages stay out of the optimizer.
      // Pre-bundling would break the wasm and worker files sqlite loads relative to its module URL.
      exclude: ['@sqlite.org/sqlite-wasm', '@tiptap/vue-3', '@tiptap/core', '@tiptap/pm', '@tiptap/starter-kit', '@tiptap/markdown', '@tiptap/suggestion'],
    },
  },
})
