import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMcpHandler, type McpHandler, type McpSkill } from 'nitro-mcp-toolkit'
import { auditMcpHandler, structuredOf, textOf } from 'nitro-mcp-toolkit/testing'
import { extractMarkdownSections, parseLlmsTxtIndex, suggestDocPaths, type DocPageEntry } from '../server/utils/docs-lookup'
import { satisfiesSemverRange } from '../server/utils/evlog-catalog'
import {
  cleanIssueExcerpt,
  setGithubDiagnosticsLoader,
  type GithubDiagnosticsData,
} from '../server/utils/github-diagnostics'
import { rankDocSections, type SearchSection } from '../server/utils/search'

const contentDir = resolve(import.meta.dirname, '../content')
const skillsDir = resolve(import.meta.dirname, '../../../skills')

function stripOrderPrefix(segment: string): string {
  return segment.replace(/^\d+\./, '')
}

function collectFixtureDocs(dir: string, base = ''): Array<{ route: string, file: string, raw: string, title: string, description: string, section: string }> {
  const entries: Array<{ route: string, file: string, raw: string, title: string, description: string, section: string }> = []
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      entries.push(...collectFixtureDocs(full, `${base}/${stripOrderPrefix(name)}`))
      continue
    }
    if (!name.endsWith('.md')) continue
    const stem = stripOrderPrefix(name.replace(/\.md$/, ''))
    const route = stem === 'index' ? (base || '/') : `${base}/${stem}`
    const raw = readFileSync(full, 'utf8')
    const title = /^title:\s*"?([^"\r\n]+)"?/m.exec(raw)?.[1]?.trim() ?? route
    const description = /^description:\s*"?([^"\r\n]+)"?/m.exec(raw)?.[1]?.trim() ?? ''
    const section = route.split('/').filter(Boolean)[0] ?? 'Docs'
    entries.push({ route, file: full, raw, title, description, section })
  }
  return entries
}

const fixtureDocs = collectFixtureDocs(contentDir)
const fixturePages: DocPageEntry[] = fixtureDocs.map(({ route, title, description, section }) => ({
  route,
  title,
  description,
  section,
}))
const fixtureByRoute = new Map(fixtureDocs.map(doc => [doc.route, doc]))
const fixtureSections: SearchSection[] = fixtureDocs.map(doc => ({
  id: doc.route,
  title: doc.title,
  titles: [doc.section],
  level: 1,
  content: `${doc.description} ${doc.raw.slice(0, 1500)}`,
}))

vi.mock('#agent-discovery', () => ({
  listAgentPages: () => Promise.resolve(fixturePages),
  getAgentDocument: (_event: unknown, route: string) => {
    const doc = fixtureByRoute.get(route)
    if (!doc) return Promise.resolve(null)
    return Promise.resolve({ markdown: doc.raw, title: doc.title, description: doc.description })
  },
}))

vi.mock('../server/utils/content', () => ({
  getProdContent: () => Promise.resolve({
    cache: {
      get: () => Promise.resolve(fixtureSections),
      set: () => Promise.resolve(),
      invalidate: () => Promise.resolve(),
    },
  }),
}))

function loadRepoSkills(root: string): McpSkill[] {
  const skills: McpSkill[] = []
  for (const name of readdirSync(root).sort()) {
    const dir = join(root, name)
    if (!statSync(dir).isDirectory()) continue
    const files: Record<string, string> = {}
    const walk = (current: string) => {
      for (const entry of readdirSync(current)) {
        const full = join(current, entry)
        if (statSync(full).isDirectory()) {
          walk(full)
        } else {
          files[relative(dir, full).replace(/\\/g, '/')] = readFileSync(full, 'utf8')
        }
      }
    }
    walk(dir)
    if (files['SKILL.md']) {
      skills.push({ path: name, files })
    }
  }
  return skills
}

