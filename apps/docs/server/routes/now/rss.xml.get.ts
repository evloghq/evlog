import { nowPosts } from '../../../app/utils/now'

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const escape = (text: string) => text.replace(/[&<>"]/g, character => entities[character]!)

export default defineEventHandler(async (event) => {
  const { url } = getSiteConfig(event)
  const content = await getProdContent()
  const page = await content.get('/now')
  const items = nowPosts(await content.navigation()).map(post => `
    <item>
      <title>${escape(post.title)}</title>
      <link>${url}${post.path}</link>
      <guid>${url}${post.path}</guid>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <description>${escape(post.description)}</description>
    </item>`)

  setResponseHeader(event, 'content-type', 'application/rss+xml; charset=utf-8')
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>evlog now</title>
    <link>${url}/now</link>
    <atom:link href="${url}/now/rss.xml" rel="self" type="application/rss+xml"/>
    <description>${escape(page?.data.description ?? '')}</description>
    <language>en</language>${items.join('')}
  </channel>
</rss>
`
})
