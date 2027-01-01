import type { AuditableLogger, AuditInput, AuditMethod, ForkableLogger } from './audit'
import type { DrainContext, EnvironmentContext, FieldContext, Log, LogLevel, LoggerConfig, LoggerInstanceOptions, RedactConfig, RequestLogEntry, RequestLogger, RequestLoggerOptions, SamplingConfig, TaggedLog, TailSamplingContext, WideEvent } from './types'
import { buildAuditFields, consumeAuditForceKeep, finalizeAudit } from './audit'
import { markGloballyRedacted, normalizeRedactConfig, redactEvent, resolveRedactConfig } from './redact'
import type { PluginRunner } from './shared/plugin'
import { createPluginRunner, getEmptyPluginRunner } from './shared/plugin'
import { buildErrorEntries, compactStackForStorage, PRETTY_ERROR_TREE_SPACER } from './shared/pretty-error'
import { resolveDevTerminal } from './shared/dev-terminal'
import { encodeProgramStatus, errorStatus, isErrorWideEvent, programStatusEnabled } from './shared/program-status'
import { globalConfig } from './shared/globalRegistry'
import { publishWideEvent } from './shared/wideEventChannel'
import { deliverPendingDrains } from './shared/shutdown'
import { createErrorSerializer } from './shared/serialize-error'
import { colors, cssColors, detectEnvironment, elapsedMs, escapeControlChars, escapeFormatString, formatDuration, formatMessage, getConsoleMethod, getCssLevelColor, getLevelColor, hasMessageSpecifiers, isBrowser, isDev, isLevelEnabled, isoNow, matchesPattern } from './utils'

const { serializeError, serializeErrorsIn } = createErrorSerializer(stack => isDev() ? compactStackForStorage(stack) : stack)

const nativeStdoutWrite =
  typeof process !== 'undefined' && typeof process.stdout?.write === 'function'
    ? process.stdout.write.bind(process.stdout)
    : undefined

/** Cross-bundle flag read by captureOutput patching. */
export interface EvlogProcessOutputGlobal {
  /** Set while evlog writes its own output, so captureOutput passes the write through. */
  __evlogOwnOutput?: boolean
}

function writeOwnOutput(write: () => void): void {
  const global = globalThis as EvlogProcessOutputGlobal
  global.__evlogOwnOutput = true
  try {
    write()
  } finally {
    global.__evlogOwnOutput = false
  }
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (!isPlainObject(val)) return false
  const proto = Object.getPrototypeOf(val)
  return proto === Object.prototype || proto === null
}

/** Shown after post-emit warnings so users can fix fire-and-forget / ALS continuations. */
const POST_EMIT_FORK_HINT =
  'For intentional background work tied to this request, use log.fork(\'label\', fn) when your integration supports it (see https://evlog.dev).'

function warnPostEmit(method: string, detail: string): void {
  console.warn(
    `[evlog] ${method} called after the wide event was emitted — ${detail} This data will not appear in observability. ${POST_EMIT_FORK_HINT}`,
  )
}

// A plain write to `__proto__` replaces the prototype instead of storing a field.
function setField(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Reflect.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
  } else {
    Reflect.set(target, key, value)
  }
}

// Objects are stored by reference and copied only when a merge writes into
// them, so evlog never writes into an object the caller still holds.
function writableChild(target: Record<string, unknown>, key: string): Record<string, unknown> {
  const child = target[key] as Record<string, unknown>
  const copy: Record<string, unknown> = { ...child }
  // A spread drops a non-enumerable toJSON, the method that hides a field from
  // the serialized form. Keep it, or a second merge would expose what it hid.
  const { toJSON } = child as { toJSON?: unknown }
  if (typeof toJSON === 'function' && !Object.hasOwn(copy, 'toJSON')) {
    Object.defineProperty(copy, 'toJSON', { value: toJSON, enumerable: false, writable: true, configurable: true })
  }
  setField(target, key, copy)
  return copy
}

function mergeInto(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const key in source) {
    const sourceVal = source[key]
    if (sourceVal === undefined || sourceVal === null) continue
    const targetVal = key === '__proto__' && !Object.hasOwn(target, key) ? undefined : target[key]
    // Same reference on both sides — recording the same error twice, which every
    // integration does when a handler logs the error it then throws. Merging an
    // object into itself changes nothing, but walking into it would write to the
    // caller's own object and throw on any read-only field it carries (#457).
    if (sourceVal === targetVal) continue
    // Only plain objects are merged. A class instance or a Date is a value: the
    // next one replaces it, and the caller's object is never written into.
    if (isPlainRecord(sourceVal) && isPlainRecord(targetVal)) {
      mergeInto(writableChild(target, key), sourceVal)
    } else if (Array.isArray(targetVal) && Array.isArray(sourceVal)) {
      setField(target, key, [...targetVal, ...sourceVal])
    } else {
      // Context can hold objects evlog does not own; a field that refuses the
      // write must not abort the merge and lose the rest of the event.
      setField(target, key, sourceVal)
    }
  }
}

function mergeFields(target: Record<string, unknown>, fields: Record<string, unknown>): void {
  mergeInto(target, serializeErrorsIn(fields) as Record<string, unknown>)
}

function isAiOnlyFieldUpdate(data: Record<string, unknown>): boolean {
  const keys = Object.keys(data)
  return keys.length === 1 && keys[0] === 'ai'
}

/**
 * The post-emit AI merge window of a logger created with `_deferDrain`: a late
 * `log.set({ ai })` merges into the emitted event until the integration
 * that drains it sets `started`.
 *
 * @internal Used by middleware and framework integrations.
 */
export interface DrainWindow {
  started: boolean
}

/**
 * @internal Wide-event field merge — exported for test mocks that mirror emit accumulation.
 */
export { mergeInto as mergeWideEventFields }

/**
 * Process-wide configuration, shared with every other copy of evlog the package
 * manager may have installed (see `shared/globalRegistry.ts`). The reference is
 * stable, so reads stay a plain property access on the hot path.
 */
const state = globalConfig

/**
 * Initialize the logger with configuration.
 * Call this once at application startup.
 *
 * Every field is overwritten on each call, and the state is process-wide —
 * shared with any duplicate install of the same major. Last call wins, so a
 * second `initLogger()` without a `drain` clears the drain for every copy.
 * Integrations that initialize implicitly must therefore check
 * {@link isLoggerLocked} / {@link isLoggerInitialized} first, as `next/handler`
 * and `eve` do, or pass {@link getGlobalDrain} through, as the Nitro plugins do.
 */
