import { listAgentPages } from '#agent-discovery'

export default defineMcpTool({
  description:
    'List every page of the documentation with its path, title, and description. Use get-page to read a page.',
  handler: async (event) => {
    const pages = await listAgentPages(event)

    return pages
      .map(page =>
        `${page.route} — ${page.title ?? page.route}${page.description ? `: ${page.description}` : ''}${page.section ? ` (${page.section})` : ''}`
      )
      .join('\n')
  },
})
