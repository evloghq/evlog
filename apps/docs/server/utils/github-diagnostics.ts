import { $fetch } from 'ofetch'
import { createStorage } from 'unstorage'
import evlogPkg from 'evlog/package.json' with { type: 'json' }
import { refCacheDriver } from './cache'
import { tokenizeSearchText } from './search'

export interface EvlogIssueSummary {
  number: number
  title: string
  state: 'open' | 'closed'
  labels: string[]
  url: string
  updatedAt: string
  excerpt: string
}

export interface EvlogReleaseSummary {
  evlog: string
  evlogBeta?: string
  cli?: string
  cliBeta?: string
}

export interface GithubDiagnosticsData {
  releases: EvlogReleaseSummary
  issues: EvlogIssueSummary[]
  githubUnavailable?: boolean
}

export interface DiagnoseIssueInput {
  query: string
  framework?: string
  adapter?: string
  state?: 'open' | 'closed' | 'all'
}

export interface DiagnoseIssueResult {
  releases: EvlogReleaseSummary
  issues: Array<{
    number: number
    title: string
    state: string
    url: string
    excerpt: string
  }>
  traps: string[]
  githubUnavailable?: boolean
}

const GITHUB_DIAGNOSTICS_TTL = 300
const EXCERPT_MAX_CHARS = 500
const REPO_SLUG = 'evloghq/evlog'

const diagnosticsCache = createStorage({ driver: refCacheDriver(GITHUB_DIAGNOSTICS_TTL) })

interface TimedCacheEntry<T> {
  value: T
  expiresAt: number
}

async function readTimedCache<T>(key: string): Promise<T | null> {
  const entry = await diagnosticsCache.getItem<TimedCacheEntry<T>>(key)
  if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= Date.now()) {
    return null
  }
  return entry.value
}

async function writeTimedCache<T>(key: string, value: T): Promise<void> {
  const entry: TimedCacheEntry<T> = {
    value,
    expiresAt: Date.now() + GITHUB_DIAGNOSTICS_TTL * 1000,
  }
  await diagnosticsCache.setItem(key, entry, { ttl: GITHUB_DIAGNOSTICS_TTL }).catch(() => {})
}

interface GithubApiRelease {
  tag_name: string
  prerelease: boolean
  draft: boolean
  published_at?: string
  html_url?: string
}

interface GithubApiIssue {
  number: number
  title: string
  state: 'open' | 'closed'
  html_url: string
  updated_at: string
  body?: string | null
  labels?: Array<string | { name?: string }>
  pull_request?: unknown
}

type DiagnosticsLoader = () => Promise<GithubDiagnosticsData>
type SingleIssueLoader = (issueNumber: number) => Promise<EvlogIssueSummary | null>

let customDiagnosticsLoader: DiagnosticsLoader | undefined
let customSingleIssueLoader: SingleIssueLoader | undefined

/** Override the GitHub loader in tests so offline suites stay deterministic. */
export function setGithubDiagnosticsLoader(loader?: DiagnosticsLoader): void {
  customDiagnosticsLoader = loader
}

/** Override single-issue `#number` lookups in tests. */
export function setGithubIssueLoader(loader?: SingleIssueLoader): void {
  customSingleIssueLoader = loader
}

function resolveGithubToken(): string | undefined {
  const runtimeConfigFn = (globalThis as { useRuntimeConfig?: () => { docs?: { githubToken?: string } } }).useRuntimeConfig
  if (typeof runtimeConfigFn === 'function') {
    const token = runtimeConfigFn()?.docs?.githubToken
    if (token) return token
  }
  return process.env.NUXT_DOCS_GITHUB_TOKEN || process.env.GITHUB_TOKEN || undefined
}

