/**
 * A docs version, as listed in `versions.ts`. One with a `url` is served by its own deployment at that
 * origin. One with a `branch` and a `contentDir` is mounted at `/<id>` and read from that directory at
 * that branch. The one with neither is the app's own content at `/`.
 */
export interface DocsVersion {
  id: string
  label: string
  badge?: string
  branch?: string
  contentDir?: string
  /** The origin of the deployment that serves this version, such as `https://v3.evlog.dev`. */
  url?: string
  /**
   * The version's first docs page, inside the version, where the version switch and a mounted version's logo
   * land, and where the switch sends a reader to another deployment. The app's own `/` is the site's landing page and a mounted version's `/` only redirects.
   */
  home?: string
  /** Kept out of search engines, the sitemap, llms.txt and agent discovery until it is released. */
  prerelease?: boolean
  /** An older version kept online for readers who still run it, out of search engines like a prerelease. */
  archived?: boolean
  /** Its pages follow the sidebar in `app.config.ts` and filter code by the chosen framework. */
  guided?: boolean
}

/** The mounted version a path under the catch-all route belongs to, and the path inside that version. */
export function splitVersionPath(path: string, versions: DocsVersion[]) {
  const [, first, ...rest] = path.split('/')
  const version = versions.find(version => version.branch && version.id === first)
  return version && { version, path: `/${rest.join('/')}` }
}
