import { $fetch } from 'ofetch'
import { createStorage } from 'unstorage'
import { refCacheDriver } from './cache'
import { tokenizeSearchText, type SearchSection } from './search'

export interface DocPageEntry {
  route: string
  title?: string
  description?: string
  section?: string
}

export interface ExtractedSections {
  markdown: string
  headings: string[]
  matched: boolean
  unmatched: string[]
}

const REMOTE_VERSION_TTL = 300
const remoteVersionCache = createStorage({ driver: refCacheDriver(REMOTE_VERSION_TTL) })

interface TimedCacheEntry<T> {
  value: T
  expiresAt: number
}

async function readTimedCache<T>(key: string): Promise<T | null> {
  const entry = await remoteVersionCache.getItem<TimedCacheEntry<T>>(key)
  if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= Date.now()) {
    return null
  }
  return entry.value
}

async function writeTimedCache<T>(key: string, value: T): Promise<void> {
  const entry: TimedCacheEntry<T> = {
    value,
    expiresAt: Date.now() + REMOTE_VERSION_TTL * 1000,
  }
  await remoteVersionCache.setItem(key, entry, { ttl: REMOTE_VERSION_TTL }).catch(() => {})
}

function slugifyHeading(title: string): string {
  return title
    .toLowerCase()
    .replace(/[`*_~()[\]{}]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

interface HeadingBlock {
  level: 2 | 3
  title: string
  slug: string
  label: string
  startLine: number
  endLine: number
}

function scanMarkdownHeadings(lines: readonly string[], bodyStart: number): HeadingBlock[] {
  const headings: HeadingBlock[] = []
  let fence: string | undefined

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]!
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1]
      if (closing && closing[0] === fence[0] && closing.length >= fence.length) {
        fence = undefined
      }
      continue
    }

    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (opening && !(opening[1]!.startsWith('`') && line.slice(opening[0].length).includes('`'))) {
      [, fence] = opening
      continue
    }

    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line)
    if (!match) continue

    const level = match[1]!.length as 2 | 3
    const title = match[2]!.trim()
    headings.push({
      level,
      title,
      slug: slugifyHeading(title),
      label: `${match[1]} ${title}`,
      startLine: i,
      endLine: lines.length,
    })
  }

  for (let i = 0; i < headings.length; i++) {
    const current = headings[i]!
    for (let j = i + 1; j < headings.length; j++) {
      const next = headings[j]!
      if (next.level <= current.level) {
        current.endLine = next.startLine
        break
      }
    }
  }

  return headings
}

/**
 * Extract named `##` and `###` sections from a markdown document.
 * Unlike a silent fallback, a mismatch returns `matched: false` with the page's
 * available headings so the caller never wastes context on an unexpected full-page dump.
 */
export function extractMarkdownSections(markdown: string, requestedSections?: readonly string[]): ExtractedSections {
  const lines = markdown.split(/\r?\n/)
  let bodyStart = 0
  if (lines[0] === '---') {
    const close = lines.indexOf('---', 1)
    if (close !== -1) bodyStart = close + 1
  }

  const blocks = scanMarkdownHeadings(lines, bodyStart)
  const headings = blocks.map(block => block.label)

  const wanted = (requestedSections ?? []).map(item => item.trim()).filter(Boolean)
  if (!wanted.length) {
    return { markdown, headings, matched: true, unmatched: [] }
  }

  const normalizedWanted = wanted.map(raw => ({
    raw,
    lower: raw.replace(/^#{1,6}\s+/, '').toLowerCase(),
    slug: slugifyHeading(raw.replace(/^#{1,6}\s+/, '')),
  }))

  const matchedBlocks: HeadingBlock[] = []
  const matchedWanted = new Set<string>()

  for (const block of blocks) {
    const lowerTitle = block.title.toLowerCase()
    let blockMatched = false
    for (const item of normalizedWanted) {
      if (lowerTitle === item.lower || (item.slug && block.slug === item.slug)) {
        matchedWanted.add(item.raw)
        blockMatched = true
      }
    }
    if (blockMatched) {
      matchedBlocks.push(block)
    }
  }

  const unmatched = wanted.filter(item => !matchedWanted.has(item))
  if (!matchedBlocks.length) {
    return { markdown: '', headings, matched: false, unmatched }
  }

  // Drop h3 blocks already covered by a selected parent h2 block so nothing duplicates.
  const deduped = matchedBlocks.filter(
    candidate => !matchedBlocks.some(
      other => other !== candidate && other.startLine <= candidate.startLine && other.endLine >= candidate.endLine,
    ),
  )

  const headerLines = bodyStart > 0 ? lines.slice(0, bodyStart) : []
  const firstHeadingLine = blocks[0]?.startLine ?? lines.length
  const introLines = lines.slice(bodyStart, firstHeadingLine)
  const selected = deduped.flatMap(block => [...lines.slice(block.startLine, block.endLine), ''])

  const combined = [...headerLines, ...introLines, ...selected].join('\n').trim()
  return { markdown: combined, headings, matched: true, unmatched }
}

/** Rank existing doc routes closest to a missed path for 404 recovery. */
export function suggestDocPaths(requestedPath: string, pages: readonly DocPageEntry[], limit = 5): string[] {
  const queryTokens = new Set(tokenizeSearchText(requestedPath))
  const requestedLeaf = requestedPath.replace(/\/+$/, '').split('/').at(-1)?.toLowerCase() ?? ''
  if (!queryTokens.size) return pages.slice(0, limit).map(page => page.route)

  return pages
    .map((page) => {
      const routeTokens = new Set(tokenizeSearchText(page.route))
      const titleTokens = new Set(tokenizeSearchText(page.title ?? ''))
      const leaf = page.route.split('/').at(-1)?.toLowerCase() ?? ''

      let score = 0
      if (requestedLeaf && leaf === requestedLeaf) score += 6
      else if (requestedLeaf && leaf.includes(requestedLeaf)) score += 3

      for (const token of queryTokens) {
        if (routeTokens.has(token)) score += 3
        if (titleTokens.has(token)) score += 1.5
      }
      return { route: page.route, score }
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.route.localeCompare(b.route))
    .slice(0, limit)
    .map(entry => entry.route)
}

/** Compact section-grouped docs index served by `evlog://docs/index`. */
export function formatDocsIndex(pages: readonly DocPageEntry[]): string {
  const grouped = new Map<string, DocPageEntry[]>()
  for (const page of pages) {
    const group = page.section || 'Docs'
    const list = grouped.get(group) ?? []
    list.push(page)
    grouped.set(group, list)
  }

  const lines: string[] = []
  for (const [section, entries] of grouped) {
    lines.push(`## ${section}`)
    for (const page of entries) {
      const label = page.title ?? page.route
      lines.push(`- ${page.route} — ${label}${page.description ? `: ${page.description}` : ''}`)
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}

/**
 * Parse a deployed version's `/llms.txt` links (`/raw/<path>.md`) into doc entries
 * and searchable sections for cross-version lookups (e.g. querying v3 docs from www.evlog.dev).
 */
export function parseLlmsTxtIndex(llmsTxt: string): { pages: DocPageEntry[], sections: SearchSection[] } {
  const pages: DocPageEntry[] = []
  const sections: SearchSection[] = []
  const seen = new Set<string>()
  let currentSection = 'Docs'

  for (const rawLine of llmsTxt.split(/\r?\n/)) {
    const line = rawLine.trim()
    const heading = /^##\s+(.+)$/.exec(line)
    if (heading) {
      currentSection = heading[1]!.trim()
      continue
    }

    const link = /^-\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)(?::\s*(.+))?$/.exec(line)
    if (!link) continue

    const [, title, href, description] = link
    let pathname: string
    try {
      ({ pathname } = new URL(href!))
    } catch {
      continue
    }

    let route: string
    if (pathname.startsWith('/raw/') && pathname.endsWith('.md')) {
      route = pathname.slice('/raw'.length, -'.md'.length)
      if (route === '/index') route = '/'
    } else {
      continue
    }

    if (seen.has(route)) continue
    seen.add(route)

    const desc = description?.trim() ?? ''
    pages.push({ route, title: title!.trim(), description: desc || undefined, section: currentSection })
    sections.push({
      id: route,
      title: title!.trim(),
      titles: [currentSection],
      level: 1,
      content: desc,
    })
  }

  return { pages, sections }
}

/** Cached fetch of a sibling version deployment's `/llms.txt` index. */
export async function fetchRemoteVersionIndex(baseUrl: string): Promise<{ pages: DocPageEntry[], sections: SearchSection[] }> {
  const origin = baseUrl.replace(/\/+$/, '')
  const key = `remote-version:llms:${encodeURIComponent(origin)}`
  const cached = await readTimedCache<{ pages: DocPageEntry[], sections: SearchSection[] }>(key)
  if (cached) return cached

  const text = await $fetch<string>(`${origin}/llms.txt`, { responseType: 'text', timeout: 5000 })
  const parsed = parseLlmsTxtIndex(text)
  await writeTimedCache(key, parsed)
  return parsed
}

/** Cached fetch of a single raw markdown page from a sibling version deployment. */
export async function fetchRemoteVersionPage(baseUrl: string, path: string): Promise<string | null> {
  const origin = baseUrl.replace(/\/+$/, '')
  const normalized = path === '/' ? '/index' : path.replace(/\/+$/, '')
  const key = `remote-version:page:${encodeURIComponent(origin)}:${encodeURIComponent(normalized)}`
  const cached = await readTimedCache<string>(key)
  if (cached) return cached

  try {
    const markdown = await $fetch<string>(`${origin}/raw${normalized}.md`, { responseType: 'text', timeout: 5000 })
    await writeTimedCache(key, markdown)
    return markdown
  } catch (error: unknown) {
    const status = (error as { statusCode?: number, response?: { status?: number } })?.statusCode
      ?? (error as { response?: { status?: number } })?.response?.status
    if (status === 404) return null
    throw error
  }
}
