import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLogger, initLogger } from '../../src/logger'
import nitroV2Plugin from '../../src/nitro/plugin'
import nitroV3Plugin from '../../src/nitro-v3/plugin'
import { resetActiveNitroRuntime } from '../../src/shared/nitroConfigBridge'

describe.each([
  { version: 'v2', plugin: nitroV2Plugin },
  { version: 'v3', plugin: nitroV3Plugin },
])('Nitro $version plugin redaction', ({ plugin }) => {
  afterEach(() => {
    vi.unstubAllEnvs()
    resetActiveNitroRuntime()
    initLogger()
  })

  it.each([
    { mode: 'production', redact: false, expected: 'alice@example.com' },
    { mode: 'production', redact: undefined, expected: 'a***@***.com' },
    { mode: 'development', redact: undefined, expected: 'alice@example.com' },
    { mode: 'development', redact: true, expected: 'a***@***.com' },
    { mode: 'production', redact: { paths: ['email'] }, expected: '[REDACTED]' },
  ])('applies redact: $redact in $mode', async ({ mode, redact, expected }) => {
    vi.stubEnv('NODE_ENV', mode)
    vi.stubEnv('__EVLOG_CONFIG', JSON.stringify({ silent: true, redact }))
    await plugin({ hooks: { hook: vi.fn(), callHook: vi.fn() } } as never)

    const event = createLogger({ email: 'alice@example.com' }).emit()
    expect(event?.email).toBe(expected)
  })
})
