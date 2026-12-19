/**
 * Recorded benchmark runs, one JSON file per run under bench/history/<suite>/.
 * A run carries the commit it measured, the machine and tool versions that ran
 * it and the command that reproduces it, next to a compact copy of its results.
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { arch, availableParallelism, cpus, release, totalmem, type } from 'node:os'

export type SuiteId = 'core' | 'package-size' | 'bundled-size'

export interface Suite {
  /** Baseline file under bench/baseline/ that a run is recorded from. */
  baseline: string
  /** Command that reproduces a run from the repository root. */
  command: string
  /** Paths under packages/evlog that decide the results, generated baselines excluded; recording refuses while they have uncommitted changes. */
  inputs: string[]
}

export const SUITES: Record<SuiteId, Suite> = {
  'core': {
    baseline: 'bench.json',
    command: 'pnpm --filter evlog exec vitest bench --run bench/core/ --project evlog',
    inputs: ['package.json', 'src', 'bench/core', 'vitest.config.ts'],
  },
  'package-size': {
    baseline: 'size.json',
    command: 'pnpm --filter evlog build && pnpm --filter evlog run size',
    inputs: ['package.json', 'src', 'tsdown.config.ts', 'bench/scripts/size.ts'],
  },
  'bundled-size': {
    baseline: 'bundled-size.json',
    command: 'pnpm --filter evlog build && pnpm --filter evlog exec tsx bench/scripts/bundled-size.ts',
    inputs: ['package.json', 'src', 'tsdown.config.ts', 'bench/bundled', 'bench/scripts/bundled-size.ts'],
  },
}

export const SUITE_IDS = Object.keys(SUITES) as SuiteId[]

export interface BenchEnvironment {
  runner: string
  node: string
  cpu: string
  vcpu: number
  os: string
  memTotalKiB: number
}

export interface RunMeta {
  recordedAt: string
  source: string
  /** `version` in packages/evlog/package.json at the measured commit. */
  version: string
  environment: BenchEnvironment
  tools: Record<string, string>
}

interface RunBase<TSuite extends SuiteId> extends RunMeta {
  suite: TSuite
  command: string
}

export interface BenchResult {
  name: string
  hz: number
  mean: number
  p75: number
  p99: number
  rme: number
  sampleCount: number
}

export interface BenchResultGroup {
  name: string
  file: string
  benchmarks: BenchResult[]
}

export interface CoreRun extends RunBase<'core'> {
  groups: BenchResultGroup[]
}

export interface EntrySize {
  entry: string
  raw: number
  gzip: number
}

export interface PackageSizeRun extends RunBase<'package-size'> {
  entries: EntrySize[]
  total: { raw: number, gzip: number }
}

export interface BundledEntry {
  library: string
  version: string
  raw: number
  gzip: number
  modules: number
}

export interface BundledSizeRun extends RunBase<'bundled-size'> {
  options: { platform: string, format: string, target: string, minify: boolean }
  entries: BundledEntry[]
}

export type BenchRun = CoreRun | PackageSizeRun | BundledSizeRun

export interface History {
  'core': CoreRun[]
  'package-size': PackageSizeRun[]
  'bundled-size': BundledSizeRun[]
}

export interface VitestBenchReport {
  files: { groups: { fullName: string, benchmarks: BenchResult[] }[] }[]
}

export interface SizeReport {
  entries: EntrySize[]
  total: { raw: number, gzip: number }
}

export interface BundledSizeReport {
  bundler: { name: string, version: string }
  options: { platform: string, format: string, target: string, minify: boolean }
  entries: BundledEntry[]
}

const PACKAGE_DIR = new URL('../../', import.meta.url)
export const HISTORY_DIR = new URL('../history/', import.meta.url)

const require = createRequire(import.meta.url)

/** Vitest names a group `<file> > <describe>`; nested describes keep their own ` > `. */
export function summarizeVitestReport(report: VitestBenchReport): BenchResultGroup[] {
  const groups: BenchResultGroup[] = []
  for (const file of report.files) {
    for (const group of file.groups) {
      if (group.benchmarks.length === 0) continue
      const separator = group.fullName.indexOf(' > ')
      groups.push({
        name: group.fullName.slice(separator + 3),
        file: group.fullName.slice(0, separator),
        benchmarks: group.benchmarks.map(({ name, hz, mean, p75, p99, rme, sampleCount }) => ({ name, hz, mean, p75, p99, rme, sampleCount })),
      })
    }
  }
  return groups
}

export function coreRun(report: VitestBenchReport, meta: RunMeta): CoreRun {
  return { suite: 'core', ...meta, command: SUITES.core.command, groups: summarizeVitestReport(report) }
}

export function packageSizeRun(report: SizeReport, meta: RunMeta): PackageSizeRun {
  return { suite: 'package-size', ...meta, command: SUITES['package-size'].command, entries: report.entries, total: report.total }
}

export function bundledSizeRun(report: BundledSizeReport, meta: RunMeta): BundledSizeRun {
  return {
    suite: 'bundled-size',
    ...meta,
    tools: { ...meta.tools, [report.bundler.name]: report.bundler.version },
    command: SUITES['bundled-size'].command,
    options: report.options,
    entries: report.entries,
  }
}

/** Unique per run, so a recorded file is never replaced and a link to it keeps its numbers. */
export function runFileName(run: BenchRun): string {
  const time = run.recordedAt.slice(11, 19).replaceAll(':', '')
  return `${run.recordedAt.slice(0, 10)}-${time}-${run.source.slice(0, 7)}.json`
}

/** Writes next to the target and renames, so an interrupted write never leaves a partial file. */
export function writeFileAtomic(target: URL, content: string): void {
  const temporary = new URL(`${target.href}.${process.pid}.tmp`)
  writeFileSync(temporary, content)
  renameSync(temporary, target)
}

/** The runner label when nothing names the machine; runs carrying it are never compared with each other. */
export const DEFAULT_RUNNER = 'local machine'

/** `BENCH_RUNNER` names the machine when "local machine" would not say which one, such as a cloud VM. */
export function collectEnvironment(): BenchEnvironment {
  return {
    runner: process.env.BENCH_RUNNER ?? (process.env.GITHUB_ACTIONS ? 'GitHub Actions runner' : DEFAULT_RUNNER),
    node: process.version,
    cpu: cpus()[0]!.model.trim(),
    vcpu: availableParallelism(),
    os: `${type()} ${release()} ${arch()}`,
    memTotalKiB: Math.round(totalmem() / 1024),
  }
}

export function toolVersion(name: string): string {
  return (require(`${name}/package.json`) as { version: string }).version
}

/** HEAD, once the suite's inputs match it: a run's commit has to be the code that produced its numbers. */
export function sourceRevision(suite: SuiteId): string {
  const cwd = PACKAGE_DIR
  const changed = execFileSync('git', ['status', '--porcelain', '--', ...SUITES[suite].inputs], { cwd, encoding: 'utf8' }).trim()
  if (changed) {
    throw new Error(`Commit these files before recording a ${suite} run, so its commit is the code that ran:\n${changed}`)
  }
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim()
}

/** Runs of one suite, newest first. */
export function readRuns<TSuite extends SuiteId>(suite: TSuite): History[TSuite] {
  const dir = new URL(`${suite}/`, HISTORY_DIR)
  const runs = readdirSync(dir)
    .filter(file => file.endsWith('.json'))
    .map(file => JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as History[TSuite][number])
  return runs.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)) as History[TSuite]
}

export function readHistory(): History {
  return { 'core': readRuns('core'), 'package-size': readRuns('package-size'), 'bundled-size': readRuns('bundled-size') }
}