export function initLogger(config: LoggerConfig = {}): void {
  state.enabled = config.enabled ?? true
  const detected = detectEnvironment()

  state.env = {
    service: config.env?.service ?? detected.service ?? 'app',
    environment: config.env?.environment ?? detected.environment ?? 'development',
    version: config.env?.version ?? detected.version,
    commitHash: config.env?.commitHash ?? detected.commitHash,
    region: config.env?.region ?? detected.region,
  }

  state.pretty = config.pretty ?? isDev()
  state.prettyError = resolveDevTerminal(config).prettyError
  state.sampling = config.sampling ?? {}
  state.stringify = config.stringify ?? true
  state.drain = config.drain
  state.redact = resolveRedactConfig(config.redact ?? !isDev())
  state.silent = config.silent ?? false
  state.minLevel = config.minLevel ?? 'debug'
  state.pluginRunner = config.plugins?.length
    ? createPluginRunner(config.plugins)
    : getEmptyPluginRunner()

  if (state.pluginRunner.plugins.length > 0) {
    void state.pluginRunner.runSetup({ env: { ...state.env } })
  }

  const hasAnyDrain = !!state.drain || state.pluginRunner.hasDrain
  if (state.silent && !hasAnyDrain && !config._suppressDrainWarning) {
    console.warn('[evlog] silent mode is enabled but no drain is configured. Events will be built and sampled but not output anywhere. Set a drain via initLogger({ drain }) or a framework hook (evlog:drain).')
  }

  state.initialized = true
}

/**
 * @internal Get the globally registered plugin runner.
 * Used by framework middleware so plugins also fire on routes that pre-date
 * the middleware-level options.
 */
export function getGlobalPluginRunner(): PluginRunner {
  return state.pluginRunner
}

export function isEnabled(): boolean {
  return state.enabled
}

/**
 * @internal Lock the logger to prevent re-initialization.
 * Called by instrumentation register() after setting up the logger with drain.
 * Prevents configureHandler() from overwriting the drain config.
 */
export function lockLogger(): void {
  state.locked = true
}

/**
 * @internal Check if the logger has been locked by instrumentation.
 */
export function isLoggerLocked(): boolean {
  return state.locked
}

/**
 * @internal Whether {@link initLogger} has completed at least once.
 */
export function isLoggerInitialized(): boolean {
  return state.initialized
}

/**
 * @internal Get the globally configured drain callback.
 * Used by framework middleware to fall back to the global drain
 * when no middleware-level drain is provided.
 */
export function getGlobalDrain(): ((ctx: DrainContext) => void | Promise<void>) | undefined {
  return state.drain
}

/**
 * Determine if a log at the given level should be emitted based on sampling config.
 * Error defaults to 100% unless explicitly configured otherwise.
 * Trace defaults to 0% (opt-in via `sampling.rates.trace`).
 * Fatal is force-kept regardless of the sampling configuration.
 */
export function shouldSample(level: LogLevel, sampling: SamplingConfig = state.sampling): boolean {
  if (level === 'fatal') {
    return true
  }

  const { rates } = sampling
  if (!rates) {
    return level !== 'trace' // No sampling configured, log everything except trace
  }

  const percentage = level === 'error' && rates.error === undefined
    ? 100
    : level === 'trace' && rates.trace === undefined
      ? 0
      : rates[level] ?? 100

  if (percentage <= 0) return false
  if (percentage >= 100) return true

  return Math.random() * 100 < percentage
}

/**
 * Evaluate tail sampling conditions to determine if a log should be force-kept.
 * Returns true if ANY condition matches (OR logic).
 */
export function shouldKeep(ctx: Partial<TailSamplingContext>, sampling: SamplingConfig = state.sampling): boolean {
  const { keep } = sampling
  if (!keep?.length) return false

  return keep.some((condition) => {
    if (condition.status !== undefined && ctx.status !== undefined && ctx.status >= condition.status) {
      return true
    }
    if (condition.duration !== undefined && ctx.duration !== undefined && ctx.duration >= condition.duration) {
      return true
    }
    if (condition.path && ctx.path && matchesPattern(ctx.path, condition.path)) {
      return true
    }
    return false
  })
}

/**
 * Production without `initLogger()` still emits (the defaults are safe to run),
 * but the events carry no redaction, the default service/environment and no
 * drain. Warn once per process so the misconfiguration is visible instead of
 * silent; `noopLogger` stays reserved for the explicit `enabled: false`.
 */
function warnOnceUninitializedProduction(): void {
  if (state.initialized || isDev() || state.warnedUninitialized) return
  state.warnedUninitialized = true
  console.warn(
    '[evlog] running in production without initLogger(). Events are emitted with the default service and environment, without redaction, and no drain is configured so nothing reaches observability. Call initLogger({ drain }) once at startup, or wire a framework hook (evlog:drain).',
  )
}

interface EmitWideEventOptions {
  deferDrain?: boolean
  ownsEvent?: boolean
  waitUntil?: (promise: Promise<unknown>) => void
  drain?: (ctx: DrainContext) => void | Promise<void>
  env?: Partial<EnvironmentContext>
  clock?: () => number
  silent?: boolean
}

function invokeDrain(drainFn: (ctx: DrainContext) => void | Promise<void>, event: WideEvent): Promise<unknown> {
  return (async () => {
    try {
      await drainFn({ event })
    } catch (err) {
      console.error('[evlog] drain failed:', err)
    }
  })()
}