const fixtureGithubData: GithubDiagnosticsData = {
  releases: {
    evlog: 'evlog@2.40.1',
    evlogBeta: 'evlog@3.0.0-beta.5',
    cli: '@evlog/cli@0.13.1',
    cliBeta: '@evlog/cli@1.0.0-beta.4',
  },
  issues: [
    {
      number: 1279,
      title: 'fs drain: maxFiles does not prune rotated files when maxSizePerFile is set',
      state: 'open',
      labels: ['bug', 'adapter:fs'],
      url: 'https://github.com/evloghq/evlog/issues/1279',
      updatedAt: '2026-12-10T10:00:00Z',
      excerpt: 'When createFsDrain is configured with both maxFiles and maxSizePerFile, rotated files named with sequence suffixes accumulate past maxFiles because pruning only counts daily base files. Workaround: omit maxSizePerFile or prune via logrotate until fixed.',
    },
    {
      number: 1275,
      title: 'cli: evlog init fails to detect SvelteKit hooks.server.ts in monorepos',
      state: 'open',
      labels: ['bug', 'cli', 'sveltekit'],
      url: 'https://github.com/evloghq/evlog/issues/1275',
      updatedAt: '2026-12-09T10:00:00Z',
      excerpt: 'Running npx evlog init inside a SvelteKit workspace package does not locate hooks.server.ts when src/ lives under a nested app directory.',
    },
    {
      number: 1049,
      title: 'feat(elysia): Elysia 2.x compatibility tracking',
      state: 'open',
      labels: ['enhancement', 'elysia'],
      url: 'https://github.com/evloghq/evlog/issues/1049',
      updatedAt: '2026-12-08T10:00:00Z',
      excerpt: 'Tracking issue for Elysia 2.x lifecycle and context typing changes in evlog/elysia.',
    },
    {
      number: 1158,
      title: 'evlog 3.0 release tracker',
      state: 'open',
      labels: ['v3'],
      url: 'https://github.com/evloghq/evlog/issues/1158',
      updatedAt: '2026-12-11T09:00:00Z',
      excerpt: 'Planned GA date: January 18, 2027. Tracks removals of evlog/browser, credential aliases, PostHog events drain, Node 22 floor, and compact OTLP defaults.',
    },
  ],
}

const [{ default: lookupEvlogDocs }, { default: auditEvlogProject }, { default: diagnoseEvlogIssue }, { default: estimateLogCost }, { default: docsIndexResource }, { default: catalogAdaptersResource }, { default: catalogPricingResource }] = await Promise.all([
  import('../server/mcp/tools/lookup-evlog-docs'),
  import('../server/mcp/tools/audit-evlog-project'),
  import('../server/mcp/tools/diagnose-evlog-issue'),
  import('../server/mcp/tools/estimate-log-cost'),
  import('../server/mcp/resources/docs-index'),
  import('../server/mcp/resources/catalog-adapters'),
  import('../server/mcp/resources/catalog-pricing'),
])

function buildTestHandler() {
  return createMcpHandler({
    name: 'evlog MCP',
    version: '1.0.0',
    instructions:
      'Read skill:// resources for evlog patterns and conventions. Use lookup-evlog-docs for current v2/v3 docs, audit-evlog-project for peerDependencies and v3 readiness, diagnose-evlog-issue for live GitHub issues and releases, and estimate-log-cost for log pricing. Never send real secrets or PII to this server.',
    intent: true,
    model: true,
    feedback: true,
    tools: [lookupEvlogDocs, auditEvlogProject, diagnoseEvlogIssue, estimateLogCost],
    resources: [docsIndexResource, catalogAdaptersResource, catalogPricingResource],
    skills: loadRepoSkills(skillsDir),
  })
}

let rpcId = 1

async function rpc<T = Record<string, unknown>>(handler: McpHandler, method: string, params?: Record<string, unknown>): Promise<T> {
  const response = await handler.fetch(new Request('http://localhost/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Mcp-Protocol-Version': '2026-07-28',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, ...(params ? { params } : {}) }),
  }))
  const body = await response.json() as { result?: T, error?: { code: number, message: string } }
  if (body.error) {
    throw new Error(`JSON-RPC error ${body.error.code}: ${body.error.message}`)
  }
  return body.result as T
}

function callTool(handler: McpHandler, name: string, args: Record<string, unknown>) {
  return rpc<{ content?: Array<{ type: 'text', text: string }>, structuredContent?: unknown, isError?: boolean }>(
    handler,
    'tools/call',
    { name, arguments: args },
  )
}

