import type { ProgramStatusReport } from '../lib/terminal/status'
import type { CliContext } from '../core/context'
import { createStyle, EXIT_FAIL, EXIT_USAGE } from '../core/output'
import { defineEvlogCommand, failWith } from '../lib/command'
import { loadCliConfig } from '../lib/config'
import type { CliConfig } from '../lib/config'
import { FRAMEWORK_IDS, isFramework } from '../lib/frameworks'
import type { CliDebug } from '../lib/debug'
import { createNoopCliDebug } from '../lib/debug'
import { cliErrors } from '../lib/errors'
import { evlogReached, prettyPath, resolveEvlog, resolveProject } from '../lib/project'
import type { ProjectInfo } from '../lib/project'
import { checkBaselineVersion, compareToBaseline, hasRegressed, loadBaseline } from '../lib/map/baseline'
import type { BaselineComparison } from '../lib/map/baseline'
import { detectFramework } from '../lib/map/detect'
import {
  findEntryPoint,
  formatBaseline,
  formatEntryPointNotFound,
  formatGate,
  formatMapInspect,
  formatMapMatrix,
  formatMapReport as formatMapReportView,
  formatMapWarnings,
} from '../lib/map/report'
import { scan } from '../lib/map/scan'
import { passesMinScore } from '../lib/map/score'
import { recordMapRun, resolveGate } from '../lib/map/telemetry'
import type { MapView } from '../lib/map/telemetry-fields'
import type { Framework, ScanContext, ScanResult } from '../lib/map/types'
import { writeMapFile } from '../lib/map/write'
import { formatGithubAnnotations } from '../lib/map/formats'
import { VERSION } from '../lib/constants'

/** Typed result of `evlog map` — rendered by {@link formatMapReport}. */
export interface MapResult {
  project: Pick<ProjectInfo, 'cwd' | 'root' | 'packageDir' | 'kind' | 'packageName'>
  framework: Framework
  frameworkWarnings: string[]
  scan: ScanResult
  /** Absolute directory the scan ran in — what the scan's file paths are relative to. */
  projectRoot: string
  /** Path `evlog.map.json` was written to, or `null` with `--no-write`. */
  mapPath: string | null
  /** Diff against the committed map, when `--baseline` was passed. */
  baseline: BaselineComparison | null
  /** Baseline problems that do not stop the run — a map that predates version reporting. */
  baselineWarnings: string[]
  /** The `evlog.config` the run applied, if any. */
  config: CliConfig | null
}

/**
 * Scan `ctx.cwd` for routes and score their wide-event coverage (monorepo-aware).
 * Pure with respect to the context except for the `evlog.map.json` write.
 */
