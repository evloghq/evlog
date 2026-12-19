import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CoreRun, PackageSizeRun, RunMeta, VitestBenchReport } from '../../bench/scripts/history'
import { bundledSizeRun, coreRun, DEFAULT_RUNNER, packageSizeRun, readHistory, runFileName, SUITE_IDS, summarizeVitestReport } from '../../bench/scripts/history'
import { HISTORY_BRANCH, PAGES_DIR, PER_REQUEST, renderBundledSizePage, renderCorePage, renderPackageSizePage, renderPages } from '../../bench/scripts/pages'

function meta(recordedAt: string, source: string, cpu = 'Test CPU', runner = 'bench-box'): RunMeta {
  return {
    recordedAt,
    source,
    version: '2.41.0',
    environment: { runner, node: 'v24.0.0', cpu, vcpu: 8, os: 'Linux 6.0.0 x64', memTotalKiB: 16_777_216 },
    tools: { vitest: '4.1.12' },
  }
}

function bench(name: string, hz: number, rme = 1.5) {
  return { name, hz, mean: 1000 / hz, p75: 1000 / hz, p99: 2000 / hz, rme, sampleCount: 12_345 }
}

/** A report holding every benchmark the core page leads with, plus `extra`. */
function report(hz = 100_000, extra: Record<string, ReturnType<typeof bench>[]> = {}): VitestBenchReport {
  const groups: Record<string, ReturnType<typeof bench>[]> = { ...extra }
  for (const row of PER_REQUEST) {
    const key = `${row.file} > ${row.group}`
    groups[key] = [...(groups[key] ?? []), bench(row.name, hz)]
  }
  return { files: [{ groups: Object.entries(groups).map(([fullName, benchmarks]) => ({ fullName, benchmarks })) }] }
}

