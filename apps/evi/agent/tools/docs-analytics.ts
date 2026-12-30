import { defineDynamic, defineTool } from 'eve/tools'
import { z } from 'zod'
import { docsAnalytics, docsHogQL, docsMetrics, notEvi } from '../lib/docs-analytics'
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
    docs_analytics__query: defineTool({
      description: `Run one read-only HogQL query against the evlog docs and landing PostHog project (EU), for any question the fixed reports do not answer: raw event counts, breakdowns by property, daily series, whether an event arrives at all. Filter on \`properties.$host = 'www.evlog.dev'\` and leave out your own browser sessions with \`${notEvi}\`. Select aggregates (counts, breakdowns, rates), never visitor identifiers, IP addresses, search terms or copied text. Returns \`columns\` and \`rows\` (PostHog caps a query at 100 rows unless it sets LIMIT), or \`rejected\` with PostHog's reason, to correct the query and retry.`,
      inputSchema: z.object({ query: z.string().min(1).describe('A HogQL SELECT, such as SELECT toDate(timestamp) AS day, count() FROM events WHERE event = \'$pageview\' GROUP BY day ORDER BY day') }),
      async execute({ query }, toolCtx) {
        if (!canAccessAdminTools(toolCtx.session.auth.current)) {
          return refusal(eviErrors.TOOL_NOT_AVAILABLE({ tool: 'docs_analytics__query' }))
        }
        return await docsHogQL(query, toolCtx.abortSignal)
      },
    }),
  }
})
