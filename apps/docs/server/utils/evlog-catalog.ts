import evlogPkg from 'evlog/package.json' with { type: 'json' }
import { DESTINATIONS, ENRICHERS, SAMPLING_PRESETS } from '../../../../packages/cli/src/lib/init/catalog'
import { loadGithubDiagnostics, matchEvlogIssues, type GithubDiagnosticsData } from './github-diagnostics'

const OPTIONAL_ENV_VARS = new Set(['OTEL_SERVICE_NAME', 'POSTHOG_HOST', 'DATADOG_SITE'])

// Exact env var aliases read by packages/evlog/src/adapters/*.ts.
const ACCEPTED_ENV_ALIASES: Record<string, readonly string[]> = {
  AXIOM_DATASET: ['NUXT_AXIOM_DATASET', 'AXIOM_DATASET'],
  AXIOM_API_KEY: ['NUXT_AXIOM_API_KEY', 'AXIOM_API_KEY', 'NUXT_AXIOM_TOKEN', 'AXIOM_TOKEN'],
  OTEL_EXPORTER_OTLP_ENDPOINT: ['NUXT_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'OTLP_ENDPOINT'],
  HYPERDX_API_KEY: ['NUXT_HYPERDX_API_KEY', 'HYPERDX_API_KEY'],
  SAZABI_INTAKE_URL: ['NUXT_SAZABI_INTAKE_URL', 'SAZABI_INTAKE_URL'],
  POLYLANE_TELEMETRY_TOKEN: ['NUXT_POLYLANE_TELEMETRY_TOKEN', 'POLYLANE_TELEMETRY_TOKEN', 'NUXT_POLYLANE_API_KEY', 'POLYLANE_API_KEY'],
  POSTHOG_API_KEY: ['NUXT_POSTHOG_API_KEY', 'POSTHOG_API_KEY'],
  SENTRY_DSN: ['NUXT_SENTRY_DSN', 'SENTRY_DSN'],
  BETTER_STACK_API_KEY: ['NUXT_BETTER_STACK_API_KEY', 'BETTER_STACK_API_KEY', 'NUXT_BETTER_STACK_SOURCE_TOKEN', 'BETTER_STACK_SOURCE_TOKEN'],
  DATADOG_API_KEY: ['NUXT_DATADOG_API_KEY', 'DATADOG_API_KEY', 'DD_API_KEY'],
  LOKI_ENDPOINT: ['NUXT_LOKI_ENDPOINT', 'LOKI_ENDPOINT', 'LOKI_URL'],
  CLICKHOUSE_ENDPOINT: ['NUXT_CLICKHOUSE_ENDPOINT', 'CLICKHOUSE_ENDPOINT', 'CLICKHOUSE_URL'],
}

// Exact inline config option names accepted by packages/evlog/src/adapters/*.ts.
const INLINE_ENV_OPTION_KEYS: Record<string, readonly string[]> = {
  AXIOM_DATASET: ['dataset'],
  AXIOM_API_KEY: ['apiKey', 'token'],
  OTEL_EXPORTER_OTLP_ENDPOINT: ['endpoint'],
  POSTHOG_API_KEY: ['apiKey'],
  SENTRY_DSN: ['dsn'],
  BETTER_STACK_API_KEY: ['apiKey', 'sourceToken'],
  DATADOG_API_KEY: ['apiKey'],
  HYPERDX_API_KEY: ['apiKey'],
  SAZABI_INTAKE_URL: ['endpoint'],
  POLYLANE_TELEMETRY_TOKEN: ['apiKey'],
  LOKI_ENDPOINT: ['endpoint'],
  CLICKHOUSE_ENDPOINT: ['endpoint'],
}

const ENV_READ_RE = /^(?:(?:process|Bun)\.env\b|import\.meta\.env\b|Deno\.env\.get\b)/

function extractFactoryCallArgs(snippet: string, factoryName: string): string[] {
  const args: string[] = []
  const callRe = new RegExp(`\\b${factoryName}\\s*\\(`, 'g')
  let match: RegExpExecArray | null
  while ((match = callRe.exec(snippet)) !== null) {
    const start = match.index + match[0].length
    let depth = 1
    let quote: string | null = null
    let i = start
    while (i < snippet.length && depth > 0) {
      const ch = snippet[i]!
      if (quote) {
        if (ch === '\\') {
          i += 2
          continue
        }
        if (ch === quote) quote = null
      } else if (ch === '\'' || ch === '"' || ch === '`') {
        quote = ch
      } else if (ch === '(') {
        depth++
      } else if (ch === ')') {
        depth--
        if (depth === 0) break
      }
      i++
    }
    args.push(snippet.slice(start, i))
  }
  return args
}

function hasInlineNonEnvOption(callArgs: readonly string[], optionKeys: readonly string[]): boolean {
  if (!callArgs.length || !optionKeys.length) return false
  const optionRe = new RegExp(`\\b(?:${optionKeys.join('|')})\\s*:\\s*([^,}\\n)]+)`, 'g')
  for (const slice of callArgs) {
    let match: RegExpExecArray | null
    while ((match = optionRe.exec(slice)) !== null) {
      const value = match[1]!.trim()
      if (value && !ENV_READ_RE.test(value)) {
        return true
      }
    }
  }
  return false
}

export interface CatalogAdapterEnv {
  name: string
  hint: string
  required: boolean
}

export interface EvlogCatalogSnapshot {
  version: string
  engines: {
    v2Node: string
    v3Node: string
  }
  peerDependencies: Record<string, string>
  exports: string[]
  destinations: Array<{
    id: string
    label: string
    hint: string
    specifier: string | null
    factory: string | null
    env: CatalogAdapterEnv[]
    docs: string
    productionSafe: boolean
  }>
  enrichers: typeof ENRICHERS
  samplingPresets: typeof SAMPLING_PRESETS
}

/** Structured evlog catalog derived directly from `evlog/package.json` and `@evlog/cli`'s init catalog. */
export function getEvlogCatalog(): EvlogCatalogSnapshot {
  return {
    version: evlogPkg.version,
    engines: {
      v2Node: evlogPkg.engines?.node ?? '>=18.0.0',
      v3Node: '>=22.0.0',
    },
    peerDependencies: evlogPkg.peerDependencies,
    exports: Object.keys(evlogPkg.exports),
    destinations: DESTINATIONS.map(destination => ({
      id: destination.id,
      label: destination.label,
      hint: destination.hint,
      specifier: destination.specifier,
      factory: destination.factory,
      env: destination.env.map(item => ({
        name: item.name,
        hint: item.hint,
        required: !OPTIONAL_ENV_VARS.has(item.name),
      })),
      docs: destination.docs,
      productionSafe: destination.productionSafe,
    })),
    enrichers: ENRICHERS,
    samplingPresets: SAMPLING_PRESETS,
  }
}

interface ParsedSemver {
  major: number
  minor: number
  patch: number
  prerelease: string[]
}

const SEMVER_RE = /(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/
const UPPER_BOUND_SPEC_RE = /^(<=?)\s*(.+)$/

function parseSemverCore(input: string): ParsedSemver | null {
  const match = SEMVER_RE.exec(input.trim())
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: match[2] !== undefined ? Number(match[2]) : 0,
    patch: match[3] !== undefined ? Number(match[3]) : 0,
    prerelease: match[4] ? match[4].split('.') : [],
  }
}

export function parseSemver(input: string): ParsedSemver | null {
  const trimmed = input.trim()
  if (
    !trimmed
    || UPPER_BOUND_SPEC_RE.test(trimmed)
    || /^(?:workspace:|catalog:|file:|link:|git|https?:|latest|beta|next|canary|\*)/i.test(trimmed)
  ) {
    return null
  }
  return parseSemverCore(trimmed)
}

function compareIdentifiers(a: string, b: string): number {
  const aNum = /^\d+$/.test(a)
  const bNum = /^\d+$/.test(b)
  if (aNum && bNum) return Number(a) - Number(b)
  if (aNum) return -1
  if (bNum) return 1
  return a.localeCompare(b)
}

export function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  if (a.patch !== b.patch) return a.patch - b.patch
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0
  if (a.prerelease.length === 0) return 1
  if (b.prerelease.length === 0) return -1

  const len = Math.max(a.prerelease.length, b.prerelease.length)
  for (let i = 0; i < len; i++) {
    const left = a.prerelease[i]
    const right = b.prerelease[i]
    if (left === undefined) return -1
    if (right === undefined) return 1
    const diff = compareIdentifiers(left, right)
    if (diff !== 0) return diff
  }
  return 0
}