describe('evlog.dev MCP v2 strict audit gate', () => {
  beforeEach(() => {
    setGithubDiagnosticsLoader(() => Promise.resolve(fixtureGithubData))
  })

  afterEach(() => {
    setGithubDiagnosticsLoader(undefined)
  })

  it('passes auditMcpHandler({ strict: true }) under the 2,000-token catalog budget', async () => {
    const handler = buildTestHandler()
    const report = await auditMcpHandler(handler, {
      strict: true,
      maxCatalogTokens: 2000,
      maxDescriptionLength: 300,
      executeExamples: 'read-only',
    })

    if (!report.ok) {
      console.log('Catalog breakdown:', JSON.stringify(report.catalog, null, 2))
    }

    expect(report.issues).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.catalog.estimatedTokens).toBeLessThanOrEqual(2000)
    expect(report.examples.found).toBeGreaterThanOrEqual(5)
    expect(report.examples.failed).toBe(0)
    expect(report.catalog.tools.map(tool => tool.name).sort()).toEqual([
      'audit-evlog-project',
      'diagnose-evlog-issue',
      'estimate-log-cost',
      'lookup-evlog-docs',
      'send-feedback',
    ])
  })

  it('serves cached evlog:// resources and SEP-2640 skill:// skills', async () => {
    const handler = buildTestHandler()

    const { resources } = await rpc<{ resources: Array<{ uri: string }> }>(handler, 'resources/list')
    const uris = resources.map(resource => resource.uri)
    expect(uris).toContain('evlog://docs/index')
    expect(uris).toContain('evlog://catalog/adapters')
    expect(uris).toContain('evlog://catalog/pricing')
    expect(uris).toContain('skill://review-logging-patterns/SKILL.md')
    expect(uris).toContain('skill://build-audit-logs/SKILL.md')
    expect(uris).toContain('skill://analyze-logs/SKILL.md')

    const docsIndex = await rpc(handler, 'resources/read', { uri: 'evlog://docs/index' })
    expect(textOf(docsIndex)).toContain('/start/installation')

    const adapters = JSON.parse(textOf(await rpc(handler, 'resources/read', { uri: 'evlog://catalog/adapters' })))
    expect(adapters.destinations.some((d: { id: string }) => d.id === 'polylane')).toBe(true)
    expect(adapters.peerDependencies.effect).toBeTruthy()

    const pricing = JSON.parse(textOf(await rpc(handler, 'resources/read', { uri: 'evlog://catalog/pricing' })))
    expect(pricing.pinoLineBytes).toBe(184)
    expect(pricing.evlogEventBytes).toBe(322)

    const skill = await rpc(handler, 'resources/read', { uri: 'skill://analyze-logs/SKILL.md' })
    expect(textOf(skill)).toContain('name: analyze-logs')
  })
})

