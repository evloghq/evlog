import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bench, describe } from 'vitest'
import { evlogConfigPluginSource, findEvlogConfigFile } from '../../src/shared/configPlugin'
import type { EvlogConfig } from '../../src/shared/define'
import { EVLOG_FILE_CONFIG_KEY, evlogFileConfigPlugins, withEvlogFileConfig } from '../../src/shared/fileConfig'

function workspace(withConfig: boolean): string {
  const root = mkdtempSync(join(tmpdir(), 'evlog-config-bench-'))
  writeFileSync(join(root, 'package.json'), '{}')
  writeFileSync(join(root, 'pnpm-workspace.yaml'), '')
  const app = join(root, 'apps', 'web')
  mkdirSync(app, { recursive: true })
  writeFileSync(join(app, 'package.json'), '{}')
  if (withConfig) writeFileSync(join(root, 'evlog.config.ts'), 'export default {}')
  return app
}

const appWithoutConfig = workspace(false)
const appWithConfig = workspace(true)

const FILE_CONFIG: EvlogConfig = {
  service: 'checkout',
  sampling: { rates: { info: 10 } },
  drain: () => {},
  enrich: () => {},
}

const slot = globalThis as Record<symbol, EvlogConfig | undefined>

describe('evlog.config lookup (build time)', () => {
  bench('no config file in the workspace', () => {
    findEvlogConfigFile(appWithoutConfig)
  })

  bench('config file at the workspace root', () => {
    findEvlogConfigFile(appWithConfig)
  })

  bench('generate the Nitro config plugin', () => {
    evlogConfigPluginSource(findEvlogConfigFile(appWithConfig))
  })
})

describe('evlog.config layering (server start)', () => {
  bench('no config file', () => {
    slot[Symbol.for(EVLOG_FILE_CONFIG_KEY)] = undefined
    withEvlogFileConfig({ enabled: true })
    evlogFileConfigPlugins()
  })

  bench('config file over module options', () => {
    slot[Symbol.for(EVLOG_FILE_CONFIG_KEY)] = FILE_CONFIG
    withEvlogFileConfig({ enabled: true, env: { service: 'api' } })
    evlogFileConfigPlugins()
  })
})
