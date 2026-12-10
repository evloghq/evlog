import type { DocsVersion } from './utils/docs-version'

// The version served at `/` is this app's own content: `apps/docs/content` on the branch the app is
// deployed from, at `siteUrl`. A version with a `url` is served by the deployment of its own branch, and
// the version switch links there. A version with a `branch` and a `contentDir` would instead be mounted at
// `/<id>` and read from that directory at that branch.
// `prerelease` keeps a version out of search engines, the sitemap, llms.txt and agent discovery.
// Each branch keeps its own copy of this file, like its content: `main` serves v2 at www.evlog.dev and
// `v3` serves v3 at v3.evlog.dev. A `main` to `v3` sync keeps v3's.
export const siteUrl = 'https://v3.evlog.dev'

export const versions: DocsVersion[] = [
  { id: 'v3', label: 'v3', badge: 'beta', home: '/start/introduction', prerelease: true, guided: true },
  { id: 'v2', label: 'v2', home: '/start/introduction', url: 'https://www.evlog.dev' },
]
