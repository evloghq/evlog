import type { AuditActionDefinition, AuditTarget } from './types'
import { defineAuditAction, type AuditInput } from './audit-action'
import { EvlogError } from './error'
import { isEvlogError } from './shared/error-brand'
import { isDev } from './utils'

/**
 * Static metadata for a single entry in an error catalog.
 *
 * `message` is either a constant string or a function that receives required
 * params at the call site (typed). All other fields are templated defaults
 * that can be overridden at the call site.
 */
export interface ErrorCatalogEntry {
  /** HTTP status code. Leave unset for an error that is not an HTTP response. */
  status?: number
  /**
   * Either a constant string or a typed function whose params become required
   * arguments at the call site (`factory({ available, required })`).
   */
  message: string | ((params: never) => string)
  /** Why this error occurred (technical reason). */
  why?: string
  /** Actionable fix shown to the user. */
  fix?: string
  /** Link to documentation. Wins over the catalog's `link` option. */
  link?: string
  /** Free-form metadata for grouping / filtering (not surfaced on the wire). */
  tags?: readonly string[]
  /**
   * Payload sent to the client, like `createError({ data })`. Shallow-merged
   * with call-site `data` (call-site wins).
   */
  data?: Record<string, unknown>
  /**
   * Definition-only metadata for the code that throws or translates the error,
   * such as a JSON-RPC code or a CLI exit code. Read from the factory or from
   * `error.definition.meta`; never logged or sent to the client.
   */
  meta?: Record<string, unknown>
  /**
   * Backend-only context defaults. Merged with call-site `internal` (call-site wins).
   */
  internal?: Record<string, unknown>
}

/**
 * Subset of {@link import('./types').ErrorOptions} that callers may override
 * when invoking a catalog factory. `code` is always derived from the catalog
 * and intentionally excluded — pass `cause` here for error chaining.
 */
export interface ErrorFactoryOverrides {
  message?: string
  status?: number
  why?: string
  fix?: string
  link?: string
  data?: Record<string, unknown>
  internal?: Record<string, unknown>
  cause?: Error
}

/** @internal Extract the params object type from a templated message function. */
type MessageParams<TMessage> = TMessage extends (params: infer P) => string ? P : Record<string, never>

/**
 * Call-site argument type for a catalog factory:
 * - if `message` is a function: required params object merged with overrides
 * - if `message` is a string: optional overrides only
 */
export type ErrorFactoryOpts<TEntry extends ErrorCatalogEntry> =
  TEntry['message'] extends (params: infer _P) => string
    ? MessageParams<TEntry['message']> & ErrorFactoryOverrides
    : ErrorFactoryOverrides

/** @internal When message is a string, the call-site argument is optional. */
type FactoryArgs<TEntry extends ErrorCatalogEntry> =
  TEntry['message'] extends (params: never) => string
    ? [opts: ErrorFactoryOpts<TEntry>]
    : [opts?: ErrorFactoryOpts<TEntry>]

/**
 * An {@link EvlogError} built by a catalog factory. `definition` is the factory
 * that built it, so a translation point can read the entry's `status`, `meta`
 * and guidance from a caught error.
 */
export interface CatalogError<TCode extends string = string, TEntry extends ErrorCatalogEntry = ErrorCatalogEntry> extends EvlogError {
  readonly code: TCode
  readonly definition: DefinedError<TCode, TEntry>
}

/** @internal An entry field, or `undefined` when the entry does not set it. */
type EntryField<TEntry, TKey extends string> = TKey extends keyof TEntry ? TEntry[TKey] : undefined

/**
 * A factory produced by {@link defineError} or each entry of
 * {@link defineErrorCatalog}. Calling it returns a fully-formed
 * {@link EvlogError} with the catalog's defaults applied. Static metadata
 * is exposed as readonly properties for introspection / refactor-safe
 * comparisons (`err.code === MyError.code`).
 */
