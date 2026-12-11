import { defineMcpServer } from 'nitro-mcp-toolkit'
import { posthog } from 'nitro-mcp-toolkit/posthog'
import { posthogClient } from '../utils/posthog'

export default defineMcpServer({
  // PostHog MCP Analytics: tool calls with their arguments and results, failures, `tools/list` and `initialize`.
  observers: [
    posthog(posthogClient, {
      flush: true,
      payloads: true,
      serverBuild: process.env.VERCEL_GIT_COMMIT_SHA,
    }),
  ],
})
