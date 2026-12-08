import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import pkg from '../../package.json' with { type: 'json' }

const v3Dir = resolve(__dirname, '../../dist/nitro/v3')
const v3Plugin = resolve(v3Dir, 'plugin.mjs')
const distExists = existsSync(v3Plugin)

if (!distExists) {
  console.warn('[evlog test] Skipping h3 peer isolation: dist/ not found. Run `pnpm --filter evlog run build` first.')
}

// h3 is legitimately imported by the v2 runtime chunks, so it can't be forbidden
// dist-wide. Collect the chunks the v3 entrypoints actually reach (they pull in
// shared root-level chunks via `../../*.mjs`) and forbid h3 only within that set.
function collectV3Chunks(entries: string[]): string[] {
  const seen = new Set<string>()
  const relativeRe = /(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g

  const walk = (file: string): void => {
    if (seen.has(file)) return
    seen.add(file)
    let source: string
    try {
      source = readFileSync(file, 'utf8')
    } catch {
      return
    }
    let match: RegExpExecArray | null
    while ((match = relativeRe.exec(source))) {
      walk(resolve(dirname(file), match[1] ?? match[2]))
    }
  }

  for (const entry of entries) {
    walk(entry)
  }
  return [...seen]
}

describe('optional h3 peer range', () => {
  it('accepts both h3 v1 and h3 v2 as an optional peer', () => {
    expect(pkg.peerDependencies.h3).toBe('^1.15.11 || ^2.0.0')
    expect(pkg.peerDependenciesMeta.h3).toEqual({ optional: true })
  })
})

/**
 * Regression: the v3 plugin reused `extendDeferredDrain` from `nitro/enrich-drain`,
 * which imports `getHeaders` from the optional `h3` peer for the v2 runtime. v3
 * consumers without a direct `h3` dependency hit the stubbed optional peer and
 * failed to build with `"getHeaders" is not exported by "__vite-optional-peer-dep:h3:evlog"`.
 * No chunk in any v3 entrypoint's graph may import `h3`.
 */
describe.skipIf(!distExists)('evlog/nitro/v3 avoids the optional h3 peer', () => {
  it('no chunk reachable from any v3 entrypoint imports h3', () => {
    const entries = readdirSync(v3Dir)
      .filter(file => file.endsWith('.mjs'))
      .map(file => resolve(v3Dir, file))
    const chunks = collectV3Chunks(entries)
    expect(chunks.length).toBeGreaterThan(0)

    const forbidden = [
      'from "h3"',
      'from \'h3\'',
      'import("h3")',
      'import(\'h3\')',
    ]

    for (const file of chunks) {
      const src = readFileSync(file, 'utf8')
      for (const needle of forbidden) {
        expect(src, file).not.toContain(needle)
      }
    }
  })
})