interface ParsedComparator {
  op: string
  bound: ParsedSemver
}

function parseComparator(token: string): ParsedComparator | null {
  const match = /^(>=|<=|>|<|\^|~|=)?\s*(.+)$/.exec(token.trim())
  if (!match) return null
  const bound = parseSemverCore(match[2]!)
  if (!bound) return null
  return { op: match[1] ?? '=', bound }
}

function satisfiesComparator(version: ParsedSemver, comparator: ParsedComparator): boolean {
  const { op, bound } = comparator
  const cmp = compareSemver(version, bound)
  switch (op) {
    case '>=': return cmp >= 0
    case '>': return cmp > 0
    case '<=': return cmp <= 0
    case '<': return cmp < 0
    case '=': return cmp === 0
    case '^': {
      if (cmp < 0) return false
      if (bound.major > 0) return version.major === bound.major
      if (bound.minor > 0) return version.major === 0 && version.minor === bound.minor
      return version.major === 0 && version.minor === 0 && version.patch === bound.patch
    }
    case '~':
      return cmp >= 0 && version.major === bound.major && version.minor === bound.minor
    default:
      return true
  }
}

function sameReleaseTuple(a: ParsedSemver, b: ParsedSemver): boolean {
  return a.major === b.major && a.minor === b.minor && a.patch === b.patch
}