describe('benchmark history', () => {
  it('keeps every recorded run with the version, commit, machine and command that produced it', () => {
    const history = readHistory()

    for (const suite of SUITE_IDS) {
      expect(history[suite].length, suite).toBeGreaterThan(0)
      for (const run of history[suite]) {
        expect(run.suite).toBe(suite)
        expect(run.source).toMatch(/^[0-9a-f]{40}$/)
        expect(run.version).toMatch(/^\d+\.\d+\.\d+/)
        expect(run.recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
        expect(run.environment.node).toMatch(/^v\d+\./)
        expect(run.environment.cpu.length).toBeGreaterThan(0)
        expect(run.command.length).toBeGreaterThan(0)
        expect(Object.keys(run.tools).length).toBeGreaterThan(0)
      }
    }
  })

  it('names a run file after the time it was recorded and the commit it measured', () => {
    expect(runFileName(coreRun(report(), meta('2026-11-11T17:29:17Z', '7407ea938ebdc93ac230657c2f7bb829d3c32aa9')))).toBe('2026-11-11-172917-7407ea9.json')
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

  it('lead with the same per-request rows on every run, and name the version, commit, machine and command', () => {
    const page = renderCorePage([coreRun(report(200_000), meta('2026-12-01T10:00:00Z', 'a'.repeat(40)))])

    expect(page).toContain(`evlog 2.41.0 at commit [\`aaaaaaa\`]`)
    expect(page).toContain(`git checkout ${'a'.repeat(40)}`)
    expect(page).toContain('pnpm --filter evlog exec vitest bench --run bench/core/ --project evlog')
    expect(page).toContain('| CPU | Test CPU, 8 vCPU |')
    for (const row of PER_REQUEST) expect(page).toContain(`| ${row.label} | 5.00 µs | 10.00 µs | ±1.5% |`)
    expect(page.indexOf('## Per-request operations')).toBeLessThan(page.indexOf('## Run'))
  })

  it('fail when a per-request benchmark was renamed, instead of picking another row', () => {
    const run = coreRun(report(), meta('2026-12-01T10:00:00Z', 'a'.repeat(40)))
    run.groups = run.groups.filter(group => group.name !== PER_REQUEST[0].group)

    expect(() => renderCorePage([run])).toThrow(/Update PER_REQUEST/)
  })

  it('flag a result whose margin of error is above 5%', () => {
    const page = renderCorePage([coreRun(report(100_000, { 'bench/core/logger.bench.ts > createLogger': [bench('no initial context', 1_000_000, 7.25)] }), meta('2026-12-01T10:00:00Z', 'a'.repeat(40)))])

    expect(page).toContain('| no initial context | 1.00 µs | 2.00 µs | 1.00M | ±7.3% (noisy) | 12,345 |')
  })

  it('compare runs across time only when they ran on the same machine as the latest one', () => {
    const runs: CoreRun[] = Array.from({ length: 6 }, (_, index) => coreRun(report(100_000 * (6 - index)), meta(`2026-12-0${6 - index}T10:00:00Z`, String(6 - index).repeat(40))))
    runs.push(coreRun(report(1), meta('2026-11-01T10:00:00Z', 'f'.repeat(40), 'Other CPU')))
    const page = renderCorePage(runs)

    expect(page.match(/^\| 2\.41\.0 \|/gm)).toHaveLength(7)
    expect(page).toContain('The 1 run from other machines is left out.')
    expect(page).toContain('| Benchmark | 2.41.0, 2026-12-06 | 2.41.0, 2026-12-05 | 2.41.0, 2026-12-04 | 2.41.0, 2026-12-03 | 2.41.0, 2026-12-02 |')
    expect(page).toContain('| shallow merge (3 fields) | 1.67 µs | 2.00 µs | 2.50 µs | 3.33 µs | 5.00 µs |')
  })

  it('never compare runs that carry no machine-specific label', () => {
    const page = renderCorePage([
      coreRun(report(), meta('2026-12-02T10:00:00Z', 'a'.repeat(40), 'Test CPU', DEFAULT_RUNNER)),
      coreRun(report(), meta('2026-12-01T10:00:00Z', 'b'.repeat(40), 'Test CPU', DEFAULT_RUNNER)),
    ])

    expect(page).not.toContain('across runs')
  })

  it('link raw data on the branch the history ships from', () => {
    const page = renderCorePage([coreRun(report(), meta('2026-12-01T10:00:00Z', 'a'.repeat(40)))])

    expect(page).toContain(`https://github.com/evloghq/evlog/blob/${HISTORY_BRANCH}/packages/evlog/bench/history/core/2026-12-01-100000-aaaaaaa.json`)
  })

  it('show no comparison across time when no earlier run shares the machine', () => {
    const page = renderCorePage([
      coreRun(report(), meta('2026-12-02T10:00:00Z', 'a'.repeat(40))),
      coreRun(report(), meta('2026-12-01T10:00:00Z', 'b'.repeat(40), 'Other CPU')),
    ])

    expect(page).not.toContain('across runs')
  })

  it('mark an entry point a past run did not have, and label the total as a sum of the rows', () => {
    const latest: PackageSizeRun = packageSizeRun({ entries: [{ entry: 'evlog', raw: 2048, gzip: 1024 }, { entry: 'evlog/new', raw: 512, gzip: 300 }], total: { raw: 2560, gzip: 1324 } }, meta('2026-12-02T10:00:00Z', 'b'.repeat(40)))
    const earlier: PackageSizeRun = packageSizeRun({ entries: [{ entry: 'evlog', raw: 2000, gzip: 1000 }], total: { raw: 2000, gzip: 1000 } }, meta('2026-12-01T10:00:00Z', 'c'.repeat(40)))
    const page = renderPackageSizePage([latest, earlier])

    expect(page).toContain('| `evlog` | 1.00 kB | 1000 B |')
    expect(page).toContain('| `evlog/new` | 300 B | not measured |')
    expect(page).toContain('| Total of the rows | 1.29 kB | 1000 B |')
  })

  it('say what each bundled setup runs next to its size', () => {
    const run = bundledSizeRun({
      bundler: { name: 'esbuild', version: '0.28.2' },
      options: { platform: 'node', format: 'esm', target: 'node18', minify: true },
      entries: [{ library: 'evlog', version: '2.41.0', raw: 2048, gzip: 1024, modules: 3 }, { library: 'pino', version: '10.4.0', raw: 4096, gzip: 2048, modules: 5 }],
    }, meta('2026-12-01T10:00:00Z', 'a'.repeat(40)))
    const page = renderBundledSizePage([run])

    expect(page).toContain('| evlog | 2.41.0 | Logs a message and an object, emits one wide event, creates one structured error | 1.00 kB | 2.00 kB | 3 |')
    expect(page).toContain('| pino | 10.4.0 | Logs a message and an object | 2.00 kB | 4.00 kB | 5 |')
    expect(page).toContain('esbuild 0.28.2')
  })
})
