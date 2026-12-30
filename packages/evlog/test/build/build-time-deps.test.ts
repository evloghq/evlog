import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import tsdownConfig from '../../tsdown.config'

const distDir = resolve(import.meta.dirname, '../../dist')
const distExists = existsSync(resolve(distDir, 'index.mjs'))

if (!distExists) {
  console.warn('[evlog test] Skipping build-time deps: dist/ not found. Run `pnpm --filter evlog run build` first.')
}

// magic-string and @jridgewell/sourcemap-codec are inlined by tsdown and only belong to build-time entries.
const BUILD_TIME_ENTRIES = new Set(['vite/index', 'nuxt/module'])

const MARKERS = {
  'magic-string': 'class MagicString',
  '@jridgewell/sourcemap-codec': 'function encodeInteger(',
}

function entryKeys(): string[] {
  const { entry } = tsdownConfig
  if (!entry || typeof entry === 'string' || Array.isArray(entry)) {
    throw new TypeError('tsdown.config.ts must declare entry as an object of named entries')
  }
  return Object.keys(entry)
}

function chunkGraph(entryKey: string): string[] {
  const seen = new Set<string>()
  const importRe = /(?:from\s*|import\s*\(?\s*)["'](\.{1,2}\/[^"']+\.mjs)["']/g

  const walk = (abs: string) => {
    if (seen.has(abs)) return
    seen.add(abs)
    const source = readFileSync(abs, 'utf8')
    for (const match of source.matchAll(importRe)) {
      walk(resolve(dirname(abs), match[1]))
    }
  }

  walk(resolve(distDir, `${entryKey}.mjs`))
  return [...seen].map(abs => relative(distDir, abs))
}

function bundledPackages(entryKey: string): Record<string, string[]> {
  const found: Record<string, string[]> = {}
  for (const chunk of chunkGraph(entryKey)) {
    const source = readFileSync(resolve(distDir, chunk), 'utf8')
    for (const [pkg, marker] of Object.entries(MARKERS)) {
      if (source.includes(marker)) (found[pkg] ??= []).push(chunk)
    }
  }
  return found
}

describe.skipIf(!distExists)('build-time dependencies in dist', () => {
  it('evlog/vite bundles magic-string and its sourcemap codec', () => {
    expect(Object.keys(bundledPackages('vite/index')).sort()).toEqual(Object.keys(MARKERS).sort())
  })

  it('no runtime entry reaches a chunk with magic-string or its sourcemap codec', () => {
    const leaks: Record<string, Record<string, string[]>> = {}
    for (const key of entryKeys()) {
      if (BUILD_TIME_ENTRIES.has(key)) continue
      const found = bundledPackages(key)
      if (Object.keys(found).length > 0) leaks[key] = found
    }
    expect(leaks).toEqual({})
  })
})