export type DefinedError<TCode extends string, TEntry extends ErrorCatalogEntry> =
  & ((...args: FactoryArgs<TEntry>) => CatalogError<TCode, TEntry>)
  & {
    readonly code: TCode
    readonly status: number | undefined
    readonly message: TEntry['message']
    readonly why: EntryField<TEntry, 'why'>
    readonly fix: EntryField<TEntry, 'fix'>
    readonly link: string | undefined
    readonly tags: EntryField<TEntry, 'tags'>
    readonly data: EntryField<TEntry, 'data'>
    readonly meta: EntryField<TEntry, 'meta'>
    readonly internal: EntryField<TEntry, 'internal'>
    /**
     * Whether `error` was built by this factory, including through a
     * different copy of evlog. Narrows it to a {@link CatalogError}.
     */
    readonly is: (error: unknown) => error is CatalogError<TCode, TEntry>
  }

/**
 * Shared by every copy of evlog, across majors: a library on one major and an app on
 * another must find each other's errors. The entries are self-describing factories,
 * so keep this shape (code to factory, prefix to keys) stable between majors.
 */
const REGISTRY_KEY = Symbol.for('evlog.error-registry')

interface ErrorRegistry {
  /** Every factory by its `code`, from catalogs and from standalone `defineError`. */
  definitions: Map<string, AnyDefinedError>
  /** The keys each catalog prefix was registered with. */
  catalogs: Map<string, string[]>
}

type RegistryHost = typeof globalThis & { [REGISTRY_KEY]?: ErrorRegistry }

function registry(): ErrorRegistry {
  return ((globalThis as RegistryHost)[REGISTRY_KEY] ??= { definitions: new Map(), catalogs: new Map() })
}

/** Any factory from {@link defineError} or a {@link defineErrorCatalog} entry. */
export type AnyDefinedError =
  & ((...args: never[]) => EvlogError)
  & {
    readonly code: string
    readonly status: number | undefined
    readonly message: ErrorCatalogEntry['message']
    readonly why: string | undefined
    readonly fix: string | undefined
    readonly link: string | undefined
    readonly tags: readonly string[] | undefined
    readonly data: Record<string, unknown> | undefined
    readonly meta: Record<string, unknown> | undefined
    readonly internal: Record<string, unknown> | undefined
    readonly is: (error: unknown) => boolean
  }

/**
 * The factory registered for `code`, from any catalog or `defineError` whose
 * module has been evaluated, including in a library or another copy of evlog.
 * Its `status`, `why`, `fix`, `link`, `tags` and `meta` describe the error.
 *
 * @example
 * ```ts
 * const definition = findErrorDefinition('billing.PAYMENT_DECLINED')
 * definition?.fix // 'Try another card'
 * ```
 */
export function findErrorDefinition(code: string): AnyDefinedError | undefined {
  return registry().definitions.get(code)
}

/** Every registered factory, in registration order. */
export function listErrorDefinitions(): AnyDefinedError[] {
  return [...registry().definitions.values()]
}

/** One error in the plain, serializable form {@link toErrorReference} returns. */
export interface ErrorReferenceEntry {
  code: string
  status?: number
  /** The constant message; omitted when the entry builds it from params. */
  message?: string
  why?: string
  fix?: string
  link?: string
  tags?: readonly string[]
}

/**
 * The definitions as plain objects, for a generated docs page or an
 * `errors.json` an agent reads. `meta`, `data` and `internal` are left out.
 *
 * @default definitions every registered factory
 */
export function toErrorReference(definitions: readonly AnyDefinedError[] = listErrorDefinitions()): ErrorReferenceEntry[] {
  return definitions.map(({ code, status, message, why, fix, link, tags }) => ({
    code,
    ...(status !== undefined && { status }),
    ...(typeof message === 'string' && { message }),
    ...(why !== undefined && { why }),
    ...(fix !== undefined && { fix }),
    ...(link !== undefined && { link }),
    ...(tags !== undefined && { tags }),
  }))
}

function builtBy(error: unknown, code: string): boolean {
  return isEvlogError(error)
    && (error as { code?: unknown }).code === code
    && (error as { definition?: { code?: unknown } }).definition?.code === code
}