function githubHeaders(): Record<string, string> {
  const token = resolveGithubToken()
  return {
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'evlog-docs-mcp',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

export function cleanIssueExcerpt(body: string | null | undefined, maxChars = EXCERPT_MAX_CHARS): string {
  if (!body) return ''
  const compact = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (compact.length <= maxChars) return compact
  return `${compact.slice(0, maxChars - 1).trimEnd()}…`
}

export function summarizeReleases(releases: readonly GithubApiRelease[]): EvlogReleaseSummary {
  const published = releases.filter(release => !release.draft)
  const pick = (matcher: (tag: string) => boolean, prerelease: boolean): string | undefined =>
    published.find(release => release.prerelease === prerelease && matcher(release.tag_name))?.tag_name

  const isEvlogTag = (tag: string) => tag.startsWith('evlog@') || /^v\d/.test(tag)
  const isCliTag = (tag: string) => tag.startsWith('@evlog/cli@')

  const evlog = pick(isEvlogTag, false) ?? `evlog@${evlogPkg.version}`
  const evlogBeta = pick(isEvlogTag, true)
  const cli = pick(isCliTag, false)
  const cliBeta = pick(isCliTag, true)

  return {
    evlog,
    ...(evlogBeta ? { evlogBeta } : {}),
    ...(cli ? { cli } : {}),
    ...(cliBeta ? { cliBeta } : {}),
  }
}

function toIssueSummary(issue: GithubApiIssue): EvlogIssueSummary {
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state,
    labels: (issue.labels ?? []).map(label => typeof label === 'string' ? label : (label.name ?? '')).filter(Boolean),
    url: issue.html_url,
    updatedAt: issue.updated_at,
    excerpt: cleanIssueExcerpt(issue.body),
  }
}

/** Fetch and 5-minute-cache evlog GitHub releases and issues. */
export async function loadGithubDiagnostics(): Promise<GithubDiagnosticsData> {
  if (customDiagnosticsLoader) return customDiagnosticsLoader()

  const cacheKey = `github:diagnostics:${REPO_SLUG}`
  const cached = await readTimedCache<GithubDiagnosticsData>(cacheKey)
  if (cached) return cached

  const headers = githubHeaders()
  try {
    const [rawReleases, rawIssues] = await Promise.all([
      $fetch<GithubApiRelease[]>(`https://api.github.com/repos/${REPO_SLUG}/releases?per_page=30`, {
        headers,
        timeout: 4500,
      }),
      $fetch<GithubApiIssue[]>(`https://api.github.com/repos/${REPO_SLUG}/issues?state=all&sort=updated&direction=desc&per_page=100`, {
        headers,
        timeout: 4500,
      }),
    ])

    const issues: EvlogIssueSummary[] = rawIssues
      .filter(issue => !issue.pull_request)
      .map(toIssueSummary)

    const data: GithubDiagnosticsData = {
      releases: summarizeReleases(rawReleases),
      issues,
    }
    await writeTimedCache(cacheKey, data)
    return data
  } catch {
    return {
      releases: { evlog: `evlog@${evlogPkg.version}` },
      issues: [],
      githubUnavailable: true,
    }
  }
}

/** Fetch one specific GitHub issue by number when it is outside the recent 100-item pool. */
export async function fetchSingleEvlogIssue(issueNumber: number): Promise<EvlogIssueSummary | null> {
  if (customSingleIssueLoader) return customSingleIssueLoader(issueNumber)
  if (customDiagnosticsLoader) return null

  const cacheKey = `github:issue:${REPO_SLUG}:${issueNumber}`
  const cached = await readTimedCache<EvlogIssueSummary | null>(cacheKey)
  if (cached !== null) return cached

  try {
    const raw = await $fetch<GithubApiIssue>(`https://api.github.com/repos/${REPO_SLUG}/issues/${issueNumber}`, {
      headers: githubHeaders(),
      timeout: 4500,
    })
    if (raw.pull_request) return null
    const summary = toIssueSummary(raw)
    await writeTimedCache(cacheKey, summary)
    return summary
  } catch {
    return null
  }
}

interface RuntimeTrap {
  keywords: string[]
  message: string
}

const RUNTIME_TRAPS: readonly RuntimeTrap[] = [
  {
    keywords: ['maxfiles', 'maxsizeperfile', 'rotation', 'rotate', 'evlog/fs', 'fs'],
    message: 'evlog/fs rotation (#1279): maxFiles pruning triggers an edge case when paired with maxSizePerFile. Check the issue status or rotate externally until fixed.',
  },
  {
    keywords: ['waituntil', 'requestbudget', 'serverless', 'vercel', 'lambda', 'dropped', 'missing', 'drain', 'flush'],
    message: 'Serverless drains: wrap HTTP drains in createDrainPipeline({ requestBudget }) and pass event.waitUntil / ctx.waitUntil so the runtime flushes batches before freezing.',
  },
  {
    keywords: ['workers', 'cloudflare', 'uselogger', 'asynclocalstorage', 'nodejs_compat', 'nodejs_als'],
    message: 'Cloudflare Workers: evlog/workers omits ALS useLogger() by design. Use withEvlog(...) and read the logger from the handler 4th argument instead.',
  },
  {
    keywords: ['effect', 'evloglogger', 'disablelogger', 'routerlayer', 'initloggerlayer'],
    message: 'Effect integration: evlog/effect targets Effect 4 (^4.1.2). Pass disableLogger: true on routerLayer, yield* EvlogLogger inside effects, and use withLogger() for nested work.',
  },
  {
    keywords: ['elysia', 'elysia2', 'elysia 2'],
    message: 'Elysia 2.x (#1049): check the linked GitHub issue for Elysia 2 compatibility notes before upgrading from Elysia 1.x.',
  },
  {
    keywords: ['evlogerror', 'duplicate', 'two majors', 'instanceof', 'multiple', 'pnpm why'],
    message: 'Duplicate evlog / EvlogError mismatch: two copies or majors in node_modules keep separate logger configs and break instanceof checks. Run `pnpm why evlog` to deduplicate.',
  },
  {
    keywords: ['nitro', 'nitropack', 'v3', 'evlog/nitro'],
    message: 'Nitro entrypoints: on evlog 2, Nitro 2 uses `evlog/nitro` and Nitro 3 uses `evlog/nitro/v3`. In evlog 3, `evlog/nitro` becomes Nitro 3 and Nitro 2 moves to `evlog/nitro/v2`.',
  },
  {
    keywords: ['sveltekit', 'cli', 'init', 'map'],
    message: 'SvelteKit CLI (#1275): verify whether the open SvelteKit CLI issue affects `evlog init` / `evlog map` on your version; manual setup via `createEvlogHooks` from `evlog/sveltekit` works directly.',
  },
]

const MIN_ISSUE_SCORE = 2.5

/** Score and filter issues against a symptom query, framework, adapter, or explicit `#number`. */
export function matchEvlogIssues(
  issues: readonly EvlogIssueSummary[],
  input: DiagnoseIssueInput,
  limit = 6,
): EvlogIssueSummary[] {
  const state = input.state ?? 'all'
  const pool = state === 'all' ? issues : issues.filter(issue => issue.state === state)

  const issueNumberMatch = /^#?(\d+)$/.exec(input.query.trim())
  if (issueNumberMatch) {
    const targetNumber = Number(issueNumberMatch[1])
    const exact = pool.find(issue => issue.number === targetNumber)
    return exact ? [exact] : []
  }

  const embeddedNumbers = new Set(
    [...input.query.matchAll(/#(\d+)/g)].map(match => Number(match[1])),
  )

  const combinedQuery = [input.query, input.framework, input.adapter].filter(Boolean).join(' ')
  const queryTerms = [...new Set(tokenizeSearchText(combinedQuery))]
  const rawLower = input.query.trim().toLowerCase()
  if (!queryTerms.length && !embeddedNumbers.size) return []

  const scored = pool
    .map((issue) => {
      if (embeddedNumbers.has(issue.number)) {
        return { issue, score: 100 }
      }

      const titleLower = issue.title.toLowerCase()
      const labelLower = issue.labels.join(' ').toLowerCase()
      const bodyLower = issue.excerpt.toLowerCase()

      const titleTokens = new Set(tokenizeSearchText(titleLower))
      const labelTokens = new Set(tokenizeSearchText(labelLower))
      const bodyTokens = new Set(tokenizeSearchText(bodyLower))

      let score = 0
      let matched = 0
      for (const term of queryTerms) {
        let hit = false
        if (titleTokens.has(term) || titleLower.includes(term)) {
          score += 4
          hit = true
        }
        if (labelTokens.has(term)) {
          score += 2.5
          hit = true
        }
        if (bodyTokens.has(term) || bodyLower.includes(term)) {
          score += 1.5
          hit = true
        }
        if (hit) matched++
      }

      if (rawLower.includes(' ') && (titleLower.includes(rawLower) || bodyLower.includes(rawLower))) {
        score += 4
      }
      if (issue.state === 'open' && score > 0) {
        score += 0.5
      }
      if (matched === 0) return { issue, score: 0 }

      // Require meaningful query coverage for multi-term queries so noise doesn't pad the list.
      const coverage = matched / queryTerms.length
      if (queryTerms.length >= 3 && coverage < 0.34) {
        return { issue, score: 0 }
      }
      return { issue, score }
    })
    .filter(entry => entry.score >= MIN_ISSUE_SCORE)
    .sort((a, b) => b.score - a.score || b.issue.number - a.issue.number)

  return scored.slice(0, limit).map(entry => entry.issue)
}

function matchesKeyword(haystack: string, tokens: ReadonlySet<string>, keyword: string): boolean {
  if (keyword.includes(' ')) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(haystack)
  }
  return tokens.has(keyword)
}

export function matchRuntimeTraps(input: DiagnoseIssueInput): string[] {
  const haystack = [input.query, input.framework, input.adapter].filter(Boolean).join(' ').toLowerCase()
  const tokens = new Set(tokenizeSearchText(haystack))

  return RUNTIME_TRAPS
    .filter(trap => trap.keywords.some(kw => matchesKeyword(haystack, tokens, kw)))
    .map(trap => trap.message)
}

/** Run full diagnosis combining live releases, filtered GitHub issues, and curated runtime traps. */
export async function diagnoseEvlogIssue(
  input: DiagnoseIssueInput,
  data?: GithubDiagnosticsData,
): Promise<DiagnoseIssueResult> {
  const diagnostics = data ?? await loadGithubDiagnostics()
  let matched = matchEvlogIssues(diagnostics.issues, input)

  const exactNumberMatch = /^#?(\d+)$/.exec(input.query.trim())
  if (exactNumberMatch && !matched.length && !diagnostics.githubUnavailable && !data) {
    const fetched = await fetchSingleEvlogIssue(Number(exactNumberMatch[1]))
    const state = input.state ?? 'all'
    if (fetched && (state === 'all' || fetched.state === state)) {
      matched = [fetched]
    }
  }

  const issues = matched.map(issue => ({
    number: issue.number,
    title: issue.title,
    state: issue.state,
    url: issue.url,
    excerpt: issue.excerpt,
  }))
  const traps = matchRuntimeTraps(input)

  return {
    releases: diagnostics.releases,
    issues,
    traps,
    ...(diagnostics.githubUnavailable ? { githubUnavailable: true } : {}),
  }
}
