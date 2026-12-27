import { parseReleases, type GitHubRelease } from '../../app/utils/releases'

export default defineCachedEventHandler(async () => {
  const token = githubToken()
  const releases: GitHubRelease[] = []
  // Every package of the repository publishes here, so evlog's own releases run past the first page.
  for (let page = 1; releases.length === (page - 1) * 100; page++) {
    releases.push(...await $fetch<GitHubRelease[]>('https://api.github.com/repos/evloghq/evlog/releases', {
      query: { per_page: 100, page },
      headers: { accept: 'application/vnd.github+json', ...(token && { authorization: `Bearer ${token}` }) },
    }))
  }
  return parseReleases(releases)
}, { maxAge: 600, swr: true })
