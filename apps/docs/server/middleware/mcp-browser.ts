import { defineHandler, getRequestHeader } from 'nuxt/server'

/** The MCP endpoint answers JSON-RPC posts only, so a browser opening it lands on the page that explains how to connect. */
export default defineHandler((event) => {
  if (event.req.method !== 'GET' || event.url.pathname !== '/mcp') return
  if (!getRequestHeader(event, 'accept')?.includes('text/html')) return
  return new Response(null, { status: 302, headers: { location: '/reference/mcp' } })
})
