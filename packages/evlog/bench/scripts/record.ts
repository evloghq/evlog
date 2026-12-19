/**
 * Adds the current baseline of one suite to bench/history/<suite>/, with the
 * commit, machine and tool versions that produced it. A second run of the same
 * commit on the same day replaces the first.
 *
 * Set BENCH_RUNNER to name the machine, such as `BENCH_RUNNER="cloud VM"`.
 *
 * Usage:
 *   tsx bench/scripts/record.ts core
 *   tsx bench/scripts/record.ts package-size
 *   tsx bench/scripts/record.ts bundled-size
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { BenchRun, BundledSizeReport, RunMeta, SizeReport, SuiteId, VitestBenchReport } from './history'
import { bundledSizeRun, collectEnvironment, coreRun, HISTORY_DIR, packageSizeRun, runFileName, sourceRevision, SUITE_IDS, SUITES, toolVersion } from './history'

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
await writeFile(new URL(runFileName(run), dir), `${JSON.stringify(run, null, 2)}\n`)
console.log(`Run written to bench/history/${suite}/${runFileName(run)}`)