function emitWideEvent(
  level: LogLevel,
  event: Record<string, unknown>,
  options: EmitWideEventOptions = {},
): WideEvent | null {
  const { deferDrain = false, ownsEvent = false, waitUntil, drain: instanceDrain, env: instanceEnv, clock, silent } = options
  if (!state.enabled) return null
  if (!instanceDrain) warnOnceUninitializedProduction()

  if (!ownsEvent) {
    if (!isLevelEnabled(level, state.minLevel)) {
      return null
    }
    if (!shouldSample(level)) {
      return null
    }
  }

  const timestamp = clock ? new Date(clock()).toISOString() : isoNow()
  const resolvedEnv = instanceEnv ? { ...state.env, ...instanceEnv } : state.env

  let formatted: WideEvent
  if (ownsEvent) {
    event.timestamp = timestamp
    event.level = level
    if (event.service === undefined) event.service = resolvedEnv.service
    if (event.environment === undefined) event.environment = resolvedEnv.environment
    if (resolvedEnv.version !== undefined && event.version === undefined) event.version = resolvedEnv.version
    if (resolvedEnv.commitHash !== undefined && event.commitHash === undefined) event.commitHash = resolvedEnv.commitHash
    if (resolvedEnv.region !== undefined && event.region === undefined) event.region = resolvedEnv.region
    formatted = event as WideEvent
  } else {
    formatted = {
      timestamp,
      level,
      ...resolvedEnv,
      ...event,
    }
  }

  finalizeAudit(formatted)

  if (state.redact) {
    formatted = redactEvent(formatted, state.redact) as WideEvent
    markGloballyRedacted(formatted)
  }

  // A runner that defers the drain also owns the console write: it happens
  // after enrichers, so stdout carries the same event drains receive.
  if (!deferDrain) {
    outputWideEvent(formatted, silent)
    publishWideEvent(formatted)

    const drainPromises: Array<Promise<unknown>> = []
    if (instanceDrain) {
      drainPromises.push(invokeDrain(instanceDrain, formatted))
    } else {
      if (state.drain) {
        drainPromises.push(invokeDrain(state.drain, formatted))
      }
      if (state.pluginRunner.hasDrain) {
        drainPromises.push(state.pluginRunner.runDrain({ event: formatted }))
      }
    }
    if (drainPromises.length > 0 && waitUntil) {
      waitUntil(Promise.all(drainPromises).then(deliverPendingDrains))
    }
  }

  return formatted
}

/**
 * The redaction policy `initLogger()` resolved, which every emitted wide event goes through:
 * the app's `redact` option, or the built-in patterns in production when it is unset.
 * `undefined` when redaction is off or `initLogger()` has not run.
 *
 * For integrations that capture values outside the wide event and need them redacted before
 * reshaping them, such as truncating a tool result: pass the config to `redactEvent()`.
 * A `redact` option given to one framework middleware (`evlog({ redact })` in Hono or Express)
 * is not global and is not returned here.
 *
 * @example
 * import { getRedactConfig, redactEvent } from 'evlog/toolkit'
 *
 * const redact = getRedactConfig()
 * const fields = { tool: { arguments: args } }
 * log.set(redact ? redactEvent(fields, redact) : fields)
 */
export function getRedactConfig(): Readonly<RedactConfig> | undefined {
  return state.redact
}

/**
 * Apply the global `redact` config to a wide event built outside the logger,
 * such as a client event received by the ingest endpoint. Returns the event
 * unchanged when redaction is off.
 * @internal
 */
export function redactWithGlobalConfig(event: WideEvent): WideEvent {
  if (!state.redact) return event
  const redacted = redactEvent(event, state.redact) as WideEvent
  markGloballyRedacted(redacted)
  return redacted
}

/**
 * Write an emitted wide event to the console, honoring `silent`, `pretty` and
 * `stringify`. Runners call it once enrichers have run.
 * @internal
 */
export function outputWideEvent(event: WideEvent, silent = state.silent): void {
  if (silent) return
  if (state.pretty) {
    prettyPrintWideEvent(event)
  } else if (state.stringify) {
    writeOwnOutput(() => console[getConsoleMethod(event.level)](JSON.stringify(event)))
  } else {
    writeOwnOutput(() => console[getConsoleMethod(event.level)](event))
  }
}

function emitTaggedLog(level: LogLevel, tag: string, message: string): void {
  if (!state.enabled) return

  if (state.pretty && !state.silent) {
    if (!isLevelEnabled(level, state.minLevel)) {
      return
    }
    if (!shouldSample(level)) {
      return
    }

    if (isBrowser()) {
      const levelColor = getCssLevelColor(level)
      const timestamp = isoNow().slice(11, 23)
      console.log(
        `%c${timestamp}%c %c[${escapeFormatString(tag)}]%c ${escapeFormatString(message)}`,
        cssColors.dim,
        cssColors.reset,
        levelColor,
        cssColors.reset,
      )
    } else {
      const color = getLevelColor(level)
      const timestamp = isoNow().slice(11, 23)
      writeOwnOutput(() => console.log(`${colors.dim}${timestamp}${colors.reset} ${color}[${escapeControlChars(tag)}]${colors.reset} ${escapeControlChars(message)}`))
    }

    return
  }
  emitWideEvent(level, { tag, message })
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return String(value)
  }
  if (Array.isArray(value)) {
    return JSON.stringify(value)
  }
  if (isPlainObject(value)) {
    const pairs: string[] = []
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined && v !== null) {
        if (typeof v === 'object') {
          pairs.push(`${k}=${JSON.stringify(v)}`)
        } else {
          pairs.push(`${k}=${v}`)
        }
      }
    }
    return pairs.join(' ')
  }
  return String(value)
}

function formatCost(cost: number): string {
  if (cost < 0.01) return `$${cost.toFixed(6)}`
  if (cost < 1) return `$${cost.toFixed(4)}`
  return `$${cost.toFixed(2)}`
}

interface TreeEntry {
  key: string
  value: string
  children?: string[]
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.every(item => typeof item === 'string') ? value : undefined
}

interface ToolUsageEntry {
  name: string
  durationMs: number
  success: boolean
  error?: string
}

function isToolUsageEntry(value: unknown): value is ToolUsageEntry {
  return isPlainObject(value)
    && typeof value.name === 'string'
    && typeof value.durationMs === 'number'
    && typeof value.success === 'boolean'
}

function asToolUsageArray(value: unknown): ToolUsageEntry[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.every(isToolUsageEntry) ? value : undefined
}

interface ToolCallEntry {
  name: string
  input: unknown
}

function serializeToolInput(input: unknown): string {
  if (typeof input === 'string') return input
  const seen = new WeakSet<object>()
  try {
    const serialized = JSON.stringify(input, (_key, value) => {
      if (typeof value === 'bigint') return value.toString()
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[Circular]'
        seen.add(value)
      }
      return value
    })
    return serialized ?? ''
  } catch {
    return '[unserializable tool input]'
  }
}

function isToolCallEntry(value: unknown): value is ToolCallEntry {
  return isPlainObject(value) && typeof value.name === 'string' && 'input' in value
}

function asToolCallArray(value: unknown): ToolCallEntry[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.every(isToolCallEntry) ? value : undefined
}

const CAPTURED_LINE_MAX_LENGTH = 160
const CAPTURED_MAX_LINES = 8

