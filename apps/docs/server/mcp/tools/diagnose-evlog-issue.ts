import { createError } from 'evlog'
import { defineMcpTool } from 'nitro-mcp-toolkit'
import { z } from 'zod'
import { diagnoseEvlogIssue } from '../../utils/github-diagnostics'

export default defineMcpTool({
  name: 'diagnose-evlog-issue',
  description:
    'Search live evloghq/evlog GitHub issues, latest stable/v3 beta releases, and runtime traps.',
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: true,
  },
  inputSchema: z.object({
    query: z.string().describe('Error, symptom, or #issue'),
    framework: z.string().optional().describe('Framework, e.g. nuxt'),
    adapter: z.string().optional().describe('Adapter, e.g. fs'),
    state: z.enum(['open', 'closed', 'all']).default('all').describe('Issue state'),
  }).meta({
    examples: [{ query: 'maxFiles', adapter: 'fs' }],
  }),
  outputSchema: z.object({
    releases: z.record(z.string(), z.string()),
    issues: z.array(z.object({
      number: z.number(),
      title: z.string(),
      state: z.string(),
      url: z.string(),
      excerpt: z.string(),
    })),
    traps: z.array(z.string()),
    githubUnavailable: z.boolean().optional(),
  }),
  handler: ({ query, framework, adapter, state }) => {
    const trimmed = query.trim()
    if (!trimmed) {
      throw createError({
        status: 400,
        message: 'Query cannot be empty',
        fix: 'Pass an error message, symptom, or issue number such as "maxFiles" or "#1279".',
      })
    }
    return diagnoseEvlogIssue({ query: trimmed, framework, adapter, state })
  },
})
