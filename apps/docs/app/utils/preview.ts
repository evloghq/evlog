export interface PagePreviewSection {
  id: string
  text: string
}

export interface PagePreview {
  title: string
  description?: string
  excerpt?: string
  readingMinutes?: number
  sections: PagePreviewSection[]
}

function collectNodeText(node: unknown): string {
  if (typeof node === 'string') return node
  if (!Array.isArray(node)) return ''
  const [tag, , ...children] = node
  if (tag === 'pre' || tag === 'code-group' || tag === 'framework-tabs') return ''
  return children.map(collectNodeText).join('')
}

function extractExcerptAndTime(page: unknown): { excerpt?: string, readingMinutes?: number } {
  const nodes = (page as { nodes?: unknown[] } | undefined)?.nodes
  if (!Array.isArray(nodes) || !nodes.length) return {}

  let excerpt: string | undefined
  let words = 0
  for (const node of nodes) {
    if (!Array.isArray(node)) continue
    const text = collectNodeText(node).replace(/\s+/g, ' ').trim()
    if (!text) continue
    words += text.split(' ').length
    if (!excerpt && node[0] === 'p' && text.length >= 24) {
      excerpt = text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, '')}…` : text
    }
  }
  const readingMinutes = words > 0 ? Math.max(1, Math.round(words / 220)) : undefined
  return { excerpt, readingMinutes }
}

/** Only a link within the active version can share its content client. */
export function localPagePath(href: string | undefined, base: string) {
  if (!href?.startsWith('/') || href.startsWith('//')) return undefined
  const path = href.split(/[?#]/)[0]!.replace(/\/$/, '') || '/'
  if (base) return path.startsWith(`${base}/`) ? path.slice(base.length) : undefined
  if (!/^\/v\d+(?:\/|$)/.test(path)) return path
}

/** Pulls the title, description, first paragraph excerpt, reading time and navigable section anchors out of a fetched docs page. */
export function extractPreview(page: unknown): PagePreview | undefined {
  const data = (page as { data?: { title?: string, description?: string } } | undefined)?.data
  if (!data?.title) return undefined
  const raw = ((page as { meta?: { toc?: { links?: { id?: string, text?: string }[] } } } | undefined)?.meta?.toc?.links ?? [])
  const sections = raw
    .filter((link): link is PagePreviewSection => Boolean(link?.id && link?.text))
    .map(link => ({ id: link.id, text: link.text }))
  const { excerpt, readingMinutes } = extractExcerptAndTime(page)
  return {
    title: data.title,
    description: data.description,
    ...(excerpt && excerpt !== data.description ? { excerpt } : {}),
    ...(readingMinutes ? { readingMinutes } : {}),
    sections,
  }
}

/** Builds a section link for a preview entry, replacing any fragment already on the page href. */
export function previewSectionHref(href: string | undefined, id: string): string {
  const base = (href ?? '').split('#')[0] ?? ''
  return `${base}#${id}`
}