function asCapturedLines(value: unknown): string[] | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined
  const lines = value.split('\n').map((line) => {
    return line.length > CAPTURED_LINE_MAX_LENGTH ? `${line.slice(0, CAPTURED_LINE_MAX_LENGTH)}…` : line
  })
  if (lines.length > CAPTURED_MAX_LINES) {
    lines.length = CAPTURED_MAX_LINES
    lines.push(`+${value.split('\n').length - CAPTURED_MAX_LINES} more lines (full text in the event)`)
  }
  return lines
}

function buildAIEntries(ai: Record<string, unknown>): TreeEntry[] {
  const entries: TreeEntry[] = []

  const headerParts: string[] = []
  if (ai.model) {
    let m = String(ai.model)
    if (ai.provider) m += ` (${ai.provider})`
    headerParts.push(m)
  }
  if (ai.calls) {
    const calls = asNumber(ai.calls)
    if (calls !== undefined) headerParts.push(`${calls} call${calls > 1 ? 's' : ''}`)
  }
  const steps = asNumber(ai.steps)
  if (steps !== undefined && steps > 1) headerParts.push(`${steps} steps`)
  entries.push({ key: 'ai', value: headerParts.join(' · ') })

  const inputTokens = asNumber(ai.inputTokens)
  const outputTokens = asNumber(ai.outputTokens)
  const totalTokens = asNumber(ai.totalTokens)
  if (inputTokens !== undefined && outputTokens !== undefined) {
    let tokLine = `${inputTokens} in → ${outputTokens} out`
    if (totalTokens) tokLine += ` (${totalTokens} total)`
    const extras: string[] = []
    if (ai.cacheReadTokens) extras.push(`${ai.cacheReadTokens} cache read`)
    if (ai.cacheWriteTokens) extras.push(`${ai.cacheWriteTokens} cache write`)
    if (ai.reasoningTokens) extras.push(`${ai.reasoningTokens} reasoning`)
    if (extras.length) tokLine += ` · ${extras.join(' · ')}`
    entries.push({ key: 'ai.tokens', value: tokLine })
  }

  const msFirst = asNumber(ai.msToFirstChunk)
  const msFinish = asNumber(ai.msToFinish)
  const tps = asNumber(ai.tokensPerSecond)
  if (msFirst !== undefined || msFinish !== undefined) {
    const parts: string[] = []
    if (msFirst !== undefined) parts.push(`${formatDuration(msFirst)} to first chunk`)
    if (msFinish !== undefined) parts.push(`${formatDuration(msFinish)} total`)
    let streamLine = parts.join(' → ')
    if (tps) streamLine += ` · ${tps} tok/s`
    entries.push({ key: 'ai.streaming', value: streamLine })
  }

  const cost = asNumber(ai.costUsd)
  const estimatedCost = asNumber(ai.estimatedCost)
  if (cost !== undefined && estimatedCost !== undefined) {
    entries.push({ key: 'ai.cost', value: `${formatCost(cost)} charged · ~${formatCost(estimatedCost)} estimated` })
  } else if (cost !== undefined) {
    entries.push({ key: 'ai.cost', value: formatCost(cost) })
  } else if (estimatedCost !== undefined) {
    entries.push({ key: 'ai.cost', value: formatCost(estimatedCost) })
  }

  const totalDurationMs = asNumber(ai.totalDurationMs)
  if (totalDurationMs !== undefined) {
    entries.push({ key: 'ai.totalDuration', value: formatDuration(totalDurationMs) })
  }

  // Tools — merged from toolCalls (middleware) + tools (telemetry)
  const toolCalls = Array.isArray(ai.toolCalls) ? ai.toolCalls : undefined
  const tools = asToolUsageArray(ai.tools)
  const toolCallEntries = toolCalls ? asToolCallArray(toolCalls) : undefined
  const hasInputs = toolCallEntries !== undefined && toolCallEntries.length > 0

  if (tools?.length) {
    const children = tools.map((t, idx) => {
      const mark = t.success ? '✓' : '✗'
      let line = `${t.name} ${formatDuration(t.durationMs)} ${mark}`
      if (t.error) line += ` ${t.error}`
      if (hasInputs && toolCallEntries && idx < toolCallEntries.length) {
        const tc = toolCallEntries[idx]
        const inputStr = serializeToolInput(tc.input)
        const truncated = inputStr.length > 100 ? `${inputStr.slice(0, 100)}…` : inputStr
        line += ` ${truncated}`
      }
      return line
    })
    entries.push({ key: 'ai.tools', value: '', children })
  } else if (toolCalls?.length) {
    if (toolCallEntries?.length) {
      const children = toolCallEntries.map((tc) => {
        const inputStr = serializeToolInput(tc.input)
        const truncated = inputStr.length > 100 ? `${inputStr.slice(0, 100)}…` : inputStr
        return `${tc.name}(${truncated})`
      })
      entries.push({ key: 'ai.tools', value: '', children })
    } else {
      const names = asStringArray(toolCalls)
      if (names?.length) entries.push({ key: 'ai.tools', value: names.join(', ') })
    }
  }

  const stepsUsage = Array.isArray(ai.stepsUsage)
    ? ai.stepsUsage.filter(isPlainObject)
    : undefined
  if (stepsUsage?.length) {
    const firstModel = stepsUsage[0]?.model
    const allSameModel = firstModel !== undefined && stepsUsage.every(s => s.model === firstModel)
    const children = stepsUsage.map((s) => {
      const prefix = allSameModel ? '' : `${String(s.model)} `
      let line = `${prefix}${s.inputTokens} in → ${s.outputTokens} out`
      const stepTools = asStringArray(s.toolCalls)
      if (stepTools?.length) line += ` [${stepTools.join(', ')}]`
      return line
    })
    entries.push({ key: 'ai.steps', value: '', children })
  } else if (steps !== undefined && steps > 1) {
    entries.push({ key: 'ai.steps', value: String(steps) })
  }

  // Captured prompt and output — one console line per message block,
  // truncated here. The full text stays in the wide event for drains.
  const promptLines = asCapturedLines(ai.prompt)
  if (promptLines) entries.push({ key: 'ai.prompt', value: '', children: promptLines })
  const outputLines = asCapturedLines(ai.output)
  if (outputLines) entries.push({ key: 'ai.output', value: '', children: outputLines })

  const embedding = isPlainObject(ai.embedding) ? ai.embedding : undefined
  if (embedding) {
    const parts: string[] = []
    if (embedding.model) parts.push(String(embedding.model))
    parts.push(`${embedding.tokens} tokens`)
    if (embedding.dimensions) parts.push(`${embedding.dimensions}d`)
    if (embedding.count) parts.push(`${embedding.count} items`)
    entries.push({ key: 'ai.embedding', value: parts.join(' · ') })
  }

  if (ai.finishReason) entries.push({ key: 'ai.finishReason', value: String(ai.finishReason) })
  if (ai.error) entries.push({ key: 'ai.error', value: String(ai.error) })
  if (ai.responseId) entries.push({ key: 'ai.responseId', value: String(ai.responseId) })

  return entries
}

