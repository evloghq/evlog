import { parseReleases } from '../../app/utils/releases'

export default defineCachedEventHandler(async () => {
  const token = githubToken()
  return parseReleases(await $fetch('https://api.github.com/repos/evloghq/evlog/releases', {
    query: { per_page: 100 },
    headers: { accept: 'application/vnd.github+json', ...(token && { authorization: `Bearer ${token}` }) },
  }))
}, { maxAge: 600, swr: true })
