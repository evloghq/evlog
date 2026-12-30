import type { DocsContent } from './content'

export interface SearchSection {
  id: string
  title: string
  titles: string[]
  level: number
  content: string
}

const BM25_K1 = 1.2
const BM25_B = 0.75

/** Tokenize prose, code identifiers, and paths into searchable lowercase terms. */
export function tokenizeSearchText(text: string): string[] {
  const tokens: string[] = []
  const matches = text.toLowerCase().match(/[a-z0-9]+(?:[-_./][a-z0-9]+)*/g)
  if (!matches) return tokens

  for (const raw of matches) {
    tokens.push(raw)
    if (/[-_./]/.test(raw)) {
      for (const part of raw.split(/[-_./]+/)) {
        if (part.length > 1) tokens.push(part)
      }
    }
  }
  return tokens
}

function termFrequencies(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  return counts
}

/**
 * BM25-rank sections against `query` with field weights for title, breadcrumb/path, and body,
 * plus an exact-phrase bonus.
 */
export function rankDocSections(sections: readonly SearchSection[], query: string, limit = 10): SearchSection[] {
  const trimmed = query.trim().toLowerCase()
  const queryTerms = [...new Set(tokenizeSearchText(trimmed))]
  if (!queryTerms.length || !sections.length) return []

  const indexed = sections.map((section) => {
    const titleText = section.title.toLowerCase()
    const pathText = [section.id, ...section.titles].join(' ').toLowerCase()
    const bodyText = section.content.toLowerCase()

    const titleTokens = tokenizeSearchText(titleText)
    const pathTokens = tokenizeSearchText(pathText)
    const bodyTokens = tokenizeSearchText(bodyText)

    return {
      section,
      titleText,
      bodyText,
      titleFreq: termFrequencies(titleTokens),
      pathFreq: termFrequencies(pathTokens),
      bodyFreq: termFrequencies(bodyTokens),
      titleLen: titleTokens.length || 1,
      pathLen: pathTokens.length || 1,
      bodyLen: bodyTokens.length || 1,
    }
  })

  const docCount = indexed.length
  const avgTitleLen = indexed.reduce((sum, doc) => sum + doc.titleLen, 0) / docCount
  const avgPathLen = indexed.reduce((sum, doc) => sum + doc.pathLen, 0) / docCount
  const avgBodyLen = indexed.reduce((sum, doc) => sum + doc.bodyLen, 0) / docCount

  const docFreq = new Map<string, number>()
  for (const term of queryTerms) {
    let count = 0
    for (const doc of indexed) {
      if (doc.titleFreq.has(term) || doc.pathFreq.has(term) || doc.bodyFreq.has(term)) count++
    }
    docFreq.set(term, count)
  }

  const bm25 = (tf: number, len: number, avgLen: number) =>
    (tf * (BM25_K1 + 1)) / (tf + BM25_K1 * (1 - BM25_B + BM25_B * (len / avgLen)))

  return indexed
    .map((doc) => {
      let score = 0
      let matchedTerms = 0

      for (const term of queryTerms) {
        const df = docFreq.get(term) ?? 0
        if (df === 0) continue
        const idf = Math.log((docCount - df + 0.5) / (df + 0.5) + 1)

        const titleTf = doc.titleFreq.get(term) ?? 0
        const pathTf = doc.pathFreq.get(term) ?? 0
        const bodyTf = doc.bodyFreq.get(term) ?? 0
        if (!titleTf && !pathTf && !bodyTf) continue

        matchedTerms++
        if (titleTf) score += idf * 3.0 * bm25(titleTf, doc.titleLen, avgTitleLen)
        if (pathTf) score += idf * 2.0 * bm25(pathTf, doc.pathLen, avgPathLen)
        if (bodyTf) score += idf * 1.0 * bm25(bodyTf, doc.bodyLen, avgBodyLen)
      }

      if (score === 0) return { section: doc.section, score: 0 }

      // Reward sections covering a larger share of the query terms and verbatim phrases.
      score *= 0.5 + 0.5 * (matchedTerms / queryTerms.length)
      if (trimmed.includes(' ')) {
        if (doc.titleText.includes(trimmed)) score += 4
        if (doc.bodyText.includes(trimmed)) score += 2
      }
      return { section: doc.section, score }
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(entry => entry.section)
}

/** Return a compact snippet centered around the first matching query term. */
export function extractSearchSnippet(content: string, query: string, maxLength = 260): string {
  const clean = content.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLength) return clean

  const lower = clean.toLowerCase()
  const terms = tokenizeSearchText(query)
  let hit = lower.indexOf(query.trim().toLowerCase())
  if (hit === -1) {
    for (const term of terms) {
      const idx = lower.indexOf(term)
      if (idx !== -1 && (hit === -1 || idx < hit)) hit = idx
    }
  }

  if (hit === -1 || hit < maxLength / 2) {
    return `${clean.slice(0, maxLength - 1).trimEnd()}…`
  }

  const start = Math.max(0, hit - Math.floor(maxLength / 3))
  const end = Math.min(clean.length, start + maxLength - 2)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < clean.length ? '…' : ''
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`
}

// Building the index parses every document — the most expensive read in the app. The built sections
// are persisted in `content.cache`, whose driver is namespaced per parser version and content SHA, so
// the index survives cold starts, is shared across lambda instances in the region, and stale parser
// output is unreachable. Colon-free so it can't collide with `<source>:<path>` content keys, the
// `manifest` key, or the shared `gh:` namespace, and the SWR fallback in `cache.get`
// (`key.split(':')`) can't map it to a real source.
const SEARCH_SECTIONS_KEY = 'search-sections'

/**
 * Drop the cached index — the one case the per-SHA namespace can't cover: in dev the default
 * instance watches the working tree, so content changes under a stable ref. Called from
 * `watch:file:update`.
 */
export function invalidateSearchSections(content: DocsContent): void {
  void content.cache.invalidate(SEARCH_SECTIONS_KEY).catch(() => {})
}

/**
 * BM25-score the search index against `query` and return the best sections.
 */
export async function searchDocSections(content: DocsContent, query: string, limit = 10): Promise<SearchSection[]> {
  const sections = await buildSearchSections(content)
  return rankDocSections(sections, query, limit)
}

/** Walk every document's AST, one section per heading — the shape `UContentSearch` takes as `files`. */
export async function buildSearchSections(content: DocsContent): Promise<SearchSection[]> {
  const cached = await content.cache.get<SearchSection[]>(SEARCH_SECTIONS_KEY)
  if (cached) return cached

  const sections = await collectSearchSections(content)
  // Non-fatal: an oversized payload (Runtime Cache per-item limit) just means no persistence.
  await content.cache.set(SEARCH_SECTIONS_KEY, sections).catch(() => {})
  return sections
}

async function collectSearchSections(content: DocsContent): Promise<SearchSection[]> {
  const docs = await content.list()
  const sections: SearchSection[] = []

  // Parsed up front rather than one await per iteration; the walk below is order-dependent.
  const items = await Promise.all(docs.map((meta) => content.get(meta.path)))

  for (const [index, meta] of docs.entries()) {
    const item = items[index]
    if (!item || item.meta.kind !== 'document') continue

    const data = item.data as Record<string, unknown> | undefined
    const title = (data?.title as string) ?? meta.path
    const description = (data?.description as string) ?? ''

    sections.push({ id: item.path, title, titles: [], level: 1, content: description })

    if (!item.nodes?.length) continue

    const titles = [title]
    let previousLevel = 0
    let current = sections[sections.length - 1]!

    for (const node of item.nodes) {
      const tag = getTag(node)
      const level = headingLevel(tag)

      if (level > 0) {
        const sectionTitle = extractText(node).trim()
        if (level === 1) titles.splice(0, titles.length)
        else if (level < previousLevel) titles.splice(level - 1, titles.length - 1)
        else if (level === previousLevel) titles.pop()

        const attrs = getAttrs(node)
        current = {
          id: attrs.id ? `${item.path}#${attrs.id}` : item.path,
          title: sectionTitle,
          titles: [...titles],
          level,
          content: '',
        }
        sections.push(current)
        titles.push(sectionTitle)
        previousLevel = level
      } else {
        const text = extractText(node).trim()
        if (text) current.content = current.content ? `${current.content} ${text}` : text
      }
    }
  }

  return sections
}

function extractText(node: unknown): string {
  if (typeof node === 'string') return node
  if (!Array.isArray(node) || node[0] === null) return ''
  return node.slice(2).map(extractText).filter(Boolean).join('')
}

function getTag(node: unknown): string {
  if (Array.isArray(node) && typeof node[0] === 'string') return node[0]
  return ''
}

function getAttrs(node: unknown): Record<string, unknown> {
  if (Array.isArray(node) && node[1] && typeof node[1] === 'object') {
    return node[1] as Record<string, unknown>
  }
  return {}
}

function headingLevel(tag: string): number {
  const m = tag.match(/^h([1-6])$/)
  return m ? Number(m[1]) : 0
}
