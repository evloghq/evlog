import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMcpHandler, type McpHandler, type McpSkill } from 'nitro-mcp-toolkit'
import { posthog } from 'nitro-mcp-toolkit/posthog'
import { auditMcpHandler, structuredOf, textOf } from 'nitro-mcp-toolkit/testing'
import {
  extractMarkdownSections,
  fetchRemoteVersionIndex,
  fetchRemoteVersionPage,
  parseLlmsTxtIndex,
  suggestDocPaths,
  type DocPageEntry,
} from '../server/utils/docs-lookup'
import { rankDocSections, type SearchSection } from '../server/utils/search'

const mockFetch = vi.fn()
vi.mock('ofetch', () => ({
  $fetch: (...args: unknown[]) => mockFetch(...args),
}))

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

const [{ default: lookupEvlogDocs }, { default: estimateLogCost }, { default: docsIndexResource }, { default: catalogAdaptersResource }, { default: catalogPricingResource }] = await Promise.all([
  import('../server/mcp/tools/lookup-evlog-docs'),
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
      'Read skill:// resources for evlog patterns and conventions, and evlog:// resources for the docs index, adapter catalog, and log pricing rates. Use lookup-evlog-docs for current v2/v3 docs and estimate-log-cost for log pricing. Never send real secrets or PII to this server.',
    intent: true,
    model: true,
    feedback: true,
    tools: [lookupEvlogDocs, estimateLogCost],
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

describe('evlog.dev MCP strict audit gate', () => {
  afterEach(() => {
    mockFetch.mockReset()
  })

  it('passes auditMcpHandler({ strict: true }) under the 2,000-token catalog budget', async () => {
    const handler = buildTestHandler()
    const report = await auditMcpHandler(handler, {
      strict: true,
      maxCatalogTokens: 2000,
      maxDescriptionLength: 300,
      executeExamples: 'read-only',
    })

    expect(report.issues).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.catalog.estimatedTokens).toBeLessThanOrEqual(2000)
    expect(report.examples.found).toBeGreaterThanOrEqual(3)
    expect(report.examples.failed).toBe(0)
    expect(report.catalog.tools.map(tool => tool.name).sort()).toEqual([
      'estimate-log-cost',
      'lookup-evlog-docs',
      'send-feedback',
    ])
  })

  it('serves every docs tool Evi allows', async () => {
    const connection = readFileSync(resolve(import.meta.dirname, '../../evi/agent/connections/docs.ts'), 'utf8')
    const allowed = /allow: \[([^\]]*)\]/.exec(connection)![1]!.match(/(?<=')[^',\s]+(?=')/g)!

    const { tools } = await rpc<{ tools: Array<{ name: string }> }>(buildTestHandler(), 'tools/list')
    expect(tools.map(tool => tool.name)).toEqual(expect.arrayContaining(allowed))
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
    expect(adapters.destinations.some((d: { id: string }) => d.id === 'loglane')).toBe(true)
    expect(adapters.peerDependencies.effect).toBeTruthy()

    const pricing = JSON.parse(textOf(await rpc(handler, 'resources/read', { uri: 'evlog://catalog/pricing' })))
    expect(pricing.pinoLineBytes).toBe(184)
    expect(pricing.evlogEventBytes).toBe(322)

    const skill = await rpc(handler, 'resources/read', { uri: 'skill://analyze-logs/SKILL.md' })
    expect(textOf(skill)).toContain('name: analyze-logs')
  })
})

describe('evlog.dev MCP tool contracts', () => {
  afterEach(() => {
    mockFetch.mockReset()
  })

  it('lookup-evlog-docs handles BM25 search, h2/h3 extraction, non-silent section mismatch, and fuzzy 404 suggestions', async () => {
    const handler = buildTestHandler()

    const searchRes = await callTool(handler, 'lookup-evlog-docs', { query: 'tail sampling' })
    expect(searchRes.isError).toBeFalsy()
    expect(textOf(searchRes)).toContain('/learn/sampling')

    const h3Res = await callTool(handler, 'lookup-evlog-docs', {
      path: '/start/installation',
      sections: ['Using Agent Skills'],
    })
    const h3Text = textOf(h3Res)
    expect(h3Text).toContain('### Using Agent Skills')
    expect(h3Text).not.toContain('## Type the fields you add')

    const missRes = await callTool(handler, 'lookup-evlog-docs', {
      path: '/start/installation',
      sections: ['NonExistentHeading'],
    })
    const missText = textOf(missRes)
    expect(missText).toContain('No sections matched [NonExistentHeading]')
    expect(missText).toContain('- ## Install')
    expect(missText).not.toContain('pnpm add evlog')

    const notFound = await callTool(handler, 'lookup-evlog-docs', { path: '/getting-started/installation' })
    expect(notFound.isError).toBe(true)
    expect(textOf(notFound)).toContain('/start/installation')

    const empty = await callTool(handler, 'lookup-evlog-docs', {})
    expect(empty.isError).toBe(true)
    expect(textOf(empty)).toContain('Provide either query or path')
  })

  it('lookup-evlog-docs handles remote v3 page reads, search, 0-hit message, and 404 recovery', async () => {
    const handler = buildTestHandler()
    const v3Llms = [
      '## Start',
      '- [Installation](https://v3.evlog.dev/raw/start/installation.md): Install evlog v3 on Node 22+',
      '- [Migration](https://v3.evlog.dev/raw/start/migration.md): Upgrade from evlog v2 to v3',
    ].join('\n')
    const v3Install = [
      '---',
      'title: Installation',
      '---',
      '## Install',
      'pnpm add evlog@beta',
      '## Requirements',
      'Node 22+',
    ].join('\n')

    mockFetch.mockImplementation((url: string) => {
      if (url === 'https://v3.evlog.dev/llms.txt') return Promise.resolve(v3Llms)
      if (url === 'https://v3.evlog.dev/raw/start/installation.md') return Promise.resolve(v3Install)
      const err = new Error('Not Found') as Error & { statusCode: number }
      err.statusCode = 404
      return Promise.reject(err)
    })

    const v3Page = await callTool(handler, 'lookup-evlog-docs', {
      path: '/start/installation',
      sections: ['Install'],
      version: 'v3',
    })
    expect(v3Page.isError).toBeFalsy()
    expect(textOf(v3Page)).toContain('pnpm add evlog@beta')
    expect(textOf(v3Page)).not.toContain('Node 22+')

    const v3Search = await callTool(handler, 'lookup-evlog-docs', {
      query: 'upgrade migration',
      version: 'v3',
    })
    expect(v3Search.isError).toBeFalsy()
    expect(textOf(v3Search)).toContain('/start/migration')

    const v3NoHits = await callTool(handler, 'lookup-evlog-docs', {
      query: 'quantum toaster',
      version: 'v3',
    })
    expect(v3NoHits.isError).toBeFalsy()
    expect(textOf(v3NoHits)).toContain('https://v3.evlog.dev/llms.txt')
    expect(textOf(v3NoHits)).not.toContain('evlog://docs/index')

    const v3NotFound = await callTool(handler, 'lookup-evlog-docs', {
      path: '/getting-started/installation',
      version: 'v3',
    })
    expect(v3NotFound.isError).toBe(true)
    expect(textOf(v3NotFound)).toContain('/start/installation')
  })

  it('estimate-log-cost returns actionable 400 errors on missing rates and computes savings accurately', async () => {
    const handler = buildTestHandler()

    const missingRate = await callTool(handler, 'estimate-log-cost', { requestsPerMonth: 10_000_000 })
    expect(missingRate.isError).toBe(true)
    expect(textOf(missingRate)).toContain('No rate to price against')

    const partialCustomRate = await callTool(handler, 'estimate-log-cost', {
      requestsPerMonth: 10_000_000,
      perGb: 0.5,
    })
    expect(partialCustomRate.isError).toBe(true)
    expect(textOf(partialCustomRate)).toContain('No rate to price against')
    expect(textOf(partialCustomRate)).toContain('Fix:')

    const priced = await callTool(handler, 'estimate-log-cost', {
      requestsPerMonth: 10_000_000,
      linesPerRequest: 4,
      provider: 'datadog',
    })
    const data = structuredOf<{ saved: number, savedPercent: number }>(priced)
    expect(data.saved).toBeGreaterThan(0)
    expect(data.savedPercent).toBeGreaterThan(50)
  })

  it('reports an agent input error to PostHog as a failed call, not an error-tracking exception', async () => {
    const calls: Record<string, unknown>[] = []
    const exceptions: unknown[] = []
    const handler = createMcpHandler({
      name: 'evlog MCP',
      version: '1.0.0',
      tools: [lookupEvlogDocs],
      observers: [
        posthog({
          capture: ({ event, properties }) => {
            if (event === '$mcp_tool_call') calls.push(properties)
          },
          captureException: error => exceptions.push(error),
        }),
      ],
    })

    const empty = await callTool(handler, 'lookup-evlog-docs', {})
    expect(empty.isError).toBe(true)

    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ $mcp_is_error: true, $mcp_error_status: 400 })
    expect(exceptions).toEqual([])
  })
})

