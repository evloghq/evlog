export interface Release {
  version: string
  date: string
  beta: boolean
  url: string
  groups: { label: string, changes: { text: string, pr?: string }[] }[]
}

export interface GitHubRelease {
  tag_name: string
  draft: boolean
  published_at: string
  prerelease: boolean
  html_url: string
  body: string | null
}

/** What a release is about, in one line. A release without one shows its first change. */
export const headlines: Record<string, string> = {
  '2.41.0': 'Sentry metrics, a Polylane drain, and redaction inside URLs, maps and sets',
  '3.0.0-beta.6': 'Sentry opens issues by default, and Better Auth logs only ids',
  '2.40.1': 'Better Auth on Nitro v3, and logs that stay under Datadog\'s size limit',
  '2.39.0': 'Error catalogs that a library can publish',
  '2.38.0': 'getLogger() returns undefined where useLogger() throws',
  '2.37.0': 'Buffered events reach the drain before a serverless function freezes',
}

// GitHub's headings carry an emoji. Docs, tests, CI and dependency sections say nothing to someone who installs evlog.
const sections = [
  { heading: 'Breaking Changes', label: 'Breaking' },
  { heading: 'Features', label: 'New' },
  { heading: 'Bug Fixes', label: 'Fixed' },
  { heading: 'Performance Improvements', label: 'Faster' },
]
const internal = /^\w+\((repo|ci|deps|docs|playground)\)/

function change(line: string) {
  const [, body = line, pr] = line.match(/^(.*?) by @\S+ in (https:\/\/\S+)$/) ?? []
  const text = body.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  // A commit subject names its package: `fix(sentry): …`.
  const [, scope, subject] = text.match(/^[a-z]+(?:\(([\w-]+)\))?!?: (.*)$/) ?? []
  if (scope) return { text: `${scope}: ${subject}`, pr }
  const prose = subject ?? text
  return { text: prose.charAt(0).toUpperCase() + prose.slice(1), pr }
}

/** The `evlog` releases among GitHub's, newest first, without the changes only this repository sees. */
export function parseReleases(releases: GitHubRelease[]): Release[] {
  return releases
    .filter(release => !release.draft && release.tag_name.startsWith('evlog@'))
    .sort((a, b) => b.published_at.localeCompare(a.published_at))
    .map((release) => {
      const parts = (release.body ?? '').replaceAll('\r', '').split(/^##+ /m).slice(1)
      return {
        version: release.tag_name.slice('evlog@'.length),
        date: release.published_at.slice(0, 10),
        beta: release.prerelease,
        url: release.html_url,
        groups: sections.flatMap(({ heading, label }) => {
          const lines = parts.find(part => part.startsWith(heading))?.split('\n').filter(line => line.startsWith('* ')).map(line => line.replace(/^\* (- )?/, '')) ?? []
          const changes = lines.filter(line => !internal.test(line)).map(change)
          return changes.length ? [{ label, changes }] : []
        }),
      }
    })
    .filter(release => release.groups.length)
}
