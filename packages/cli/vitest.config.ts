import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { UserConfig } from 'tsdown'
import { defineConfig } from 'vitest/config'
import evlogBuild from '../evlog/tsdown.config'
import signalsBuild from '../signals/tsdown.config'
import telemetryBuild from '../telemetry/tsdown.config'

/*
 * Workspace packages resolve to their source, so the tests never run against a
 * `dist/` built from another branch. Each export maps through the package's own
 * tsdown entries, the same map its build uses.
 */
function packageSources(dir: string, build: UserConfig): [string, string][] {
  const root = new URL(`../${dir}/`, import.meta.url)
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { name: string, exports: Record<string, string | { import: string }> }
  const entries = build.entry as Record<string, string>
  return Object.entries(pkg.exports).flatMap(([subpath, target]) => {
    if (typeof target === 'string') return []
    const output = target.import.replace(/^\.\/dist\//, '').replace(/\.mjs$/, '')
    const source = entries[output]
    if (!source) throw new Error(`${pkg.name}: no tsdown entry builds ${target.import}`)
    return [[pkg.name + subpath.slice(1), fileURLToPath(new URL(source, root))]]
  })
}

const sourcePaths = Object.fromEntries([
  ...packageSources('evlog', evlogBuild as UserConfig),
  ...packageSources('signals', signalsBuild as UserConfig),
  ...packageSources('telemetry', telemetryBuild as UserConfig),
])

export default defineConfig({
  resolve: {
    alias: Object.entries(sourcePaths).map(([specifier, source]) => ({
      find: new RegExp(`^${specifier.replace(/[./]/g, '\\$&')}$`),
      replacement: source,
    })),
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['./test/global-setup.ts'],
    /* For the CLIs a test spawns, which the aliases above cannot reach. */
    provide: { sourcePaths },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      /* About three points under the measured numbers, as in packages/evlog:
         a real drop fails, a refactor that moves a branch does not. */
      thresholds: {
        statements: 86,
        branches: 76,
        functions: 88,
        lines: 87,
      },
    },
  },
})