export async function runMap(
  ctx: CliContext,
  log: CliDebug = createNoopCliDebug(),
  options: {
    framework?: Framework
    noWrite?: boolean
    verbose?: boolean
    baseline?: string | true
    /** The `--min-score` flag. With `map.minScore` or a baseline, it makes the run a gate. */
    minScore?: number
    /** What to call the baseline in the report and the annotations, in place of how it was spelled. */
    baselineLabel?: string
  } = {},
): Promise<MapResult> {
  const project = await log.step(
    'resolveProject',
    () => resolveProject(ctx.cwd),
    p => ({
      cwd: ctx.cwd,
      project: { kind: p.kind, root: p.root, packageDir: p.packageDir, name: p.packageName },
    }),
  )

  const { framework, warnings } = await log.step(
    'detectFramework',
    () => detectFramework(project, options.framework),
    r => ({ framework: r.framework, frameworkWarnings: r.warnings }),
  )

  const resolved = await log.step(
    'resolveEvlog',
    () => resolveEvlog(project),
    r => ({ hasEvlog: evlogReached(r) }),
  )

  const config = await log.step(
    'loadConfig',
    () => loadCliConfig(project),
    c => ({ config: c && { file: prettyPath(ctx.cwd, c.file), rulesOff: [...c.map.off], ignore: c.map.ignore.length } }),
  )

  const scanCtx: ScanContext = {
    projectRoot: project.packageDir,
    framework,
    projectName: project.packageName ?? 'unknown',
    hasEvlog: evlogReached(resolved),
    verbose: options.verbose ?? false,
    rulesOff: config?.map.off,
    ignore: config?.map.ignore,
  }

  /* Read before the scan writes: `writeMapFile` overwrites `evlog.map.json` in
     place, so loading the baseline afterwards would compare this run against
     itself and never report a regression. */
  const baselineSpec = options.baseline ?? config?.map.baseline
  const baselineMap = baselineSpec
    ? await log.step(
      'loadBaseline',
      () => loadBaseline(project.packageDir, typeof baselineSpec === 'string' ? baselineSpec : undefined),
      r => ({ baselineSource: r.source.label, baselineScore: r.map.score }),
    )
    : null
  if (baselineMap && options.baselineLabel) baselineMap.source = { ...baselineMap.source, label: options.baselineLabel }

  /* A map written before version reporting cannot prove its rule set matches
     the running one, so it gets a warning instead of a gate: hard-failing every
     project on upgrade would punish the ones that never saw the feature. */
  const baselineWarnings: string[] = []
  if (baselineMap && checkBaselineVersion(baselineMap.map) === 'unknown') {
    baselineWarnings.push(
      `the baseline ${baselineMap.source.label} predates map version reporting, so its rule set cannot be verified; regenerate it with evlog map`,
    )
  }

  const scanResult = await log.step(
    'scan',
    () => scan(scanCtx),
    r => ({ routes: r.map.routes.length, score: r.map.score, grade: r.grade }),
  )

  /* Before the map is written: a gate that scored the rest of the tree would
     pass on entry points it never saw, and the file it wrote would be the next
     baseline. */
  const gated = baselineMap !== null || (options.minScore ?? config?.map.minScore) !== undefined
  const [unparsed] = scanResult.unparsed
  if (gated && unparsed) {
    throw cliErrors.MAP_PARSE_FAILED({ file: unparsed.file, error: unparsed.errors[0]!, more: scanResult.unparsed.length - 1 })
  }

  const baseline = baselineMap
    ? compareToBaseline(baselineMap.map, scanResult.map, baselineMap.source)
    : null

  /* A run that just reported a regression must not overwrite the file it
     compared against: doing so moves the ratchet down to the worse state, and
     the same command run a second time reports no regression and exits 0. */
  const wouldClobberBaseline = baseline !== null && hasRegressed(baseline)

  let mapPath: string | null = null
  if (!options.noWrite && !wouldClobberBaseline) {
    mapPath = await log.step('writeMapFile', () => writeMapFile(project.packageDir, scanResult.map))
  }

  log.set({ steps: ['done'] })

  return {
    project,
    framework,
    frameworkWarnings: warnings,
    scan: scanResult,
    projectRoot: project.packageDir,
    mapPath,
    baseline,
    baselineWarnings,
    config,
  }
}

/** What the config changed about this run, so a score is never read without it. */
function formatConfigNote(ctx: CliContext, result: MapResult): string | null {
  const { config } = result
  if (!config) return null
  const changes = [
    config.map.off.size > 0 ? `${[...config.map.off].join(', ')} off` : null,
    result.scan.ignored > 0 ? `${result.scan.ignored} entry point${result.scan.ignored === 1 ? '' : 's'} ignored` : null,
  ].filter(change => change !== null)
  if (changes.length === 0) return null
  return createStyle(ctx).paint('dim', `${prettyPath(ctx.cwd, config.file)}: ${changes.join(', ')}`)
}

/**
 * Pick the view for the flags that were passed.
 *
 * The three views answer three different questions — "how am I doing", "show me
 * everything", "explain this one file" — so they are separate renderers rather
 * than one renderer with three modes. Rendering lives in `lib/map/report`; this
 * function only routes.
 */
export function formatMapReport(
  ctx: CliContext,
  result: MapResult,
  options: { all?: boolean, entry?: string, minScore?: number, minScoreFrom?: string } = {},
): string {
  const sections: string[] = []

  /* Framework detection and disable-comment problems share one channel: both
     mean "the numbers below were produced under an assumption you should see",
     and both have to appear above every view rather than only the default one. */
  const warnings = [...result.frameworkWarnings, ...result.baselineWarnings, ...result.scan.warnings]
  if (warnings.length > 0) {
    sections.push(formatMapWarnings(ctx, warnings))
  }
  const note = formatConfigNote(ctx, result)
  if (note) sections.push(note)

  if (options.entry) {
    const route = findEntryPoint(result.scan, options.entry)
    sections.push(route
      ? formatMapInspect(ctx, result.scan, route)
      : formatEntryPointNotFound(ctx, result.scan, options.entry))
  } else if (options.all) {
    sections.push(formatMapMatrix(ctx, result.scan))
  } else {
    sections.push(formatMapReportView(ctx, result.scan, { mapPath: result.mapPath }))
  }

  if (result.baseline) {
    sections.push(formatBaseline(ctx, result.baseline))
  }

  if (options.minScore !== undefined) {
    sections.push(formatGate(ctx, result.scan, options.minScore, options.minScoreFrom))
  }

  return sections.join('\n')
}

