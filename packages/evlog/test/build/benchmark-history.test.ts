import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CoreRun, PackageSizeRun, RunMeta, VitestBenchReport } from '../../bench/scripts/history'
import { coreRun, packageSizeRun, readHistory, runFileName, SUITE_IDS, summarizeVitestReport } from '../../bench/scripts/history'
import { PAGES_DIR, renderCorePage, renderPackageSizePage, renderPages } from '../../bench/scripts/pages'

function meta(recordedAt: string, source: string): RunMeta {
  return {
    recordedAt,
    source,
    environment: { runner: 'local machine', node: 'v24.0.0', cpu: 'Test CPU', vcpu: 8, os: 'Linux 6.0.0 x64', memTotalKiB: 16_777_216 },
    tools: { vitest: '4.1.12' },
  }
}

function bench(name: string, hz: number) {
  return { name, hz, mean: 1000 / hz, p75: 1000 / hz, p99: 2000 / hz, rme: 1.5, sampleCount: 12_345 }
}

function report(groups: Record<string, ReturnType<typeof bench>[]>): VitestBenchReport {
  return { files: [{ groups: Object.entries(groups).map(([fullName, benchmarks]) => ({ fullName, benchmarks })) }] }
}

describe('benchmark history', () => {
  it('keeps every recorded run with the commit, machine and command that produced it', () => {
    const history = readHistory()

    for (const suite of SUITE_IDS) {
      expect(history[suite].length, suite).toBeGreaterThan(0)
      for (const run of history[suite]) {
        expect(run.suite).toBe(suite)
        expect(run.source).toMatch(/^[0-9a-f]{40}$/)
        expect(run.recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
        expect(run.environment.node).toMatch(/^v\d+\./)
        expect(run.environment.cpu.length).toBeGreaterThan(0)
        expect(run.command.length).toBeGreaterThan(0)
        expect(Object.keys(run.tools).length).toBeGreaterThan(0)
      }
    }
  })

  it('names a run file after the day it was recorded and the commit it measured', () => {
    const run = coreRun(report({}), meta('2026-11-11T17:29:17Z', '7407ea938ebdc93ac230657c2f7bb829d3c32aa9'))

    expect(runFileName(run)).toBe('2026-11-11-7407ea9.json')
  })

  it('splits a vitest group into its file and describe name, drops empty groups and the raw samples', () => {
    const groups = summarizeVitestReport({
      files: [
        {
          groups: [
            { fullName: 'bench/core/logger.bench.ts > log.emit()', benchmarks: [{ ...bench('emit minimal event', 600_000), samples: [1, 2] } as ReturnType<typeof bench>] },
            { fullName: 'bench/core/logger.bench.ts > outer > inner', benchmarks: [bench('nested', 10)] },
            { fullName: 'bench/core/logger.bench.ts > empty', benchmarks: [] },
          ],
        }
      ],
    })

    expect(groups).toEqual([
      { name: 'log.emit()', file: 'bench/core/logger.bench.ts', benchmarks: [bench('emit minimal event', 600_000)] },
      { name: 'outer > inner', file: 'bench/core/logger.bench.ts', benchmarks: [bench('nested', 10)] },
    ])
  })
})

describe('benchmark pages', () => {
  it('match the recorded history, so a run and its page never disagree', () => {
    const pages = renderPages(readHistory())

    expect(readdirSync(PAGES_DIR).sort()).toEqual(Object.keys(pages).sort())
    for (const [file, content] of Object.entries(pages)) {
      expect(readFileSync(new URL(file, PAGES_DIR), 'utf8'), `${file} is stale, run pnpm --filter evlog run bench:pages`).toBe(content)
    }
  })

  it('publish the commit, the machine and the command that reproduces the latest run', () => {
    const run = coreRun(report({ 'bench/core/logger.bench.ts > log.emit()': [bench('emit minimal event', 613_400)] }), meta('2026-12-01T10:00:00Z', 'a'.repeat(40)))
    const page = renderCorePage([run])

    expect(page).toContain(`git checkout ${'a'.repeat(40)}`)
    expect(page).toContain('pnpm --filter evlog exec vitest bench --run bench/core/')
    expect(page).toContain('| CPU | Test CPU, 8 vCPU |')
    expect(page).toContain('| Node.js | v24.0.0 |')
    expect(page).toContain('| emit minimal event | 613.4K |')
    expect(page).not.toContain('across runs')
  })

  it('show each benchmark across the five most recent runs once there are two', () => {
    const runs: CoreRun[] = Array.from({ length: 6 }, (_, index) => coreRun(
      report({ 'bench/core/logger.bench.ts > log.emit()': index === 5 ? [] : [bench('emit minimal event', 100_000 * (6 - index))] }),
      meta(`2026-12-0${6 - index}T10:00:00Z`, String(6 - index).repeat(40)),
    ))
    const page = renderCorePage(runs)

    expect(page.match(/^\| 2026-12-0\d \|/gm)).toHaveLength(6)
    expect(page).toContain('#### log.emit() across runs')
    expect(page).toContain('| Benchmark | 2026-12-06 `6666666` | 2026-12-05 `5555555` | 2026-12-04 `4444444` | 2026-12-03 `3333333` | 2026-12-02 `2222222` |')
    expect(page).toContain('| emit minimal event | 600.0K | 500.0K | 400.0K | 300.0K | 200.0K |')
  })

  it('mark an entry point a past run did not have', () => {
    const latest: PackageSizeRun = packageSizeRun({ entries: [{ entry: 'evlog', raw: 2048, gzip: 1024 }, { entry: 'evlog/new', raw: 512, gzip: 300 }], total: { raw: 2560, gzip: 1324 } }, meta('2026-12-02T10:00:00Z', 'b'.repeat(40)))
    const earlier: PackageSizeRun = packageSizeRun({ entries: [{ entry: 'evlog', raw: 2000, gzip: 1000 }], total: { raw: 2000, gzip: 1000 } }, meta('2026-12-01T10:00:00Z', 'c'.repeat(40)))
    const page = renderPackageSizePage([latest, earlier])

    expect(page).toContain('| evlog | 1.00 kB | 1000 B |')
    expect(page).toContain('| evlog/new | 300 B | not measured |')
    expect(page).toContain('| Total | 1.29 kB | 1000 B |')
  })
})