/** Field and AI entries hold no colour codes of their own, so every string in them is escaped. */
function escapeTreeEntry(entry: TreeEntry): TreeEntry {
  return {
    key: escapeControlChars(entry.key),
    value: escapeControlChars(entry.value),
    children: entry.children?.map(escapeControlChars),
  }
}

function flushPrettyLines(lines: string[]): void {
  if (lines.length === 0) return
  if (
    nativeStdoutWrite
    && !isBrowser()
    && process.env.VITEST !== 'true'
  ) {
    writeOwnOutput(() => nativeStdoutWrite(`${lines.join('\n')}\n`))
    return
  }
  writeOwnOutput(() => console.log(lines.join('\n')))
}

let prettyErrorCount = 0

function prettyPrintWideEvent(event: Record<string, unknown>): void {
  const { timestamp, level, service, environment, version, ...rest } = event
  const ts = typeof timestamp === 'string' ? timestamp.slice(11, 23) : ''
  const levelLabel = typeof level === 'string' ? level : 'info'
  const browser = isBrowser()
  const lines: string[] = []
  const writeLine = (...args: unknown[]) => {
    if (browser) {
      console.log(...args)
      return
    }
    const [line] = args
    if (typeof line === 'string') lines.push(line)
  }

  const parts: string[] = []
  const styles: string[] = []

  if (browser) {
    const lc = getCssLevelColor(levelLabel)
    parts.push(`%c${ts}%c %c${levelLabel.toUpperCase()}%c %c[${escapeFormatString(String(service))}]%c`)
    styles.push(cssColors.dim, cssColors.reset, lc, cssColors.reset, cssColors.cyan, cssColors.reset)
  } else {
    const lc = getLevelColor(levelLabel)
    parts.push(`${colors.dim}${ts}${colors.reset} ${lc}${levelLabel.toUpperCase()}${colors.reset} ${colors.cyan}[${escapeControlChars(String(service))}]${colors.reset}`)
  }

  if (rest.method && rest.path) {
    parts.push(browser ? ` ${escapeFormatString(String(rest.method))} ${escapeFormatString(String(rest.path))}` : ` ${escapeControlChars(String(rest.method))} ${escapeControlChars(String(rest.path))}`)
    delete rest.method
    delete rest.path
  }

  if (rest.status) {
    const statusCode = asNumber(rest.status) ?? Number(rest.status)
    const sc = browser
      ? (statusCode >= 400 ? cssColors.red : cssColors.green)
      : (statusCode >= 400 ? colors.red : colors.green)
    if (browser) {
      parts.push(` %c${rest.status}%c`)
      styles.push(sc, cssColors.reset)
    } else {
      parts.push(` ${sc}${escapeControlChars(String(rest.status))}${colors.reset}`)
    }
    delete rest.status
  }

  if (rest.duration) {
    if (browser) {
      parts.push(` %c${escapeFormatString(`in ${rest.duration}`)}%c`)
      styles.push(cssColors.dim, cssColors.reset)
    } else {
      parts.push(` ${colors.dim}in ${escapeControlChars(String(rest.duration))}${colors.reset}`)
    }
    delete rest.duration
  }
  delete rest.durationMs

  writeLine(parts.join(''), ...styles)

  const aiData = isPlainObject(rest.ai) ? rest.ai : undefined
  if (aiData) {
    delete rest.ai
  }

  const errorData = rest.error
  if (errorData !== undefined) {
    delete rest.error
  }

  const restEntries = Object.entries(rest).filter(([_, v]) => v !== undefined)
  const aiEntries = aiData ? buildAIEntries(aiData) : []
  const errorEntries = errorData !== undefined
    ? buildErrorEntries(errorData, state.prettyError)
    : []
  const fieldEntries: TreeEntry[] = [
    ...restEntries.map(([key, value]) => ({ key, value: formatValue(value) })),
    ...aiEntries,
  ]
  const contextEntries = browser ? fieldEntries : fieldEntries.map(escapeTreeEntry)
  const allEntries: TreeEntry[] = errorEntries.length > 0
    ? [...errorEntries, ...contextEntries]
    : contextEntries

  for (let i = 0; i < allEntries.length; i++) {
    const entry = allEntries[i]
    if (!entry) continue

    const { children } = entry
    const hasChildren = children !== undefined && children.length > 0
    const isLast = i === allEntries.length - 1 && !hasChildren
    const prefix = isLast ? '└─' : '├─'

    if (browser) {
      const val = entry.value ? ` ${escapeFormatString(entry.value)}` : ''
      writeLine(`  %c${prefix}%c %c${escapeFormatString(entry.key)}:%c${val}`, cssColors.dim, cssColors.reset, cssColors.cyan, cssColors.reset)
    } else {
      const val = entry.value ? ` ${entry.value}` : ''
      writeLine(`  ${colors.dim}${prefix}${colors.reset} ${colors.cyan}${entry.key}:${colors.reset}${val}`)
    }

    if (hasChildren && children) {
      const isLastEntry = i === allEntries.length - 1
      const connector = isLastEntry ? ' ' : '│'
      for (let j = 0; j < children.length; j++) {
        const child = children[j]
        if (child === undefined) continue
        if (child === PRETTY_ERROR_TREE_SPACER) {
          writeLine(`  ${colors.dim}${connector}${colors.reset}`)
          continue
        }
        const isLastChild = j === children.length - 1
        const childPrefix = isLastChild ? '└─' : '├─'
        if (child === '') {
          writeLine('')
          continue
        }
        if (browser) {
          writeLine(`  %c${connector}  ${childPrefix}%c ${escapeFormatString(child)}`, cssColors.dim, cssColors.reset)
        } else if (child.startsWith(' ') || child.startsWith('\x1B')) {
          writeLine(`  ${colors.dim}${connector}${colors.reset}${child}`)
        } else {
          writeLine(`  ${colors.dim}${connector}  ${childPrefix}${colors.reset} ${child}`)
        }
      }
    }
  }

  if (!browser && lines.length > 0) {
    flushPrettyLines(lines)
    if (nativeStdoutWrite && process.env.VITEST !== 'true' && isErrorWideEvent(event) && programStatusEnabled(process.env, process.stdout)) {
      prettyErrorCount += 1
      const status = encodeProgramStatus(errorStatus(event, prettyErrorCount))
      writeOwnOutput(() => nativeStdoutWrite(status))
    }
  }
}