function parseFrameworkArg(value: unknown): Framework | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined
  if (!isFramework(value)) {
    throw cliErrors.MAP_INVALID_FRAMEWORK({ value })
  }
  return value
}

/**
 * Read `--min-score`, rejecting anything that is not a whole 0-100.
 *
 * The whole string has to parse: `parseInt` reads `80oops` as 80 and `abc` as
 * nothing at all, and a threshold that quietly becomes `undefined` turns the
 * gate off — CI then reports success for a bar it never checked. An empty
 * value is the same trap: it is what an unset shell variable expands to, and
 * `Number('')` is 0.
 */
function parseMinScoreArg(value: unknown): number | undefined {
  if (value === undefined) return undefined
  const threshold = typeof value === 'string' && value.trim().length > 0 ? Number(value) : Number.NaN
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) {
    throw cliErrors.MAP_INVALID_MIN_SCORE({ value: String(value) })
  }
  return threshold
}

const FORMATS = ['human', 'json', 'github'] as const
type MapFormat = typeof FORMATS[number]

/**
 * Read `--format`, with `--json` as the long-standing spelling of `--format json`.
 * Two formats cannot share stdout, so asking for both is refused rather than
 * letting one silently win.
 */
function parseFormatArg(value: unknown, json: boolean | undefined): MapFormat {
  if (typeof value !== 'string' || value.length === 0) return json ? 'json' : 'human'
  if (!(FORMATS as readonly string[]).includes(value)) throw cliErrors.MAP_INVALID_FORMAT({ value })
  if (json && value !== 'json') throw cliErrors.MAP_FORMAT_CONFLICT({ format: value })
  return value as MapFormat
}

/** GitHub's cap: it keeps this many annotations per level per step and drops the rest. */
const DEFAULT_LIMIT = 10

/** Read `--limit`; the whole string has to parse, for the same reason as `--min-score`. */
function parseLimitArg(value: unknown): number {
  if (typeof value !== 'string' || value.length === 0) return DEFAULT_LIMIT
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1) throw cliErrors.MAP_INVALID_LIMIT({ value })
  return limit
}

/**
 * Read `--baseline`, which is a flag and an option at once.
 *
 * Bare (`--baseline`) means "the committed map, wherever it is"; with a value it
 * is a path or a `git:<ref>`. The command declares it `bare`, so a valueless
 * `--baseline` arrives as an empty string.
 */
function parseBaselineArg(value: unknown): string | true | undefined {
  if (typeof value !== 'string') return undefined
  return value.length > 0 ? value : true
}

/** The record `evlog map` leaves on the tab: the score, or what failed the gate or the lookup of `entry`. */
export function mapStatus(result: Pick<MapResult, 'scan' | 'baseline'>, threshold: number | undefined, entry?: string): ProgramStatusReport {
  if (entry && !findEntryPoint(result.scan, entry)) return { state: 'error', msg: `No entry point matches ${entry}` }
  const { map, grade, summary } = result.scan
  const points = summary.instrumented + summary.partial + summary.dark
  const score = grade === 'unscored' ? 'No entry points scored' : `Score ${map.score}/100 (${grade}) across ${points} entry points`
  if (threshold !== undefined && !passesMinScore(grade, map.score, threshold)) {
    return { state: 'error', msg: `${score}, below the minimum of ${threshold}` }
  }
  if (result.baseline && hasRegressed(result.baseline)) return { state: 'error', msg: `${score}, regressed against the baseline` }
  return { state: 'done', msg: score }
}

/**
 * `evlog map` — static observability map: Lighthouse for wide events.
 * Logic lives in {@link runMap}; this file owns the citty surface.
 */