describe('evlog.dev MCP v2 tool contracts', () => {
  beforeEach(() => {
    setGithubDiagnosticsLoader(() => Promise.resolve(fixtureGithubData))
  })

  afterEach(() => {
    setGithubDiagnosticsLoader(undefined)
  })

  it('lookup-evlog-docs handles BM25 search, h2/h3 extraction, non-silent section mismatch, and fuzzy 404 suggestions', async () => {
    const handler = buildTestHandler()

    // Search mode
    const searchRes = await callTool(handler, 'lookup-evlog-docs', { query: 'tail sampling' })
    expect(searchRes.isError).toBeFalsy()
    expect(textOf(searchRes)).toContain('/learn/sampling')

    // h3 section extraction (Using Agent Skills under /start/installation)
    const h3Res = await callTool(handler, 'lookup-evlog-docs', {
      path: '/start/installation',
      sections: ['Using Agent Skills'],
    })
    const h3Text = textOf(h3Res)
    expect(h3Text).toContain('### Using Agent Skills')
    expect(h3Text).not.toContain('## Type the fields you add')

    // Non-silent section mismatch returns headings without dumping full page
    const missRes = await callTool(handler, 'lookup-evlog-docs', {
      path: '/start/installation',
      sections: ['NonExistentHeading'],
    })
    const missText = textOf(missRes)
    expect(missText).toContain('No sections matched [NonExistentHeading]')
    expect(missText).toContain('- ## Install')
    expect(missText).not.toContain('pnpm add evlog')

    // Fuzzy 404 recovery suggests /start/installation for /getting-started/installation
    const notFound = await callTool(handler, 'lookup-evlog-docs', { path: '/getting-started/installation' })
    expect(notFound.isError).toBe(true)
    expect(textOf(notFound)).toContain('/start/installation')

    // Empty input returns actionable 400 error
    const empty = await callTool(handler, 'lookup-evlog-docs', {})
    expect(empty.isError).toBe(true)
    expect(textOf(empty)).toContain('Provide either query or path')
  })

  it('audit-evlog-project checks peerDeps, separates v2 warnings from v3 blockers, handles inline/optional env vars, and links live issues', async () => {
    const handler = buildTestHandler()

    const configSnippet = `
      import { createAxiomDrain } from 'evlog/axiom'
      import { createPostHogDrain } from 'evlog/posthog'
      import { createFsDrain } from 'evlog/fs'
      import { createBrowserDrain } from 'evlog/browser'
      const a = createAxiomDrain({ dataset: 'prod' })
      const p = createPostHogDrain({})
      const f = createFsDrain({ maxFiles: 7, maxSizePerFile: '10mb' })
    `

    const v3Res = await callTool(handler, 'audit-evlog-project', {
      dependencies: {
        evlog: '^2.36.0',
        ai: '^5.0.0',
        effect: '^3.19.0',
        nitro: '3.0.260311-beta',
        elysia: '^2.0.0',
        h3: '^2.0.0',
        vite: '^8.0.0',
      },
      nodeVersion: '>=18.0.0',
      target: 'v3',
      configSnippet,
    })

    const v3 = structuredOf<{
      latestEvlog: string
      latestBeta: string
      blockers: string[]
      warnings: string[]
      peerIssues: string[]
      missingEnv: string[]
      relatedIssues: string[]
    }>(v3Res)

    expect(v3.latestEvlog).toBe('2.40.1')
    expect(v3.latestBeta).toBe('3.0.0-beta.5')
    expect(v3.peerIssues.some(p => p.startsWith('ai@'))).toBe(true)
    expect(v3.peerIssues.some(p => p.startsWith('effect@'))).toBe(true)
    expect(v3.peerIssues).toHaveLength(2)
    expect(v3.blockers.some(b => b.includes('Node.js'))).toBe(true)
    expect(v3.blockers.some(b => b.includes('evlog/browser'))).toBe(true)
    expect(v3.warnings.some(w => w.includes('recordShape'))).toBe(true)
    expect(v3.warnings.some(w => w.includes('#1279'))).toBe(true)
    // Inline `dataset: 'prod'` must NOT flag AXIOM_DATASET; optional POSTHOG_HOST must NOT be flagged.
    expect(v3.missingEnv).toContain('AXIOM_API_KEY')
    expect(v3.missingEnv).toContain('POSTHOG_API_KEY')
    expect(v3.missingEnv).not.toContain('AXIOM_DATASET')
    expect(v3.missingEnv).not.toContain('POSTHOG_HOST')
    expect(v3.relatedIssues.some(i => i.startsWith('#1049 '))).toBe(true)
    expect(v3.relatedIssues.some(i => i.startsWith('#1279 '))).toBe(true)

    // On target: 'v2-latest', evlog/browser is a deprecation warning, NOT a blocker.
    const v2Res = await callTool(handler, 'audit-evlog-project', {
      dependencies: { evlog: '^2.40.1' },
      nodeVersion: '>=18.0.0',
      target: 'v2-latest',
      configSnippet: `import { createBrowserDrain } from 'evlog/browser'`,
    })
    const v2 = structuredOf<{ blockers: string[], warnings: string[] }>(v2Res)
    expect(v2.blockers).toEqual([])
    expect(v2.warnings.some(w => w.includes('evlog/browser'))).toBe(true)
  })

  it('diagnose-evlog-issue returns stable + beta releases, 500-char excerpts, exact issue lookups, and filters noise', async () => {
    const handler = buildTestHandler()

    const exact = await callTool(handler, 'diagnose-evlog-issue', { query: '#1279' })
    const exactData = structuredOf<{
      releases: { evlog: string, evlogBeta?: string, cli?: string, cliBeta?: string }
      issues: Array<{ number: number, excerpt: string }>
      traps: string[]
    }>(exact)

    expect(exactData.releases.evlog).toBe('evlog@2.40.1')
    expect(exactData.releases.evlogBeta).toBe('evlog@3.0.0-beta.5')
    expect(exactData.releases.cli).toBe('@evlog/cli@0.13.1')
    expect(exactData.releases.cliBeta).toBe('@evlog/cli@1.0.0-beta.4')
    expect(exactData.issues).toHaveLength(1)
    expect(exactData.issues[0]!.number).toBe(1279)
    expect(exactData.issues[0]!.excerpt).toContain('Workaround: omit maxSizePerFile')

    // Unrelated query returns 0 issues instead of padding with noise
    const noise = await callTool(handler, 'diagnose-evlog-issue', {
      query: 'completely unrelated quantum toaster',
    })
    const noiseData = structuredOf<{ issues: unknown[] }>(noise)
    expect(noiseData.issues).toEqual([])

    // Blank query returns actionable 400 error
    const blank = await callTool(handler, 'diagnose-evlog-issue', { query: '   ' })
    expect(blank.isError).toBe(true)
    expect(textOf(blank)).toContain('Query cannot be empty')
  })

  it('estimate-log-cost returns actionable 400 errors on missing rates and computes savings accurately', async () => {
    const handler = buildTestHandler()

    const missingRate = await callTool(handler, 'estimate-log-cost', { requestsPerMonth: 10_000_000 })
    expect(missingRate.isError).toBe(true)
    expect(textOf(missingRate)).toContain('No rate to price against')

    const priced = await callTool(handler, 'estimate-log-cost', {
      requestsPerMonth: 10_000_000,
      linesPerRequest: 4,
      provider: 'datadog',
    })
    const data = structuredOf<{ saved: number, savedPercent: number }>(priced)
    expect(data.saved).toBeGreaterThan(0)
    expect(data.savedPercent).toBeGreaterThan(50)
  })
})

