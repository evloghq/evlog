/**
 * Generate a human-readable markdown report from benchmark baseline JSON files.
 *
 * Usage:
 *   tsx bench/scripts/report.ts
 *
 * Reads from bench/baseline/{bench,bundled-size,comparison,size}.json and the
 * latest core run in bench/history/core/ for its machine.
 * Writes to bench/RESULTS.md
 */

import { readFile, writeFile } from 'node:fs/promises'
import type { CoreRun } from './history'
import { readRuns } from './history'
import { formatBytes, formatHz, formatNs } from './format'

// --- Types ---

interface BenchmarkEntry {
  name: string
  rank: number
  hz: number
  mean: number
  p75: number
  p99: number
  p995: number
  p999: number
  rme: number
  sampleCount: number
}

interface BenchGroup {
  fullName: string
  benchmarks: BenchmarkEntry[]
}

interface BenchFile {
  filepath: string
  groups: BenchGroup[]
}

interface BenchReport {
  files: BenchFile[]
}

interface EntrySize {
  entry: string
  raw: number
  gzip: number
}

interface SizeReport {
  entries: EntrySize[]
  total: { raw: number, gzip: number }
}

interface BundledEntry {
  library: string
  version: string
  raw: number
  gzip: number
  modules: number
}

interface BundledSizeReport {
  bundler: { name: string, version: string }
  options: { platform: string, format: string, target: string, minify: boolean }
  entries: BundledEntry[]
}

// --- Helpers ---

async function loadJSON<T>(path: string): Promise<T | null> {
  try {
    const raw = await readFile(path, 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function stripPrefix(fullName: string): string {
  return fullName.replace(/^bench\/(?:core\/|comparison\/)?[^>]+>\s*/, '')
}

// --- Report generators ---

function renderCoreBenchmarks(report: BenchReport, run: CoreRun | undefined): string {
  const lines: string[] = []
  lines.push('## Core benchmarks')
  lines.push('')
  if (run) {
    const { environment } = run
    lines.push(`> Recorded ${run.recordedAt.split('T')[0]} at \`${run.source.slice(0, 7)}\` (${environment.runner}): Node ${environment.node}, ${environment.cpu} (${environment.vcpu} vCPU), ${environment.os}. See /reference/benchmarks/core on evlog.dev for every recorded run.`)
    lines.push('>')
  }
  lines.push('> These numbers only compare with a run on the same machine. Another machine, including a GitHub Actions runner, gives different numbers for the same code. The CI `bench` job benchmarks the base branch and the pull request on one runner and compares those two runs, not this baseline.')
  lines.push('')

  for (const file of report.files) {
    for (const group of file.groups) {
      if (group.benchmarks.length === 0) continue

      const groupName = stripPrefix(group.fullName)
      lines.push(`### ${groupName}`)
      lines.push('')
      lines.push('| Benchmark | ops/sec | Mean | p99 | Samples |')
      lines.push('|-----------|--------:|-----:|----:|--------:|')

      const sorted = [...group.benchmarks].sort((a, b) => b.hz - a.hz)
      for (const b of sorted) {
        lines.push(`| ${b.name} | **${formatHz(b.hz)}** | ${formatNs(b.mean)} | ${formatNs(b.p99)} | ${b.sampleCount.toLocaleString()} |`)
      }

      lines.push('')
    }
  }

  return lines.join('\n')
}

function renderComparison(report: BenchReport): string {
  const lines: string[] = []
  lines.push('## Comparison vs alternatives')
  lines.push('')
  lines.push('> These workloads use different output paths, so the numbers do not rank the libraries. Pino serializes JSON and writes to /dev/null, Winston serializes to a no-op stream, and silent evlog and the no-op Consola reporter skip console serialization. The lifecycle group compares one evlog event with several records from the other libraries.')
  lines.push('> See `bench/comparison/vs-alternatives.bench.ts` for the setup.')
  lines.push('')

  for (const file of report.files) {
    for (const group of file.groups) {
      if (group.benchmarks.length === 0) continue

      const groupName = stripPrefix(group.fullName)
      lines.push(`### ${groupName}`)
      lines.push('')
      lines.push('| Workload | ops/sec | Mean |')
      lines.push('|----------|--------:|-----:|')

      for (const b of group.benchmarks) {
        lines.push(`| ${b.name} | ${formatHz(b.hz)} | ${formatNs(b.mean)} |`)
      }

      lines.push('')
    }
  }

  return lines.join('\n')
}

function renderBundleSize(report: SizeReport): string {
  const lines: string[] = []
  lines.push('## Bundle size')
  lines.push('')
  lines.push('> One row per `package.json#exports` subpath: its dist file plus every dist chunk it statically imports, unminified, gzipped together. Dependencies are not included. The total adds up the rows, so a chunk shared by several entries is counted once per entry.')
  lines.push('> See `bench/scripts/size.ts` for methodology.')
  lines.push('')
  lines.push('| Entry | Raw | Gzip |')
  lines.push('|-------|----:|-----:|')

  for (const entry of report.entries) {
    lines.push(`| ${entry.entry} | ${formatBytes(entry.raw)} | ${formatBytes(entry.gzip)} |`)
  }

  lines.push(`| **Total** | **${formatBytes(report.total.raw)}** | **${formatBytes(report.total.gzip)}** |`)
  lines.push('')

  return lines.join('\n')
}

function renderBundledSize(report: BundledSizeReport): string {
  const lines: string[] = []
  lines.push('## Bundled size vs alternatives')
  lines.push('')
  lines.push(`> Canonical basic setup per library (\`bench/bundled/\`), bundled with ${report.bundler.name} ${report.bundler.version} (${report.options.format}, platform ${report.options.platform}, target ${report.options.target}, minify ${report.options.minify ? 'on' : 'off'}), gzipped.`)
  lines.push('> See `bench/scripts/bundled-size.ts` for methodology.')
  lines.push('')
  lines.push('| Library | Version | Raw | Gzip | Modules |')
  lines.push('|---------|---------|----:|-----:|--------:|')

  for (const entry of report.entries) {
    lines.push(`| ${entry.library} | ${entry.version} | ${formatBytes(entry.raw)} | ${formatBytes(entry.gzip)} | ${entry.modules} |`)
  }

  lines.push('')

  return lines.join('\n')
}

// --- Main ---

const BASE = new URL('../baseline/', import.meta.url).pathname

const bench = await loadJSON<BenchReport>(`${BASE}bench.json`)
const comparison = await loadJSON<BenchReport>(`${BASE}comparison.json`)
const size = await loadJSON<SizeReport>(`${BASE}size.json`)
const bundledSize = await loadJSON<BundledSizeReport>(`${BASE}bundled-size.json`)
const [coreRun] = readRuns('core')

const sections: string[] = []

sections.push('# Benchmark results')
sections.push('')
sections.push(`> Generated on ${new Date().toISOString().split('T')[0]}`)
sections.push('')

if (size) {
  sections.push(renderBundleSize(size))
}

if (bundledSize) {
  sections.push(renderBundledSize(bundledSize))
}

if (comparison) {
  sections.push(renderComparison(comparison))
}

if (bench) {
  sections.push(renderCoreBenchmarks(bench, coreRun))
}

const output = sections.join('\n')
const outPath = new URL('../RESULTS.md', import.meta.url).pathname

await writeFile(outPath, output)
console.log(`Report written to bench/RESULTS.md`)
