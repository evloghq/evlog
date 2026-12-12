import { defineMcpTool } from 'nitro-mcp-toolkit'
import { z } from 'zod'
import { auditEvlogProject } from '../../utils/evlog-catalog'

export default defineMcpTool({
  name: 'audit-evlog-project',
  description:
    'Audit package.json deps, Node version, and evlog config for peerDeps, env vars, v3 readiness, and open bugs.',
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: true,
  },
  inputSchema: z.object({
    dependencies: z.record(z.string(), z.string()).describe('package.json dependencies map'),
    nodeVersion: z.string().optional().describe('Node.js version or range'),
    target: z.enum(['v2-latest', 'v3']).default('v3').describe('v2-latest or v3'),
    configSnippet: z.string().optional().describe('evlog config or drain imports'),
    envNames: z.array(z.string()).optional().describe('Env var names only, never values'),
  }).meta({
    examples: [{ dependencies: { evlog: '^2.36.0', effect: '^3.19.0' }, nodeVersion: '>=18', target: 'v3' }],
  }),
  outputSchema: z.object({
    target: z.enum(['v2-latest', 'v3']),
    latestEvlog: z.string(),
    latestBeta: z.string().optional(),
    blockers: z.array(z.string()),
    warnings: z.array(z.string()),
    peerIssues: z.array(z.string()),
    missingEnv: z.array(z.string()),
    relatedIssues: z.array(z.string()),
  }),
  handler: async (input) => {
    const result = await auditEvlogProject(input)
    return {
      target: result.target,
      latestEvlog: result.latestEvlog,
      ...(result.latestBeta ? { latestBeta: result.latestBeta } : {}),
      blockers: result.blockers,
      warnings: result.warnings,
      peerIssues: result.peerIssues.map(p => `${p.pkg}@${p.installed} (requires ${p.required}): ${p.note}`),
      missingEnv: result.missingEnv,
      relatedIssues: result.relatedIssues.map(i => `#${i.number} [${i.state}] ${i.title} — ${i.url}`),
    }
  },
})