function upperBoundContradictsBranch(upperOp: '<' | '<=', upper: ParsedSemver, comparators: readonly ParsedComparator[]): boolean {
  for (const { op, bound } of comparators) {
    if (op !== '>=' && op !== '>' && op !== '^' && op !== '~' && op !== '=') continue
    const cmp = compareSemver(upper, bound)
    if (upperOp === '<' && cmp <= 0) return true
    if (upperOp === '<=' && (op === '>' ? cmp <= 0 : cmp < 0)) return true
  }
  return false
}

/** Evaluate a concrete or minimum-bound semver spec against a standard npm range expression. */
export function satisfiesSemverRange(versionSpec: string, range: string): boolean | null {
  const branches = range
    .split('||')
    .map(part => part.trim().split(/\s+/).filter(Boolean).map(parseComparator).filter((item): item is ParsedComparator => item !== null))
    .filter(branch => branch.length > 0)

  const upperMatch = UPPER_BOUND_SPEC_RE.exec(versionSpec.trim())
  if (upperMatch) {
    const upper = parseSemverCore(upperMatch[2]!)
    if (!upper) return null
    const op = upperMatch[1] as '<' | '<='
    if (branches.length > 0 && branches.every(branch => upperBoundContradictsBranch(op, upper, branch))) {
      return false
    }
    return null
  }

  const version = parseSemver(versionSpec)
  if (!version) return null

  for (const comparators of branches) {
    if (!comparators.every(comparator => satisfiesComparator(version, comparator))) continue
    // npm prerelease rule: a prerelease version only satisfies a branch when at least one
    // comparator in that branch declares a prerelease tag on the same [major, minor, patch] tuple.
    if (
      version.prerelease.length > 0
      && !comparators.some(comparator => comparator.bound.prerelease.length > 0 && sameReleaseTuple(version, comparator.bound))
    ) {
      continue
    }
    return true
  }
  return false
}

