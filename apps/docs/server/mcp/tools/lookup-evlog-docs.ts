import { createError } from 'evlog'
import { defineMcpTool } from 'nitro-mcp-toolkit'
import { withLeadingSlash } from 'ufo'
import { z } from 'zod'
import { versions } from '../../../versions'
import { getProdContent } from '../../utils/content'
import {
  extractMarkdownSections,
  fetchRemoteVersionIndex,
  fetchRemoteVersionPage,
  suggestDocPaths,
} from '../../utils/docs-lookup'
import { extractSearchSnippet, rankDocSections, searchDocSections } from '../../utils/search'
import { getAgentDocument, listAgentPages } from '#agent-discovery'

const LOCAL_VERSION = (versions.find(version => !version.branch && !version.url)?.id ?? 'v2') as 'v2' | 'v3'

export default defineMcpTool({
  name: 'lookup-evlog-docs',
  description:
    'Search evlog v2/v3 docs (BM25) or read a page by path with optional ##/### sections.',
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: z.object({
    query: z.string().optional().describe('Search terms, e.g. "tail sampling"'),
    path: z.string().optional().describe('Page path, e.g. /start/installation'),
    sections: z.array(z.string()).optional().describe('## or ### headings, e.g. ["Install"]'),
    version: z.enum(['v2', 'v3']).default('v2').describe('Docs version'),
    limit: z.number().int().min(1).max(15).default(6).describe('Max results'),
  }).meta({
    examples: [
      { query: 'tail sampling' },
      { path: '/start/installation', sections: ['Install'] },
    ],
  }),
  handler: async ({ query, path, sections, version, limit }, event) => {
    const trimmedPath = path?.trim()
    const trimmedQuery = query?.trim()

    if (!trimmedPath && !trimmedQuery) {
      throw createError({
        status: 400,
        message: 'Provide either query or path',
        fix: 'Pass query (e.g. "tail sampling") to search, or path (e.g. "/start/installation") to read a page.',
      })
    }

    const versionEntry = versions.find(entry => entry.id === version)
    const isRemote = version !== LOCAL_VERSION && Boolean(versionEntry?.url)

    if (trimmedPath) {
      const normalizedPath = withLeadingSlash(trimmedPath.split('#')[0]!).replace(/\/+$/, '') || '/'
      let rawMarkdown: string | undefined

      if (isRemote && versionEntry?.url) {
        const remote = await fetchRemoteVersionPage(versionEntry.url, normalizedPath)
        if (!remote) {
          const { pages } = await fetchRemoteVersionIndex(versionEntry.url).catch(() => ({ pages: [] }))
          const suggestions = suggestDocPaths(normalizedPath, pages)
          throw createError({
            status: 404,
            message: `Page not found in ${version}: ${normalizedPath}`,
            fix: suggestions.length
              ? `Try one of: ${suggestions.join(', ')}.`
              : `Search ${version} docs with lookup-evlog-docs({ query, version: "${version}" }).`,
          })
        }
        rawMarkdown = remote
      } else {
        const document = await getAgentDocument(event, normalizedPath)
        if (!document) {
          const pages = await listAgentPages(event)
          const suggestions = suggestDocPaths(normalizedPath, pages)
          throw createError({
            status: 404,
            message: `Page not found: ${normalizedPath}`,
            fix: suggestions.length
              ? `Did you mean: ${suggestions.join(', ')}? Or read evlog://docs/index.`
              : 'Read evlog://docs/index or search with lookup-evlog-docs({ query }).',
          })
        }
        if ('redirect' in document) {
          throw createError({
            status: 404,
            message: `${normalizedPath} is a section root, not a page`,
            fix: `Read ${document.redirect} instead.`,
          })
        }
        rawMarkdown = document.markdown
      }

      const extracted = extractMarkdownSections(rawMarkdown, sections)
      if (!extracted.matched) {
        const outline = extracted.headings.length
          ? extracted.headings.map(heading => `- ${heading}`).join('\n')
          : '(no ## or ### headings)'
        return [
          `No sections matched [${extracted.unmatched.join(', ')}] on ${normalizedPath} (${version}).`,
          'Available headings:',
          outline,
        ].join('\n')
      }

      if (extracted.unmatched.length) {
        return `Note: unmatched sections skipped (${extracted.unmatched.join(', ')}).\n\n${extracted.markdown}`
      }
      return extracted.markdown
    }

    const hits = isRemote && versionEntry?.url
      ? rankDocSections((await fetchRemoteVersionIndex(versionEntry.url)).sections, trimmedQuery!, limit)
      : await searchDocSections(await getProdContent(), trimmedQuery!, limit)

    if (!hits.length) {
      return isRemote && versionEntry?.url
        ? `No ${version} docs results for "${trimmedQuery}". Browse ${version} pages at ${versionEntry.url}/llms.txt.`
        : `No ${version} docs results for "${trimmedQuery}". Read evlog://docs/index to browse all pages.`
    }

    return hits
      .map((hit) => {
        const crumb = [...hit.titles, hit.title].join(' > ')
        const snippet = extractSearchSnippet(hit.content, trimmedQuery!)
        return `${hit.id}\n${crumb}${snippet ? `\n${snippet}` : ''}`
      })
      .join('\n\n')
  },
})