describe('pure helper edge cases', () => {
  it('extractMarkdownSections ignores headings inside code fences, deduplicates nested h3, and marks equivalent aliases matched', () => {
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

    const duplicateRequest = extractMarkdownSections(md, ['Install', '## Install'])
    expect(duplicateRequest.matched).toBe(true)
    expect(duplicateRequest.unmatched).toEqual([])
    expect(duplicateRequest.markdown.match(/## Install/g)?.length).toBe(1)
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

  it('suggestDocPaths recovers moved paths', () => {
    expect(suggestDocPaths('/getting-started/installation', fixturePages)[0]).toBe('/start/installation')
  })

  it('remote docs cache reuses entries before 300s and refetches fresh data at 300s', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'))
    try {
      let indexVersion = 1
      let pageVersion = 1
      mockFetch.mockImplementation((url: string) => {
        if (url === 'https://cache-test.evlog.dev/llms.txt') {
          return Promise.resolve(`## Docs\n- [V${indexVersion}](https://cache-test.evlog.dev/raw/start/v${indexVersion}.md): Desc`)
        }
        if (url === 'https://cache-test.evlog.dev/raw/start/page.md') {
          return Promise.resolve(`# Page v${pageVersion}`)
        }
        return Promise.reject(new Error(`Unexpected URL: ${url}`))
      })

      const idx1 = await fetchRemoteVersionIndex('https://cache-test.evlog.dev')
      const page1 = await fetchRemoteVersionPage('https://cache-test.evlog.dev', '/start/page')
      expect(idx1.pages[0]?.route).toBe('/start/v1')
      expect(page1).toBe('# Page v1')

      // Advance 299s: still cached, no new network calls.
      indexVersion = 2
      pageVersion = 2
      vi.advanceTimersByTime(299_000)
      expect((await fetchRemoteVersionIndex('https://cache-test.evlog.dev')).pages[0]?.route).toBe('/start/v1')
      expect(await fetchRemoteVersionPage('https://cache-test.evlog.dev', '/start/page')).toBe('# Page v1')
      expect(mockFetch).toHaveBeenCalledTimes(2)

      // Advance 1s more (300s total): cache expired, fetches fresh values.
      vi.advanceTimersByTime(1_000)
      expect((await fetchRemoteVersionIndex('https://cache-test.evlog.dev')).pages[0]?.route).toBe('/start/v2')
      expect(await fetchRemoteVersionPage('https://cache-test.evlog.dev', '/start/page')).toBe('# Page v2')
      expect(mockFetch).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
      mockFetch.mockReset()
    }
  })
})
