export interface PagePreviewSection {
  id: string
  text: string
}

export interface PagePreview {
  title: string
  description?: string
  sections: PagePreviewSection[]
}

/** Pulls the title, description and navigable section anchors out of a fetched docs page. */
export function extractPreview(page: unknown): PagePreview | undefined {
  const data = (page as { data?: { title?: string, description?: string } } | undefined)?.data
  if (!data?.title) return undefined
  const raw = ((page as { meta?: { toc?: { links?: { id?: string, text?: string }[] } } } | undefined)?.meta?.toc?.links ?? [])
  const sections = raw
    .filter((link): link is PagePreviewSection => Boolean(link?.id && link?.text))
    .map(link => ({ id: link.id, text: link.text }))
  return { title: data.title, description: data.description, sections }
}

/** Builds a section link for a preview entry, replacing any fragment already on the page href. */
export function previewSectionHref(href: string | undefined, id: string): string {
  const base = (href ?? '').split('#')[0] ?? ''
  return `${base}#${id}`
}