describe('pure helper edge cases', () => {
  it('extractMarkdownSections ignores headings inside code fences and deduplicates nested h3 under matched h2', () => {
    const md = [
      '---',
      'title: "Demo"',
      '---',
      '## Install',
      '```bash',
      '## not a real heading',
      '```',
      '### pnpm',
      'pnpm add evlog',
      '## Next',
      'Done',
    ].join('\n')

    const both = extractMarkdownSections(md, ['Install', 'pnpm'])
    expect(both.matched).toBe(true)
    expect(both.headings).toEqual(['## Install', '### pnpm', '## Next'])
    expect(both.markdown.match(/pnpm add evlog/g)?.length).toBe(1)
  })

  it('satisfiesSemverRange evaluates caret, tilde, OR branches, and prereleases accurately', () => {
    expect(satisfiesSemverRange('3.0.260311-beta', '>=3.0.260311-beta <4.0.0-0')).toBe(true)
    expect(satisfiesSemverRange('^3.19.0', '^4.1.2')).toBe(false)
    expect(satisfiesSemverRange('^2.0.0', '^1.15.11 || ^2.0.0')).toBe(true)
    expect(satisfiesSemverRange('^8.0.0', '^7.0.0 || ^8.0.0')).toBe(true)
    expect(satisfiesSemverRange('>=18.0.0', '>=22.0.0')).toBe(false)
    expect(satisfiesSemverRange('workspace:*', '>=2.0.0')).toBeNull()
  })

  it('parseLlmsTxtIndex parses remote /raw/*.md links and rankDocSections scores exact phrase matches first', () => {
    const llms = [
      '## Learn',
      '- [Sampling](https://v3.evlog.dev/raw/learn/sampling.md): Head and tail sampling for wide events',
      '- [Redaction](https://v3.evlog.dev/raw/learn/redaction.md): Mask PII before draining',
    ].join('\n')

    const parsed = parseLlmsTxtIndex(llms)
    expect(parsed.pages.map(p => p.route)).toEqual(['/learn/sampling', '/learn/redaction'])
    const ranked = rankDocSections(parsed.sections, 'tail sampling')
    expect(ranked[0]?.id).toBe('/learn/sampling')
  })

  it('suggestDocPaths recovers moved paths and cleanIssueExcerpt preserves up to 500 chars', () => {
    expect(suggestDocPaths('/getting-started/installation', fixturePages)[0]).toBe('/start/installation')
    const longBody = 'a'.repeat(600)
    expect(cleanIssueExcerpt(longBody).length).toBe(500)
  })
})