function createLogMethod(level: LogLevel) {
  return function logMethod(tagOrEvent: string | Error | Record<string, unknown>, message?: string, ...args: unknown[]): void {
    if (typeof tagOrEvent === 'string') {
      if (message === undefined) {
        emitTaggedLog(level, 'log', formatMessage(tagOrEvent, args))
      } else if (hasMessageSpecifiers(tagOrEvent)) {
        // A specifier in the first string marks a pino-style format string,
        // not a tag: `log.info('user %s', name)` must not log the name as a tag.
        emitTaggedLog(level, 'log', formatMessage(tagOrEvent, [message, ...args]))
      } else {
        emitTaggedLog(level, tagOrEvent, formatMessage(message, args))
      }
    } else if (tagOrEvent instanceof Error) {
      emitWideEvent(level, { error: serializeError(tagOrEvent) })
    } else if (typeof tagOrEvent === 'object') {
      emitWideEvent(level, serializeErrorsIn(tagOrEvent) as Record<string, unknown>)
    } else {
      emitTaggedLog(level, 'log', String(tagOrEvent))
    }
  }
}

/**
 * Simple logging API - as easy as console.log
 *
 * @example
 * ```ts
 * log.info('auth', 'User logged in')
 * log.error({ action: 'payment', error: 'failed' })
 * ```
 */
const _log: Log = {
  info: createLogMethod('info'),
  error: createLogMethod('error'),
  warn: createLogMethod('warn'),
  debug: createLogMethod('debug'),
  fatal: createLogMethod('fatal'),
  trace: createLogMethod('trace'),
}

export { _log as log }

/**
 * Drop-in default export for projects migrating from pino or consola:
 * `import logger from 'evlog'` prints immediately, with no `initLogger()` call.
 *
 * This is the bare {@link log} API, not a `createLogger` scope: every call
 * outputs right away and there is no accumulation or `emit()`. For wide events
 * with drains and sampling, keep `initLogger()` + `createLogger()`.
 */
export default _log

function createTaggedMethod(level: LogLevel, tag: string) {
  return function taggedMethod(message: string, ...args: unknown[]): void {
    emitTaggedLog(level, tag, formatMessage(message, args))
  }
}

/**
 * Bind a tag to the simple {@link log} API, the evlog name for consola's
 * `consola.withTag(tag)`. Every call prints under `tag`, so a message is never
 * read as a tag, even when it holds a `%s` specifier.
 *
 * @example
 * ```ts
 * const log = withTag('checkout')
 * log.info('cart loaded with %d items', 3)
 * ```
 */
export function withTag(tag: string): TaggedLog {
  return {
    info: createTaggedMethod('info', tag),
    error: createTaggedMethod('error', tag),
    warn: createTaggedMethod('warn', tag),
    debug: createTaggedMethod('debug', tag),
    fatal: createTaggedMethod('fatal', tag),
    trace: createTaggedMethod('trace', tag),
  }
}

const noopAudit = Object.assign(() => {}, { deny: () => {} }) as AuditMethod
/**
 * @internal Accepts every call and emits nothing; reused wherever logging must not fail the caller.
 * `fork` still runs `fn`, because the work belongs to the caller, not to the log. With no wide
 * event to record a failure, `fork` reports it on the console and resolves, as `log.fork()` never rejects.
 */
export const noopLogger: ForkableLogger = {
  set() {},
  setLevel() {},
  discard() {},
  error() {},
  fatal() {},
  info() {},
  warn() {},
  debug() {},
  trace() {},
  emit() {
    return null
  },
  getContext() {
    return {}
  },
  fork(label, fn) {
    return Promise.resolve().then(fn).then(() => {}, (err: unknown) => {
      console.error(`[evlog] log.fork() work "${label}" failed:`, err)
    })
  },
  audit: noopAudit,
}

/** @internal What a logger knows beyond its context, as JSON-safe values. */
export interface LoggerState {
  startTime: number
  hasError: boolean
  hasFatal: boolean
  hasWarn: boolean
  manualLevel?: LogLevel
  discarded: boolean
}

/** @internal */
export function freshLoggerState(startTime = Date.now()): LoggerState {
  return { startTime, hasError: false, hasFatal: false, hasWarn: false, discarded: false }
}

/**
 * @internal Options for createLogger that are not part of the public API.
 */
interface CreateLoggerInternalOptions {
  /**
   * When true, the global drain is skipped on emit.
   * Used by framework middleware that runs its own enrich+drain pipeline.
   */
  _deferDrain?: boolean
  /** Shared with the integration that drains the event; only read when `_deferDrain` is set. */
  _drainWindow?: DrainWindow
  /** Owned by an integration that saves the logger and continues it in another process. */
  _state?: LoggerState
  /**
   * @see {@link RequestLoggerOptions.waitUntil}
   */
  waitUntil?: (promise: Promise<unknown>) => void
}

type CreateLoggerOptions = LoggerInstanceOptions & CreateLoggerInternalOptions

function resolveInstanceEnv(options?: LoggerInstanceOptions): Partial<EnvironmentContext> | undefined {
  if (!options) return undefined
  const { env, service, environment } = options
  const definedEnv = env
    ? (Object.fromEntries(
      Object.entries(env).filter(([, value]) => value !== undefined),
    ) as Partial<EnvironmentContext>)
    : undefined
  if (
    (!definedEnv || Object.keys(definedEnv).length === 0) &&
    service === undefined &&
    environment === undefined
  ) {
    return undefined
  }
  return {
    ...definedEnv,
    ...(service !== undefined ? { service } : {}),
    ...(environment !== undefined ? { environment } : {}),
  }
}

/**
 * Create a scoped logger for building wide events.
 * Use this for any context: workflows, jobs, scripts, queues, etc.
 *
 * After `emit()` (including when sampling returns `null`), the logger is sealed and
 * further mutations log `[evlog]` warnings. Standalone loggers do not have `fork`;
 * that method is only attached by supported framework integrations.
 *
 * @example
 * ```ts
 * const log = createLogger({ jobId: job.id, queue: 'emails' })
 * log.set({ batch: { size: 50, processed: 12 } })
 * log.emit()
 * ```
 */
