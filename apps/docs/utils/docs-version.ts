/**
 * A docs version, as listed in `versions.ts`. One with a `branch` and a `contentDir` is mounted at
 * `/<id>` and read from that directory at that branch; the one without is the app's own content at `/`.
 */
export interface DocsVersion {
  id: string
  label: string
  badge?: string
  branch?: string
  contentDir?: string
  /**
   * The version's first docs page, inside the version, where the version switch and a mounted version's logo
   * land. The app's own `/` is the site's landing page and a mounted version's `/` only redirects.
   */
  home?: string
  /** Kept out of search engines, the sitemap, llms.txt and agent discovery until it is released. */
  prerelease?: boolean
  /** Its pages follow the sidebar in `app.config.ts` and filter code by the chosen framework. */
  guided?: boolean
}
