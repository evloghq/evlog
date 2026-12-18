import { afterEach, describe, expect, it, vi } from 'vitest'
import { EVLOG_FILE_CONFIG_KEY } from '../../src/shared/fileConfig'

const runtimeConfig = { public: { evlog: { enabled: '', pretty: true, minLevel: '' } as Record<string, unknown> } }

vi.mock('nitro', () => ({ definePlugin: (plugin: unknown) => plugin }))
vi.mock('nuxt/server', () => ({ useRuntimeConfig: () => runtimeConfig }))

const { default: plugin } = await import('../../src/runtime/server/v3/public-config') as unknown as {
  default: (nitroApp: { hooks: { hook: (name: string, handler: () => void) => void } }) => void
}

describe('nuxt browser settings from evlog.config.ts on Nitro v3', () => {
  afterEach(() => {
    (globalThis as Record<symbol, unknown>)[Symbol.for(EVLOG_FILE_CONFIG_KEY)] = undefined
  })

  it('fills the keys nuxt.config.ts left unset on each request', () => {
    (globalThis as Record<symbol, unknown>)[Symbol.for(EVLOG_FILE_CONFIG_KEY)] = { enabled: false, pretty: false, minLevel: 'warn' }
    const hook = vi.fn()
    plugin({ hooks: { hook } })

    const request = hook.mock.calls.find(([name]) => name === 'request')?.[1]
    request()

    expect(runtimeConfig.public.evlog).toEqual({ enabled: false, pretty: true, minLevel: 'warn' })
  })
})
