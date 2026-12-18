import { beforeEach, describe, expect, it, vi } from 'vitest'

const addImports = vi.fn()
const addPlugin = vi.fn()
const addServerHandler = vi.fn()
const addServerImports = vi.fn()
const addServerPlugin = vi.fn()
const addTypeTemplate = vi.fn()
const addVitePlugin = vi.fn()
const createResolver = vi.fn(() => ({ resolve: (path: string) => path }))
const getNitroVersion = vi.fn()

vi.mock('@nuxt/kit', () => ({
  addImports,
  addPlugin,
  addServerHandler,
  addServerImports,
  addServerPlugin,
  addTypeTemplate,
  addVitePlugin,
  createResolver,
  defineNuxtModule: (definition: { setup: (options: unknown, nuxt: unknown) => unknown }) => definition,
  getNitroVersion,
}))

function makeFakeNuxt() {
  return {
    hook: vi.fn(),
    options: {
      dev: false,
      rootDir: process.cwd(),
      buildDir: process.cwd(),
      runtimeConfig: {
        public: {},
      },
    },
  }
}

async function setupModule(options: Record<string, unknown> = {}) {
  const moduleDefinition = (await import('../../src/nuxt/module')).default as unknown as {
    setup: (options: Record<string, unknown>, nuxt: ReturnType<typeof makeFakeNuxt>) => void
  }
  const nuxt = makeFakeNuxt()
  moduleDefinition.setup(options, nuxt)
  return nuxt
}

async function nitroConfigHook(options: Record<string, unknown> = {}) {
  const nuxt = await setupModule(options)
  const call = nuxt.hook.mock.calls.find(([hookName]) => hookName === 'nitro:config')
  if (!call) throw new Error('the module registers no nitro:config hook')
  return call[1] as (nitroConfig: { errorHandler?: string | string[] }) => void
}

describe('nuxt module nitro version selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers the Nitro v3 error handler and plugin on Nitro 3', async () => {
    getNitroVersion.mockReturnValue(3)
    const hook = await nitroConfigHook()

    const nitroConfig: { errorHandler?: string | string[] } = {}
    hook(nitroConfig)

    expect(nitroConfig.errorHandler).toBe('../nitro/errorHandler')
    expect(addServerPlugin).toHaveBeenCalledWith('../nitro/plugin')
  })

  it('registers Nitro v3 routes and plugins that do not import nitropack or h3 v1 on Nitro 3', async () => {
    getNitroVersion.mockReturnValue(3)
    await setupModule({ transport: { enabled: true }, stream: true })

    expect(addServerHandler.mock.calls.map(([entry]) => entry.handler)).toEqual([
      '../runtime/server/v3/ingest.post',
      '../runtime/server/v3/stream-info.get',
    ])
    expect(addServerPlugin.mock.calls.map(([path]) => path)).toEqual([
      '../nitro/plugin',
      '../runtime/server/v3/public-config',
    ])
  })

  it('registers the Nitro v2 routes and plugins on Nitro 2', async () => {
    getNitroVersion.mockReturnValue(2)
    await setupModule({ transport: { enabled: true }, stream: true })

    expect(addServerHandler.mock.calls.map(([entry]) => entry.handler)).toEqual([
      '../runtime/server/routes/_evlog/ingest.post',
      '../runtime/server/routes/_evlog/stream-info.get',
    ])
    expect(addServerPlugin.mock.calls.map(([path]) => path)).toEqual([
      '../nitro/v2/plugin',
      '../runtime/server/public-config',
    ])
  })

  it('registers the Nitro v2 error handler and plugin on Nitro 2', async () => {
    getNitroVersion.mockReturnValue(2)
    const hook = await nitroConfigHook()

    const nitroConfig: { errorHandler?: string | string[] } = {}
    hook(nitroConfig)

    expect(nitroConfig.errorHandler).toBe('../nitro/v2/errorHandler')
    expect(addServerPlugin).toHaveBeenCalledWith('../nitro/v2/plugin')
  })

  it('leaves the app error handler alone with errorHandler: false and still registers the plugin', async () => {
    getNitroVersion.mockReturnValue(2)
    const hook = await nitroConfigHook({ errorHandler: false })

    const nitroConfig: { errorHandler?: string | string[] } = { errorHandler: '~/error' }
    hook(nitroConfig)

    expect(nitroConfig.errorHandler).toBe('~/error')
    expect(addServerPlugin).toHaveBeenCalledWith('../nitro/v2/plugin')
  })

  it('falls back to the Nitro v2 paths when the Nitro version is undetectable', async () => {
    getNitroVersion.mockReturnValue(undefined)
    const hook = await nitroConfigHook()

    const nitroConfig: { errorHandler?: string | string[] } = {}
    hook(nitroConfig)

    expect(nitroConfig.errorHandler).toBe('../nitro/v2/errorHandler')
    expect(addServerPlugin).toHaveBeenCalledWith('../nitro/v2/plugin')
  })
})