function buildEvlogError(
  code: string,
  entry: ErrorCatalogEntry,
  factory: unknown,
  rawArgs: Record<string, unknown> | undefined,
): EvlogError {
  const args = rawArgs ?? {}
  const {
    message: messageOverride,
    status,
    why,
    fix,
    link,
    cause,
    data: callData,
    internal: callInternal,
    ...maybeParams
  } = args as ErrorFactoryOverrides & Record<string, unknown>

  let message: string
  if (typeof messageOverride === 'string') {
    message = messageOverride
  } else if (typeof entry.message === 'function') {
    // A message parameter named `data` predates the entry payload; it receives the call-site value too.
    const params = callData === undefined ? maybeParams : { ...maybeParams, data: callData }
    message = (entry.message as (p: unknown) => string)(params)
  } else {
    ({ message } = entry as { message: string })
  }

  let internal: Record<string, unknown> | undefined
  if (entry.internal || callInternal) {
    internal = { ...entry.internal, ...callInternal }
  }

  let data: Record<string, unknown> | undefined
  if (entry.data || callData) {
    data = { ...entry.data, ...callData }
  }

  const error = new EvlogError({
    code,
    message,
    status: status ?? entry.status,
    why: why ?? entry.why,
    fix: fix ?? entry.fix,
    link: link ?? entry.link,
    cause: cause as Error | undefined,
    data,
    internal,
  })
  Object.defineProperty(error, 'definition', { value: factory, enumerable: false })
  return error
}

/**
 * Define a single, standalone error factory bound to a stable `code`.
 *
 * Each factory produces an {@link EvlogError} with the entry's defaults
 * applied. Call-site overrides (`cause`, `internal`, `data`, `message`, ...)
 * are shallow-merged onto those defaults.
 *
 * @example
 * ```ts
 * import { defineError } from 'evlog'
 *
 * export const PaymentDeclined = defineError('billing.PAYMENT_DECLINED', {
 *   status: 402,
 *   message: 'Card declined',
 *   why: 'Issuer declined the charge',
 *   fix: 'Try another card',
 * })
 *
 * throw PaymentDeclined()
 * throw PaymentDeclined({ cause: stripeErr, data: { chargeId }, internal: { ref: 'ch_x' } })
 * if (PaymentDeclined.is(err)) retryWithAnotherCard()
 * ```
 *
 * @example Templated message with typed params
 * ```ts
 * export const InsufficientFunds = defineError('billing.INSUFFICIENT_FUNDS', {
 *   status: 402,
 *   message: ({ available, required }: { available: number, required: number }) =>
 *     `Insufficient funds: $${available}/$${required}`,
 * })
 *
 * throw InsufficientFunds({ available: 5, required: 100 })
 * ```
 */
export function defineError<
  const TCode extends string,
  const TEntry extends ErrorCatalogEntry,
>(code: TCode, entry: TEntry): DefinedError<TCode, TEntry> {
  const factory = ((...args: unknown[]) =>
    buildEvlogError(code, entry, factory, args[0] as Record<string, unknown> | undefined)) as unknown as DefinedError<TCode, TEntry>

  Object.defineProperties(factory, {
    code: { value: code, enumerable: true },
    status: { value: entry.status, enumerable: true },
    message: { value: entry.message, enumerable: true },
    why: { value: entry.why, enumerable: true },
    fix: { value: entry.fix, enumerable: true },
    link: { value: entry.link, enumerable: true },
    tags: { value: entry.tags, enumerable: true },
    data: { value: entry.data, enumerable: true },
    meta: { value: entry.meta, enumerable: true },
    internal: { value: entry.internal, enumerable: true },
    is: { value: (error: unknown) => builtBy(error, code), enumerable: false },
  })

  registry().definitions.set(code, factory as unknown as AnyDefinedError)
  return factory
}

/** Map of error catalog entries keyed by their (UPPER_SNAKE) name. */
export interface ErrorCatalogMap {
  readonly [key: string]: ErrorCatalogEntry
}

/** Options shared by every entry of a {@link defineErrorCatalog}. */
export interface ErrorCatalogOptions {
  /**
   * Documentation link for entries that set none: one URL for all of them, or
   * a function deriving it from each entry's `code` and map `key`.
   *
   * @example
   * ```ts
   * { link: ({ key }) => `https://example.com/errors#${key.toLowerCase()}` }
   * ```
   */
  link?: string | ((entry: { code: string, key: string }) => string)
}

/**
 * The object returned by {@link defineErrorCatalog}. Each map key becomes a
 * dot-accessed factory whose `code` is `${prefix}.${key}` (preserved casing).
 *
 * Catalog metadata (`_prefix`, `_codes`, `is`) is exposed as non-enumerable
 * readonly properties so it does not pollute iteration but is available for
 * typing (`declare module 'evlog'`) and runtime introspection.
 */
