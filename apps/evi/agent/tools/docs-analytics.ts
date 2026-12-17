import { defineDynamic, defineTool } from 'eve/tools'
import { z } from 'zod'
import { docsAnalytics, docsMetrics } from '../lib/docs-analytics'
import { eviErrors, refusal } from '../lib/errors'
import { canAccessAdminTools } from '../lib/trust'

export default defineDynamic(ctx => {
  if (!canAccessAdminTools(ctx.session.auth.current)) return null
  return {
    docs_analytics__report: defineTool({
      description: 'Compare one evlog docs metric over the last two complete weeks, newest first. Returns ordered session counts per funnel step or search closes by scope and outcome. Read-only, no visitor records.',
      inputSchema: z.object({ metric: z.enum(docsMetrics) }),
      async execute({ metric }, toolCtx) {
        if (!canAccessAdminTools(toolCtx.session.auth.current)) {
          return refusal(eviErrors.TOOL_NOT_AVAILABLE({ tool: 'docs_analytics__report' }))
        }
        return await docsAnalytics(metric, toolCtx.abortSignal)
      },
    }),
  }
})
