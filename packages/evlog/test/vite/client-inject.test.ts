import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, createServer } from 'vite'
import type { HtmlTagDescriptor, InlineConfig, Plugin } from 'vite'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defined } from '../helpers/defined'
import { getFetchCall, getFetchJson, mockFetch } from '../helpers/fetch'
import { callConfigResolved, getPluginHook } from '../helpers/vite'
import { createClientInjectPlugin } from '../../src/vite/client-inject'
import evlog from '../../src/vite/index'

const page = '<html><head><script type="module" src="/main.js"></script></head></html>'

async function createApp() {
  const root = await mkdtemp(join(tmpdir(), 'evlog-vite-client-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'index.html'), page)
  await writeFile(join(root, 'main.js'), `import { log } from 'evlog/client'
log.info({ action: 'checkout_opened' })`)

  return {
    root,
    configFile: false,
    logLevel: 'silent',
    resolve: { alias: { 'evlog/client': join(import.meta.dirname, '../../src/client.ts') } },
    plugins: evlog({
      client: { service: 'web', console: false, transport: { enabled: true, endpoint: '/api/logs' } },
    }),
  } satisfies InlineConfig
}

async function runTransformIndexHtml(
  plugin: Plugin,
  command: 'serve' | 'build' = 'serve',
): Promise<HtmlTagDescriptor[]> {
  await callConfigResolved(plugin, { command })
  type TransformIndexHtmlHook = () => HtmlTagDescriptor | HtmlTagDescriptor[] | null | undefined
  const tags = getPluginHook<TransformIndexHtmlHook>(plugin, 'transformIndexHtml')()
  return defined(Array.isArray(tags) ? tags : tags ? [tags] : undefined, 'transformIndexHtml tags')
}

describe('vite client-inject plugin', () => {
  it('posts the first app log through the configured transport in a Vite build', async () => {
    const config = await createApp()
    await build({ ...config, build: { modulePreload: false } })
    const dist = join(config.root, 'dist')
    const html = await readFile(join(dist, 'index.html'), 'utf8')
    expect(html).not.toContain('evlog/client')
    const entry = defined(html.match(/<script[^>]+src="([^"]+)"/)?.[1], 'built entry')

    const fetch = mockFetch()
    vi.stubGlobal('window', {})
    vi.stubGlobal('document', {})
    onTestFinished(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })
    await import(pathToFileURL(join(dist, entry)).href)

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(getFetchCall(fetch)).toMatchObject({ url: '/api/logs', init: { method: 'POST' } })
    expect(getFetchJson(fetch)).toMatchObject({ service: 'web', action: 'checkout_opened' })
  })

  it('resolves the same client module before the app in Vite dev', async () => {
    const server = await createServer({
      ...await createApp(),
      server: { middlewareMode: true, hmr: false, watch: null, preTransformRequests: false },
      optimizeDeps: { noDiscovery: true },
    })
    onTestFinished(() => server.close())
    const html = await server.transformIndexHtml('/index.html', page)
    expect(html).not.toContain('evlog/client')
    const src = defined(html.match(/src="([^"]*html-proxy[^"]*)"/)?.[1], 'client initializer')
    expect(html.indexOf(src)).toBeLessThan(html.indexOf('/main.js'))

    const init = await server.transformRequest(src.replaceAll('&amp;', '&'))
    const app = await server.transformRequest('/main.js')
    const clientUrl = defined(app?.code.match(/from ["'](\/[^"']+)["']/)?.[1], 'resolved client URL')
    expect(init?.code).toContain(clientUrl)
  })

  it('injects script tag with initLog call', async () => {
    const plugin = createClientInjectPlugin({ service: 'my-app' })
    const result = await runTransformIndexHtml(plugin)
    expect(result).toHaveLength(1)
    expect(result[0].tag).toBe('script')
    expect(result[0].attrs?.type).toBe('module')
    expect(result[0].children).toContain('initLog')
    expect(result[0].children).toContain('my-app')
    expect(result[0].injectTo).toBe('head-prepend')
  })

  it('includes transport config', async () => {
    const plugin = createClientInjectPlugin({
      transport: { enabled: true, endpoint: '/api/logs' },
    })
    const result = await runTransformIndexHtml(plugin)
    expect(result[0].children).toContain('/api/logs')
  })

  it('defaults service to client', async () => {
    const plugin = createClientInjectPlugin({})
    const result = await runTransformIndexHtml(plugin)
    expect(result[0].children).toContain('client')
  })

  it('sets pretty based on dev mode', async () => {
    const plugin = createClientInjectPlugin({})

    const devResult = await runTransformIndexHtml(plugin, 'serve')
    expect(devResult[0].children).toContain('"pretty":true')

    const buildResult = await runTransformIndexHtml(plugin, 'build')
    expect(buildResult[0].children).toContain('"pretty":false')
  })

  it('imports from evlog/client', async () => {
    const plugin = createClientInjectPlugin({ service: 'test' })
    const result = await runTransformIndexHtml(plugin)
    expect(result[0].children).toContain('from\'evlog/client\'')
  })

  it('includes console: false in config when set', async () => {
    const plugin = createClientInjectPlugin({ console: false })
    const result = await runTransformIndexHtml(plugin)
    expect(result[0].children).toContain('"console":false')
  })

  it('omits console from config when not set', async () => {
    const plugin = createClientInjectPlugin({})
    const result = await runTransformIndexHtml(plugin)
    expect(result[0].children).not.toContain('"console"')
  })

  it('omits transport when not configured', async () => {
    const plugin = createClientInjectPlugin({ service: 'app' })
    const result = await runTransformIndexHtml(plugin)
    expect(result[0].children).not.toContain('transport')
  })
})