export type ErrorCatalog<TPrefix extends string, TMap extends ErrorCatalogMap> =
  & { [K in keyof TMap & string]: DefinedError<`${TPrefix}.${K}`, TMap[K]> }
  & {
    readonly _prefix: TPrefix
    readonly _codes: ReadonlyArray<`${TPrefix}.${keyof TMap & string}`>
    /**
     * Whether `error` was built by one of this catalog's factories. Narrows it
     * to the union of their {@link CatalogError}s, discriminated by `code`.
     */
    readonly is: (error: unknown) => error is {
      [K in keyof TMap & string]: CatalogError<`${TPrefix}.${K}`, TMap[K]>
    }[keyof TMap & string]
  }

/**
 * Define a bundle of errors that share a common prefix. The wire `code` for
 * each entry is `${prefix}.${KEY}` (the key's casing is preserved — convention
 * is `UPPER_SNAKE_CASE`).
 *
 * Pair with `declare module 'evlog'` to surface autocomplete + literal-typed
 * `code` everywhere across the codebase.
 *
 * @example
 * ```ts
 * import { defineErrorCatalog } from 'evlog'
 *
 * export const billingErrors = defineErrorCatalog('billing', {
 *   PAYMENT_DECLINED: { status: 402, message: 'Card declined' },
 *   INSUFFICIENT_FUNDS: {
 *     status: 402,
 *     message: ({ available, required }: { available: number, required: number }) =>
 *       `Insufficient funds: $${available}/$${required}`,
 *   },
 * }, { link: ({ key }) => `https://example.com/errors#${key.toLowerCase()}` })
 *
 * declare module 'evlog' {
 *   interface RegisteredErrorCatalogs {
 *     billing: typeof billingErrors
 *   }
 * }
 *
 * throw billingErrors.PAYMENT_DECLINED()
 * throw billingErrors.INSUFFICIENT_FUNDS({ available: 5, required: 100 })
 * ```
 */
export function defineErrorCatalog<
  const TPrefix extends string,
  const TMap extends ErrorCatalogMap,
>(prefix: TPrefix, map: TMap, options: ErrorCatalogOptions = {}): ErrorCatalog<TPrefix, TMap> {
  const out: Record<string, unknown> = {}
  const codes: string[] = []
  const keys = Object.keys(map)
  for (const reserved of ['is', '_prefix', '_codes']) {
    if (keys.includes(reserved)) throw new Error(`[evlog] defineErrorCatalog('${prefix}'): "${reserved}" is reserved and cannot name an entry`)
  }

  // Re-evaluating the same module (HMR, test isolation) registers the same
  // keys again and replaces them silently; another key set means two catalogs
  // claim one prefix.
  const { catalogs, definitions } = registry()
  const previous = catalogs.get(prefix)
  if (previous) {
    if (isDev() && (previous.length !== keys.length || previous.some(key => !keys.includes(key)))) {
      console.warn(`[evlog] Two error catalogs use the prefix "${prefix}". The one defined last replaces the other in findErrorDefinition(); give each catalog its own prefix.`)
    }
    for (const key of previous) definitions.delete(`${prefix}.${key}`)
  }
  catalogs.set(prefix, keys)

  for (const key of keys) {
    const code = `${prefix}.${key}`
    const entry = map[key]
    const link = entry.link ?? (typeof options.link === 'function' ? options.link({ code, key }) : options.link)
    out[key] = defineError(code, link === undefined ? entry : { ...entry, link })
    codes.push(code)
  }

  const known = new Set(codes)
  Object.defineProperties(out, {
    _prefix: { value: prefix, enumerable: false },
    _codes: { value: Object.freeze(codes), enumerable: false },
    is: {
      value: (error: unknown) => {
        const code = (error as { code?: unknown } | null)?.code
        return typeof code === 'string' && known.has(code) && builtBy(error, code)
      },
      enumerable: false,
    },
  })

  return out as ErrorCatalog<TPrefix, TMap>
}

