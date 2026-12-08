import type { DocsVersion } from './utils/docs-version'

// The version served at `/` is this app's own content: `apps/docs/content` on the branch the app is
// deployed from. A version with a `branch` and a `contentDir` is mounted at `/<id>` and read from that
// directory at that branch, through the endpoints under `server/api/content/<id>/`.
// `prerelease` keeps a version out of search engines, the sitemap, llms.txt and agent discovery.
// Each branch keeps its own copy of this file, like its content: on `v3`, v3 is served at `/` and v2 is
// mounted from `main`. A `main` to `v3` sync keeps v3's.
export const versions: DocsVersion[] = [
  { id: 'v2', label: 'v2', home: '/start/introduction' },
  { id: 'v3', label: 'v3', badge: 'beta', home: '/start/introduction', branch: 'v3', contentDir: 'apps/docs/content', prerelease: true, guided: true },
]
