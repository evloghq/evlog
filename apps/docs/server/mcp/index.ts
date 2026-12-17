import { defineMcpServer } from 'nitro-mcp-toolkit'
import { posthog } from 'nitro-mcp-toolkit/posthog'
import { posthogClient } from '../utils/posthog'

export default defineMcpServer({
  instructions:
    'Read skill:// resources for evlog patterns and conventions, and evlog:// resources for the docs index, adapter catalog, and log pricing rates. Use lookup-evlog-docs for current v2/v3 docs and estimate-log-cost for log pricing. Never send real secrets or PII to this server.',
  intent: true,
  model: true,
  feedback: true,
  // PostHog MCP Analytics: tool calls with their arguments and results, failures, `tools/list` and `initialize`.
  observers: [
    posthog(posthogClient, {
      flush: true,
      payloads: true,
      serverBuild: process.env.VERCEL_GIT_COMMIT_SHA,
    }),
  ],
})
