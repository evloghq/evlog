import { resolve } from 'node:path'
import fs from 'comark-content/sources/fs'
import type { LLMsSection } from 'nuxt-llms'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { groupItems, type SidebarItem } from '../app/composables/useDocsSidebar'
import highlighter from '../highlighter'
import { createRuntimeContentInstance } from '../utils/factory'
import { siteUrl } from '../versions'
import { guidedContent } from './content-version'

type Generate = (event: object, options: { sections: LLMsSection[] }, contents: string[]) => Promise<void>
const hooks = { hook: vi.fn<(name: string, generate: Generate) => void>() }
const content = createRuntimeContentInstance({ source: fs(resolve(import.meta.dirname, '../content')) }, highlighter)

beforeAll(async () => {
  await content.init()
  vi.stubGlobal('defineAppConfig', (config: object) => config)
  const { default: appConfig } = await import('../app/app.config')
  vi.stubGlobal('useAppConfig', () => appConfig)
  vi.stubGlobal('getSiteConfig', () => ({ name: 'evlog' }))
  vi.stubGlobal('getProdContent', () => content)
  vi.stubGlobal('defineNitroPlugin', (register: (app: { hooks: typeof hooks }) => void) => register({ hooks }))
  await import('../modules/config/runtime/server/plugins/llms')
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await content.dispose()
})

async function generate(name: string) {
  const sections: LLMsSection[] = [
    { title: 'Documentation Sets', links: [{ title: 'Full docs', href: `${siteUrl}/llms-full.txt` }] },
    { title: 'Developer resources', links: [{ title: 'Docs MCP server', href: `${siteUrl}/reference/mcp` }] },
  ]
  const options = { sections }
  const contents: string[] = []
  for (const [hook, run] of hooks.hook.mock.calls) {
    if (hook === name) await run({}, options, contents)
  }
  expect(contents).toEqual([])
  return options.sections.flatMap(section => section.links?.map(link => link.href) ?? [])
}

it('hands the full-document bridge every page once, even with a same-site resource link', async () => {
  const links = await generate('llms:generate:full')
  // The bridge prepends the landing page and its discovery resources.
  const pages = (await content.list()).filter(item => item.meta.extension === '.md').map(item => item.path)
  expect(['/', ...links].sort()).toEqual(pages.sort())
})

it.runIf(guidedContent)('orders the full document like the sidebar, including catalogues and lifted steps', async () => {
  const { default: { sidebar } } = await import('../app/app.config')
  const nodes = new Map((await content.navigation()).map(node => [node.path.slice(1), node]))
  const paths = (item: SidebarItem): string[] => [item.to, ...item.children.flatMap(paths)]
  const order = sidebar.flatMap(group => groupItems(group, nodes).flatMap(paths))
  expect(await generate('llms:generate:full')).toEqual([...new Set(order)])
})

it('keeps the landing, resource links and page links in the index', async () => {
  const links = await generate('llms:generate')
  expect(links).toEqual(expect.arrayContaining(['/', `${siteUrl}/llms-full.txt`, `${siteUrl}/reference/mcp`, '/start/introduction']))
})
