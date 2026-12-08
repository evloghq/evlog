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
  /** Where the version switch lands for the app's own version, whose `/` is the site's landing page. */
  home?: string
  /** Kept out of search engines, the sitemap, llms.txt and agent discovery until it is released. */
  prerelease?: boolean
  /** Its pages follow the sidebar in `app.config.ts` and filter code by the chosen framework. */
  guided?: boolean
}