export function createLogger<T extends object = Record<string, unknown>>(initialContext: Record<string, unknown> = {}, internalOptions?: CreateLoggerOptions): AuditableLogger<T> {
  if (!state.enabled) return noopLogger as unknown as AuditableLogger<T>

  const deferDrain = internalOptions?._deferDrain ?? false
  const drainWindow = deferDrain ? internalOptions?._drainWindow ?? { started: false } : undefined
  const waitUntil = internalOptions?.waitUntil
  const instanceDrain = internalOptions?.drain
  const instanceMinLevel = internalOptions?.minLevel
  const instanceSampling = internalOptions?.sampling
  const instanceEnv = resolveInstanceEnv(internalOptions)
  const instanceClock = internalOptions?.clock
  const instanceSilent = internalOptions?.silent
  const own = internalOptions?._state ?? freshLoggerState(instanceClock?.())
  const context: Record<string, unknown> = { ...(serializeErrorsIn(initialContext) as Record<string, unknown>) }
  if (internalOptions?.idGenerator && context.requestId === undefined) {
    context.requestId = internalOptions.idGenerator()
  }
  let emitted = false
  let pendingWideEvent: WideEvent | null = null

  function addLog(level: RequestLogEntry['level'], message: string): void {
    if (!Array.isArray(context.requestLogs)) {
      context.requestLogs = []
    }
    (context.requestLogs as unknown[]).push({
      level,
      message,
      timestamp: instanceClock ? new Date(instanceClock()).toISOString() : isoNow(),
    })
  }

  const auditMethod = function audit(input: AuditInput): void {
    if (emitted) {
      warnPostEmit('log.audit()', `Audit dropped: action=${input.action}.`)
      return
    }
    const fields = buildAuditFields(input)
    if (!isPlainRecord(context.audit)) {
      context.audit = fields as unknown as Record<string, unknown>
    } else {
      mergeInto(writableChild(context, 'audit'), fields as unknown as Record<string, unknown>)
    }
    context._auditForceKeep = true
  } as AuditMethod<T>

  auditMethod.deny = function deny(reason: string, input: Omit<AuditInput, 'outcome' | 'reason'>): void {
    auditMethod({ ...input, outcome: 'denied', reason })
  }

  return {
    audit: auditMethod,
    set(data: FieldContext<T>): void {
      if (emitted) {
        const record = data as Record<string, unknown>
        if (
          pendingWideEvent
          && drainWindow
          && !drainWindow.started
          && isAiOnlyFieldUpdate(record)
        ) {
          mergeInto(pendingWideEvent as Record<string, unknown>, record)
          return
        }
        const keys = Object.keys(record)
        warnPostEmit('log.set()', `Keys dropped: ${keys.length ? keys.join(', ') : '(empty)'}.`)
        return
      }
      mergeFields(context, data as Record<string, unknown>)
    },

    setLevel(level: LogLevel): void {
      if (emitted) {
        warnPostEmit('log.setLevel()', `Level dropped: ${level}.`)
        return
      }
      own.manualLevel = level
    },

    discard(): void {
      if (emitted) {
        warnPostEmit('log.discard()', 'Ignoring discard.')
        return
      }
      own.discarded = true
    },

    error(error: Error | string, errorContext?: FieldContext<T>): void {
      if (emitted) {
        const keys = errorContext
          ? [...Object.keys(errorContext as Record<string, unknown>), 'error']
          : ['error']
        warnPostEmit('log.error()', `Keys dropped: ${keys.join(', ')}.`)
        return
      }
      own.hasError = true
      const err = typeof error === 'string' ? new Error(error) : error

      if (errorContext) {
        mergeFields(context, errorContext as Record<string, unknown>)
      }

      const errorObj = serializeError(err)

      if (isPlainRecord(context.error)) {
        mergeInto(writableChild(context, 'error'), errorObj)
      } else {
        context.error = errorObj
      }
    },

    fatal(message: string, fatalContext?: FieldContext<T>): void {
      if (emitted) {
        const keys = fatalContext
          ? ['message', ...Object.keys(fatalContext as Record<string, unknown>).filter(k => k !== 'requestLogs')]
          : ['message']
        warnPostEmit('log.fatal()', `Keys dropped: ${keys.join(', ')}.`)
        return
      }
      own.hasFatal = true
      addLog('fatal', message)
      if (fatalContext) {
        const { requestLogs: _, ...rest } = fatalContext as Record<string, unknown>
        mergeFields(context, rest)
      }
    },

    info(message: string, infoContext?: FieldContext<T>): void {
      if (emitted) {
        const keys = infoContext
          ? ['message', ...Object.keys(infoContext as Record<string, unknown>).filter(k => k !== 'requestLogs')]
          : ['message']
        warnPostEmit('log.info()', `Keys dropped: ${keys.join(', ')}.`)
        return
      }
      addLog('info', message)
      if (infoContext) {
        const { requestLogs: _, ...rest } = infoContext as Record<string, unknown>
        mergeFields(context, rest)
      }
    },

    warn(message: string, warnContext?: FieldContext<T>): void {
      if (emitted) {
        const keys = warnContext
          ? ['message', ...Object.keys(warnContext as Record<string, unknown>).filter(k => k !== 'requestLogs')]
          : ['message']
        warnPostEmit('log.warn()', `Keys dropped: ${keys.join(', ')}.`)
        return
      }
      own.hasWarn = true
      addLog('warn', message)
      if (warnContext) {
        const { requestLogs: _, ...rest } = warnContext as Record<string, unknown>
        mergeFields(context, rest)
      }
    },

    debug(message: string, debugContext?: FieldContext<T>): void {
      if (emitted) {
        const keys = debugContext
          ? ['message', ...Object.keys(debugContext as Record<string, unknown>).filter(k => k !== 'requestLogs')]
          : ['message']
        warnPostEmit('log.debug()', `Keys dropped: ${keys.join(', ')}.`)
        return
      }
      addLog('debug', message)
      if (debugContext) {
        const { requestLogs: _, ...rest } = debugContext as Record<string, unknown>
        mergeFields(context, rest)
      }
    },

    trace(message: string, traceContext?: FieldContext<T>): void {
      if (emitted) {
        const keys = traceContext
          ? ['message', ...Object.keys(traceContext as Record<string, unknown>).filter(k => k !== 'requestLogs')]
          : ['message']
        warnPostEmit('log.trace()', `Keys dropped: ${keys.join(', ')}.`)
        return
      }
      addLog('trace', message)
      if (traceContext) {
        const { requestLogs: _, ...rest } = traceContext as Record<string, unknown>
        mergeFields(context, rest)
      }
    },

    emit(overrides?: FieldContext<T> & { _forceKeep?: boolean, _durationMs?: number, _defaultLevel?: LogLevel }): WideEvent | null {
      if (emitted) {
        warnPostEmit('log.emit()', 'Ignoring duplicate emit.')
        return null
      }

      const durationMs = overrides?._durationMs ?? (instanceClock ? Math.max(0, instanceClock() - own.startTime) : elapsedMs(own.startTime))
      const level: LogLevel = own.manualLevel ?? (own.hasFatal ? 'fatal' : own.hasError ? 'error' : overrides?._defaultLevel ?? (own.hasWarn ? 'warn' : 'info'))

      // Audit records are compliance evidence and stay force-kept, so read the
      // flag before discard decides whether the event is dropped.
      const auditForceKeep = consumeAuditForceKeep(context)
      if (own.discarded && !auditForceKeep && !own.hasError && !own.hasFatal && level !== 'error' && level !== 'fatal') {
        emitted = true
        pendingWideEvent = null
        return null
      }

      const activeSampling = instanceSampling ?? state.sampling
      // error and fatal are checked by level, not through the floor, so an untyped floor ('WARN', 'fatal') cannot drop them.
      const floor = instanceMinLevel ?? activeSampling.minLevel
      if (!auditForceKeep && level !== 'error' && level !== 'fatal' && floor && !isLevelEnabled(level, floor)) {
        emitted = true
        pendingWideEvent = null
        return null
      }

      let forceKeep = false
      if (own.discarded || overrides?._forceKeep) {
        forceKeep = true
      } else if (auditForceKeep) {
        forceKeep = true
      } else if (activeSampling.keep?.length) {
        const status = (overrides as Record<string, unknown> | undefined)?.status ?? context.status
        forceKeep = shouldKeep({
          status: status as number | undefined,
          duration: durationMs,
          path: context.path as string | undefined,
          method: context.method as string | undefined,
          context,
        }, activeSampling)
      }

      if (!forceKeep && !shouldSample(level, activeSampling)) {
        emitted = true
        pendingWideEvent = null
        return null
      }

      if (overrides) {
        const obj = serializeErrorsIn(overrides) as Record<string, unknown>
        for (const key in obj) {
          if (key !== '_forceKeep' && key !== '_durationMs' && key !== '_defaultLevel') context[key] = obj[key]
        }
      }
      context.durationMs = durationMs
      context.duration = formatDuration(durationMs)

      const wide = emitWideEvent(level, context, {
        deferDrain,
        ownsEvent: true,
        waitUntil,
        drain: instanceDrain,
        env: instanceEnv,
        clock: instanceClock,
        silent: instanceSilent,
      })
      emitted = true
      pendingWideEvent = wide
      return wide
    },

    getContext(): FieldContext<T> & Record<string, unknown> {
      return { ...context } as FieldContext<T> & Record<string, unknown>
    },
  }
}