function guidanceText(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/**
 * Render an error as plain text for a model or a terminal without colors: the
 * status and code, the message, then the `why`, `fix` and `link` guidance.
 * Reads those fields from any `Error`, so h3 errors and errors from another
 * copy of evlog render too. `cause`, `data` and `internal` are left out, since
 * a caller sending the text to a client decides what else to expose.
 *
 * @example
 * ```ts
 * formatError(billingErrors.PAYMENT_DECLINED())
 * // [402] billing.PAYMENT_DECLINED: Card declined
 * // Why: The issuer declined the charge
 * // Fix: Ask the user for another card
 * ```
 */
export function formatError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const fields = error as unknown as Record<string, unknown>
  const status = fields.status ?? fields.statusCode
  const code = guidanceText(fields.code)
  const why = guidanceText(fields.why)
  const fix = guidanceText(fields.fix)
  const link = guidanceText(fields.link)

  const head = [
    typeof status === 'number' ? `[${status}]` : undefined,
    code ? `${code}:` : undefined,
    error.message,
  ].filter(part => part !== undefined).join(' ')

  const lines = [head]
  if (why) lines.push(`Why: ${why}`)
  if (fix) lines.push(`Fix: ${fix}`)
  if (link) lines.push(`More info: ${link}`)
  return lines.join('\n')
}

/** Static metadata for a single entry in an audit catalog. */
export type AuditCatalogEntry = AuditActionDefinition

/** Map of audit catalog entries keyed by their (UPPER_SNAKE) name. */
export interface AuditCatalogMap {
  readonly [key: string]: AuditCatalogEntry
}

/** A factory produced by an audit catalog entry. Returns an {@link AuditInput}. */
export type DefinedCatalogAudit<TAction extends string, TEntry extends AuditCatalogEntry> =
  & ((
    input: TEntry['target'] extends string
      ? Omit<AuditInput, 'action' | 'target'> & { target?: Omit<AuditTarget, 'type'> & { type?: TEntry['target'] } }
      : Omit<AuditInput, 'action'>,
  ) => AuditInput)
  & {
    readonly action: TAction
    readonly target: TEntry['target']
    readonly description: TEntry['description']
    readonly severity: TEntry['severity']
    readonly requiresChanges: TEntry['requiresChanges']
    readonly requiresReason: TEntry['requiresReason']
    readonly redactPaths: TEntry['redactPaths']
  }

/**
 * The object returned by {@link defineAuditCatalog}. Mirrors
 * {@link ErrorCatalog} but each factory produces an {@link AuditInput}
 * (typically passed to `log.audit(...)`).
 */
export type AuditCatalog<TPrefix extends string, TMap extends AuditCatalogMap> =
  & { [K in keyof TMap & string]: DefinedCatalogAudit<`${TPrefix}.${K}`, TMap[K]> }
  & {
    readonly _prefix: TPrefix
    readonly _actions: ReadonlyArray<`${TPrefix}.${keyof TMap & string}`>
  }

/**
 * Define a bundle of audit actions that share a common prefix. The wire
 * `action` for each entry is `${prefix}.${KEY}`.
 *
 * Each entry produces a thin wrapper around {@link defineAuditAction} (target
 * type is fixed at definition time, action name is auto-prefixed).
 *
 * @example
 * ```ts
 * import { defineAuditCatalog } from 'evlog'
 *
 * export const billingAudit = defineAuditCatalog('billing', {
 *   INVOICE_REFUND: {
 *     target: 'invoice',
 *     severity: 'high',
 *     requiresChanges: true,
 *     description: 'Refund an invoice to the customer',
 *   },
 *   INVOICE_CREATE: { target: 'invoice' },
 * })
 *
 * declare module 'evlog' {
 *   interface RegisteredAuditCatalogs {
 *     billing: typeof billingAudit
 *   }
 * }
 *
 * log.audit(billingAudit.INVOICE_REFUND({
 *   actor: { type: 'user', id: u.id },
 *   target: { id: 'inv_889' },
 * }))
 * ```
 */
export function defineAuditCatalog<
  const TPrefix extends string,
  const TMap extends AuditCatalogMap,
>(prefix: TPrefix, map: TMap): AuditCatalog<TPrefix, TMap> {
  const out: Record<string, unknown> = {}
  const actions: string[] = []

  for (const key of Object.keys(map)) {
    const action = `${prefix}.${key}`
    const entry = map[key]
    out[key] = defineAuditAction(action, entry)
    actions.push(action)
  }

  Object.defineProperties(out, {
    _prefix: { value: prefix, enumerable: false },
    _actions: { value: Object.freeze(actions), enumerable: false },
  })

  return out as AuditCatalog<TPrefix, TMap>
}