export interface AuditProjectInput {
  dependencies: Record<string, string>
  nodeVersion?: string
  target?: 'v2-latest' | 'v3'
  configSnippet?: string
  envNames?: string[]
}

export interface AuditProjectResult {
  target: 'v2-latest' | 'v3'
  latestEvlog: string
  latestBeta?: string
  blockers: string[]
  warnings: string[]
  peerIssues: Array<{
    pkg: string
    installed: string
    required: string
    note: string
  }>
  missingEnv: string[]
  relatedIssues: Array<{
    number: number
    title: string
    state: string
    url: string
  }>
}

function stripTagPrefix(tag: string): string {
  const at = tag.lastIndexOf('@')
  if (at !== -1) return tag.slice(at + 1)
  return tag.replace(/^v/, '')
}

/** Audit a project's dependencies, Node version, and optional evlog config against evlog v2/v3 rules and live issues. */
export async function auditEvlogProject(
  input: AuditProjectInput,
  diagnosticsOverride?: GithubDiagnosticsData,
): Promise<AuditProjectResult> {
  const target = input.target ?? 'v3'
  const catalog = getEvlogCatalog()
  const diagnostics = diagnosticsOverride ?? await loadGithubDiagnostics()

  const latestEvlog = stripTagPrefix(diagnostics.releases.evlog)
  const latestBeta = diagnostics.releases.evlogBeta ? stripTagPrefix(diagnostics.releases.evlogBeta) : undefined

  const blockers: string[] = []
  const warnings: string[] = []
  const peerIssues: AuditProjectResult['peerIssues'] = []
  const missingEnv: string[] = []

  if (diagnostics.githubUnavailable) {
    warnings.push('Live GitHub release and issue lookup was unavailable; latestEvlog falls back to the bundled version and relatedIssues may be incomplete.')
  }

  // 1. Node.js engine check.
  if (input.nodeVersion) {
    const requiredNode = target === 'v3' ? catalog.engines.v3Node : catalog.engines.v2Node
    const ok = satisfiesSemverRange(input.nodeVersion, requiredNode)
    if (ok === false) {
      const msg = `Node.js ${input.nodeVersion} does not satisfy evlog ${target} requirement (${requiredNode}).`
      if (target === 'v3') blockers.push(msg)
      else warnings.push(msg)
    }
  }

  // 2. Installed evlog version check.
  const installedEvlog = input.dependencies.evlog
  if (installedEvlog) {
    const parsedInstalled = parseSemver(installedEvlog)
    const parsedLatest = parseSemver(latestEvlog)
    if (parsedInstalled && parsedLatest && parsedInstalled.major === 2 && compareSemver(parsedInstalled, parsedLatest) < 0) {
      warnings.push(`evlog ${installedEvlog} is behind latest v2 (${latestEvlog}). Upgrade to ${latestEvlog} first to see all v3 deprecation warnings.`)
    }
  } else {
    warnings.push('`evlog` was not found in dependencies.')
  }

  // 3. Peer dependency checks against packages/evlog/package.json.
  for (const [pkg, required] of Object.entries(catalog.peerDependencies)) {
    const installed = input.dependencies[pkg]
    if (!installed) continue
    const ok = satisfiesSemverRange(installed, required)
    if (ok === false) {
      const note = pkg === 'effect'
        ? 'evlog/effect requires Effect 4 (^4.1.2); Effect 3 is not supported.'
        : `Installed ${pkg}@${installed} is outside evlog peerDependency range "${required}".`
      peerIssues.push({ pkg, installed, required, note })
      blockers.push(`${pkg}@${installed} fails peerDependency "${required}".`)
    }
  }

  // @evlog/signals requires ai >= 7.0.130 on top of evlog's own ai peer range.
  if (input.dependencies['@evlog/signals'] && input.dependencies.ai) {
    const ok = satisfiesSemverRange(input.dependencies.ai, '>=7.0.130')
    if (ok === false) {
      peerIssues.push({
        pkg: 'ai',
        installed: input.dependencies.ai,
        required: '>=7.0.130',
        note: '@evlog/signals requires ai >= 7.0.130.',
      })
      blockers.push(`ai@${input.dependencies.ai} fails @evlog/signals requirement (>=7.0.130).`)
    }
  }

  // Elysia 2.x compatibility advisory (even though >=1.4.31 matches numerically).
  if (input.dependencies.elysia) {
    const parsed = parseSemver(input.dependencies.elysia)
    if (parsed && parsed.major >= 2) {
      warnings.push('elysia 2.x has an open compatibility tracking issue (#1049); check it before shipping.')
    }
  }

  // 4. Static config snippet rules (v2 deprecations vs v3 blockers).
  const snippet = input.configSnippet ?? ''
  const recordDeprecation = (message: string) => {
    if (target === 'v3') blockers.push(message)
    else warnings.push(message)
  }

  if (/['"]evlog\/browser['"]/.test(snippet)) {
    recordDeprecation('`evlog/browser` is deprecated in v2 and removed in v3; import from `evlog/http` instead.')
  }
  if (/\b(?:NUXT_)?AXIOM_TOKEN\b/.test(snippet) || /createAxiomDrain\s*\([^)]*\btoken\s*:/.test(snippet)) {
    recordDeprecation('Axiom `token` / `AXIOM_TOKEN` is deprecated in v2 and removed in v3; use `apiKey` / `AXIOM_API_KEY`.')
  }
  if (/\b(?:NUXT_)?BETTER_STACK_SOURCE_TOKEN\b/.test(snippet) || /createBetterStackDrain\s*\([^)]*\bsourceToken\s*:/.test(snippet)) {
    recordDeprecation('Better Stack `sourceToken` / `BETTER_STACK_SOURCE_TOKEN` is deprecated in v2 and removed in v3; use `apiKey` / `BETTER_STACK_API_KEY`.')
  }
  if (/\b(?:createPostHogEventsDrain|PostHogEventsConfig)\b/.test(snippet)) {
    recordDeprecation('`createPostHogEventsDrain` is deprecated in v2 and removed in v3; use `createPostHogDrain({ mode: "events" })`.')
  }
  if (/createLoggerStorage[\s\S]*?from\s+['"]evlog\/toolkit['"]/.test(snippet)) {
    recordDeprecation('`createLoggerStorage` moves from `evlog/toolkit` to `evlog/toolkit/storage` in v3.')
  }
  if (/['"]evlog\/eve['"]/.test(snippet)) {
    if (target === 'v3') blockers.push('`evlog/eve` is removed in v3; migrate to `@evlog/eve` with eve 1.0.')
    else warnings.push('`evlog/eve` moves to `@evlog/eve` in v3 (no change required while on v2).')
  }
  if (/['"]evlog\/nitro\/v3['"]/.test(snippet) && target === 'v3') {
    blockers.push('`evlog/nitro/v3` is removed in v3; Nitro 3 moves to `evlog/nitro`.')
  } else if (/['"]evlog\/nitro['"]/.test(snippet) && target === 'v3') {
    warnings.push('In v3, `evlog/nitro` becomes Nitro 3; if you run nitropack (Nitro 2), switch to `evlog/nitro/v2`.')
  }
  if (/\b(?:statusCode|statusMessage|statusText)\b/.test(snippet)) {
    warnings.push('`EvlogError` removes `statusCode`/`statusMessage`/`statusText` in v3; read `status` and `message` instead.')
  }
  if (/\b(?:createOTLPDrain|createPostHogDrain|createHyperDXDrain|createSazabiDrain)\b/.test(snippet) && !/\brecordShape\s*:/.test(snippet)) {
    if (target === 'v3') {
      warnings.push('OTLP/PostHog/HyperDX/Sazabi default to `recordShape: "compact"` and `semanticConventions: true` in v3; pass `recordShape: "json"` explicitly to keep v2 JSON bodies.')
    }
  }
  if (/['"]evlog\/ai['"]/.test(snippet) && target === 'v3') {
    warnings.push('`evlog/ai` renames `ai.*` wide-event fields to OpenTelemetry `gen_ai.*` conventions in v3; update saved queries and alerts.')
  }
  if (/\bcreateFsDrain\b/.test(snippet) && /\bmaxFiles\b/.test(snippet) && /\bmaxSizePerFile\b/.test(snippet)) {
    warnings.push('`createFsDrain` with both `maxFiles` and `maxSizePerFile` hits open rotation issue #1279.')
  }

  // 5. Required adapter env vars (recognize accepted aliases and factory-scoped inline options).
  const providedEnv = new Set((input.envNames ?? []).map(name => name.trim()))
  if (providedEnv.has('AXIOM_TOKEN') || providedEnv.has('NUXT_AXIOM_TOKEN')) {
    const msg = 'Axiom `token` / `AXIOM_TOKEN` is deprecated in v2 and removed in v3; use `apiKey` / `AXIOM_API_KEY`.'
    if (!blockers.includes(msg) && !warnings.includes(msg)) recordDeprecation(msg)
  }
  if (providedEnv.has('BETTER_STACK_SOURCE_TOKEN') || providedEnv.has('NUXT_BETTER_STACK_SOURCE_TOKEN')) {
    const msg = 'Better Stack `sourceToken` / `BETTER_STACK_SOURCE_TOKEN` is deprecated in v2 and removed in v3; use `apiKey` / `BETTER_STACK_API_KEY`.'
    if (!blockers.includes(msg) && !warnings.includes(msg)) recordDeprecation(msg)
  }

  const detectedAdapters: string[] = []
  if (snippet) {
    for (const destination of catalog.destinations) {
      if (!destination.specifier) continue
      const factoryName = destination.factory?.replace(/\(\)$/, '')
      const matched = snippet.includes(destination.specifier)
        || (factoryName ? snippet.includes(factoryName) : false)
      if (!matched) continue

      detectedAdapters.push(destination.id)
      const callArgs = factoryName ? extractFactoryCallArgs(snippet, factoryName) : []
      for (const envVar of destination.env) {
        if (!envVar.required) continue
        const acceptedNames = ACCEPTED_ENV_ALIASES[envVar.name] ?? [envVar.name]
        if (acceptedNames.some(alias => providedEnv.has(alias))) continue
        const optionKeys = INLINE_ENV_OPTION_KEYS[envVar.name] ?? []
        if (hasInlineNonEnvOption(callArgs, optionKeys)) continue
        if (!missingEnv.includes(envVar.name)) {
          missingEnv.push(envVar.name)
        }
      }
    }
  }

  // 6. Match related open GitHub issues from dependencies + detected adapters.
  const relatedMap = new Map<number, AuditProjectResult['relatedIssues'][number]>()
  const addIssues = (query: string, extra?: { framework?: string, adapter?: string }) => {
    for (const issue of matchEvlogIssues(diagnostics.issues, { query, state: 'open', ...extra }, 3)) {
      if (!relatedMap.has(issue.number)) {
        relatedMap.set(issue.number, {
          number: issue.number,
          title: issue.title,
          state: issue.state,
          url: issue.url,
        })
      }
    }
  }

  if (input.dependencies.elysia && (parseSemver(input.dependencies.elysia)?.major ?? 0) >= 2) {
    addIssues('elysia 2', { framework: 'elysia' })
  }
  if (/\bcreateFsDrain\b/.test(snippet) && /\bmaxFiles\b/.test(snippet)) {
    addIssues('maxFiles', { adapter: 'fs' })
  }
  if (input.dependencies['@sveltejs/kit']) {
    addIssues('sveltekit', { framework: 'sveltekit' })
  }
  for (const adapter of detectedAdapters) {
    if (adapter !== 'fs') addIssues(adapter, { adapter })
  }

  return {
    target,
    latestEvlog,
    ...(latestBeta ? { latestBeta } : {}),
    blockers,
    warnings,
    peerIssues,
    missingEnv,
    relatedIssues: [...relatedMap.values()].slice(0, 6),
  }
}