/**
 * Create a request-scoped logger for building wide events.
 * Convenience wrapper around `createLogger` that pre-populates HTTP request fields.
 *
 * @example
 * ```ts
 * const log = createRequestLogger({ method: 'POST', path: '/checkout' })
 * log.set({ user: { id: '123' } })
 * log.set({ cart: { items: 3 } })
 * log.emit()
 * ```
 *
 * @example Cloudflare Workers — pass `waitUntil` so `initLogger({ drain })` completes after the response:
 * ```ts
 * export default {
 *   async fetch(request, env, ctx) {
 *     const log = createRequestLogger({
 *       method: request.method,
 *       path: new URL(request.url).pathname,
 *       waitUntil: ctx.waitUntil.bind(ctx),
 *     })
 *     log.emit()
 *     return new Response('ok')
 *   },
 * }
 * ```
 */
export function createRequestLogger<T extends object = Record<string, unknown>>(options: RequestLoggerOptions = {}, internalOptions?: CreateLoggerInternalOptions): AuditableLogger<T> {
  const { method, path, requestId, operation, waitUntil: optionsWaitUntil, idGenerator, drain, minLevel, service, environment, env, sampling, clock, silent } = options
  const initial: Record<string, unknown> = {}
  if (method !== undefined) initial.method = method
  if (path !== undefined) initial.path = path
  if (requestId !== undefined) initial.requestId = requestId
  if (operation !== undefined) initial.operation = operation
  return createLogger<T>(initial, {
    ...internalOptions,
    idGenerator,
    drain,
    minLevel,
    service,
    environment,
    env,
    sampling,
    clock,
    silent,
    waitUntil: internalOptions?.waitUntil ?? optionsWaitUntil,
  })
}

/**
 * {@link createLogger} under pino's `logger.child(bindings)` name. The bindings
 * become the initial context of one wide event: calls accumulate until `emit()`
 * instead of printing a line each, as pino's child logger does.
 *
 * @example
 * ```ts
 * const log = child({ module: 'billing' })
 * log.set({ invoiceId: 'inv_42' })
 * log.emit()
 * ```
 */
export function child<T extends object = Record<string, unknown>>(bindings: Record<string, unknown>, options?: LoggerInstanceOptions): AuditableLogger<T> {
  return createLogger<T>(bindings, options)
}

export function getEnvironment(): EnvironmentContext {
  return { ...state.env }
}

// eslint-disable-next-line @typescript-eslint/naming-convention
declare const __EVLOG_CONFIG__: import('./types').LoggerConfig | undefined

// The literal is JSON, so its redact patterns arrive as `{ source, flags }`. A copy of
// evlog loaded after the shared state was initialized, by a Nitro plugin or another
// copy, must not reset its drain, plugins and redaction to the literal.
if (typeof __EVLOG_CONFIG__ !== 'undefined' && !isLoggerInitialized()) {
  const { redact } = __EVLOG_CONFIG__
  initLogger(redact && typeof redact === 'object'
    ? { ...__EVLOG_CONFIG__, redact: normalizeRedactConfig(redact as Record<string, unknown>) }
    : __EVLOG_CONFIG__)
}