export default defineEvlogCommand('map', {
  meta: { name: 'map' },
  bare: ['baseline'],
  args: {
    entry: { type: 'positional', required: false, description: 'Inspect one entry point by route, "METHOD /route" or file path' },
    framework: { type: 'string', description: `Override framework detection (${FRAMEWORK_IDS.join(', ')})` },
    all: { type: 'boolean', description: 'Every entry point, as a check matrix' },
    minScore: { type: 'string', description: 'Exit 1 if the global score is below this threshold' },
    baseline: {
      type: 'string',
      description: 'Compare against the committed evlog.map.json and exit 1 on regression (path, or git:<ref>)',
    },
    baselineLabel: { type: 'string', description: 'Name the baseline this way in the report and the annotations (a branch, where the file is a temp copy)' },
    // `default: true` + citty's `--no-write` negation — declaring this as `noWrite`
    // directly would not work: citty's parser treats any `--no-x` flag as negating
    // `x`, not as setting `noX` (see `wantsHeader`'s `--no-header` argv fallback).
    write: { type: 'boolean', default: true, description: 'Write evlog.map.json (--no-write to skip)' },
    verbose: { type: 'boolean', description: 'Show every parser error for a file that fails to parse, not only the first' },
    format: { type: 'string', description: 'Output: human (default), json, github (workflow annotations)' },
    limit: { type: 'string', description: `Most annotations --format github emits (default ${DEFAULT_LIMIT}, GitHub's cap)` },
  },
  async run({ args, cli, log, ui, status }) {
    const entry = typeof args.entry === 'string' && args.entry.length > 0 ? args.entry : undefined
    status.report({ state: 'working', msg: 'Scanning entry points' })

    let result: MapResult
    let threshold: number | undefined
    let thresholdFrom = '--min-score'
    let framework: Framework | undefined
    let format: MapFormat = 'human'
    let limit = DEFAULT_LIMIT
    try {
      /* Before the scan, not after: an unusable threshold should cost nothing,
         and validating it afterwards means the command reads the whole project
         and writes evlog.map.json before admitting it cannot gate on it. */
      format = parseFormatArg(args.format, args.json)
      limit = parseLimitArg(args.limit)
      const minScoreFlag = parseMinScoreArg(args.minScore)
      framework = parseFrameworkArg(args.framework)
      result = await runMap(cli, log, {
        framework,
        noWrite: !args.write,
        verbose: args.verbose,
        baseline: parseBaselineArg(args.baseline),
        minScore: minScoreFlag,
        baselineLabel: typeof args.baselineLabel === 'string' && args.baselineLabel.length > 0 ? args.baselineLabel : undefined,
      })
      threshold = minScoreFlag ?? result.config?.map.minScore
      if (minScoreFlag === undefined && threshold !== undefined) thresholdFrom = 'map.minScore'
    } catch (error) {
      /* Usage error or failed check, the exit code is `failWith`'s to pick: the
         app did not get worse when a flag or a baseline could not be read. */
      failWith(error, { args: { json: args.json || args.format === 'json' }, log, ui, status })
      return
    }

    status.report(mapStatus(result, threshold, entry))

    const view: MapView = format === 'github' ? format : entry ? 'inspect' : args.all ? 'all' : 'summary'
    recordMapRun({
      scan: result.scan,
      frameworkForced: framework !== undefined,
      gate: resolveGate({ minScore: threshold !== undefined, baseline: result.baseline !== null }),
      minScore: threshold,
      baseline: result.baseline,
      view,
      wrote: result.mapPath !== null,
      config: result.config && { rulesOff: result.config.map.off.size },
    })

    const human = formatMapReport(cli, result, { all: args.all, entry, minScore: threshold, minScoreFrom: thresholdFrom })
    if (format === 'github') {
      /* Annotations are the stdout contract; the report still goes to stderr so
         the job log reads the same as a local run. */
      const location = { projectRoot: result.projectRoot, workspace: cli.env.GITHUB_WORKSPACE }
      ui.stdout(formatGithubAnnotations(result.scan, result.baseline, location, { minScore: threshold, minScoreFrom: thresholdFrom, limit }))
      ui.human(human)
    } else {
      ui.done({
        jsonMode: format === 'json',
        json: {
          map: result.scan.map,
          grade: result.scan.grade,
          summary: result.scan.summary,
          ignored: result.scan.ignored,
          mapPath: result.mapPath,
          ...(result.baseline ? { baseline: result.baseline } : {}),
        },
        human,
      })
    }

    if (entry && !findEntryPoint(result.scan, entry)) {
      ui.exit(EXIT_USAGE)
      return
    }

    if (threshold !== undefined && !passesMinScore(result.scan.grade, result.scan.map.score, threshold)) {
      ui.exit(EXIT_FAIL)
      return
    }

    if (result.baseline && hasRegressed(result.baseline)) {
      ui.exit(EXIT_FAIL)
    }
  },
})
