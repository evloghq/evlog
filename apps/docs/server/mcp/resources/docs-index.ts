import { defineMcpResource } from 'nitro-mcp-toolkit'
import { formatDocsIndex } from '../../utils/docs-lookup'
import { listAgentPages } from '#agent-discovery'

export default defineMcpResource({
  name: 'docs-index',
  title: 'evlog Documentation Index',
  description: 'Section-grouped index of all evlog documentation pages with route, title, and summary.',
  uri: 'evlog://docs/index',
  mimeType: 'text/plain',
  cache: {
    ttlMs: 3_600_000,
    cacheScope: 'public',
  },
  handler: async (_uri, event) => {
    const pages = await listAgentPages(event)
    return formatDocsIndex(pages)
  },
})
