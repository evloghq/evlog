/**
 * Adds the current baseline of one suite to bench/history/<suite>/, with the
 * commit, machine and tool versions that produced it. A recorded run is never
 * replaced.
 *
 * Set BENCH_RUNNER to a label unique to the machine, such as `BENCH_RUNNER="hetzner-ax42"`.
 * Runs without one are listed but never compared with other runs.
 *
 * Usage:
 *   tsx bench/scripts/record.ts core
 *   tsx bench/scripts/record.ts package-size
 *   tsx bench/scripts/record.ts bundled-size
 */

import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import type { BenchRun, BundledSizeReport, RunMeta, SizeReport, SuiteId, VitestBenchReport } from './history'
import { bundledSizeRun, collectEnvironment, coreRun, HISTORY_DIR, packageSizeRun, runFileName, sourceRevision, SUITE_IDS, SUITES, toolVersion, writeFileAtomic } from './history'

const suite = process.argv[2] as SuiteId
if (!SUITE_IDS.includes(suite)) {
  throw new Error(`Usage: tsx bench/scripts/record.ts <${SUITE_IDS.join('|')}>`)
}

const baseline: unknown = JSON.parse(await readFile(new URL(`../baseline/${SUITES[suite].baseline}`, import.meta.url), 'utf8'))

const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }

const meta: RunMeta = {
  recordedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  source: sourceRevision(suite),
  version: pkg.version,
  environment: collectEnvironment(),
  tools: {},
}

let run: BenchRun
if (suite === 'core') {
  run = coreRun(baseline as VitestBenchReport, { ...meta, tools: { vitest: toolVersion('vitest') } })
} else if (suite === 'package-size') {
  run = packageSizeRun(baseline as SizeReport, { ...meta, tools: { tsdown: toolVersion('tsdown') } })
} else {
  run = bundledSizeRun(baseline as BundledSizeReport, { ...meta, tools: { tsdown: toolVersion('tsdown') } })
}

const dir = new URL(`${suite}/`, HISTORY_DIR)
await mkdir(dir, { recursive: true })
const target = new URL(runFileName(run), dir)
if (existsSync(target)) throw new Error(`bench/history/${suite}/${runFileName(run)} already exists, and a recorded run is never replaced`)
writeFileAtomic(target, `${JSON.stringify(run, null, 2)}\n`)
console.log(`Run written to bench/history/${suite}/${runFileName(run)}`)
