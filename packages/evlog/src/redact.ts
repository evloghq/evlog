import type { RedactConfig, RedactReplacement, RedactReplacementContext, WideEvent } from './types'
import { globToRegExp } from './utils'

const DEFAULT_REPLACEMENT = '[REDACTED]'

/**
 * A pattern, its mask, and its gate: the shortest string the pattern can match
 * and the {@link probeSignals} bits a matching string always carries. A string
 * that fails the gate cannot match and skips the pattern.
 */
export type Masker = [pattern: RegExp, mask: (match: string) => string, minLength: number, signals: number]

/** Literal prefixes of the `apiKeys` built-in, longest match first where one prefix extends another. */
const API_KEY_PREFIXES = [
  'github_pat_',
  'ghp_',
  'gho_',
  'ghu_',
  'ghs_',
  'ghr_',
  'npm_',
  'sk-ant-',
  'sk-proj-',
  'sk_live_',
  'rk_live_',
  'xoxb-',
  'xoxp-',
  'xapp-',
  'AKIA',
  'ASIA',
]

/** Compiled matchers for {@link RedactConfig.paths} glob patterns. */
export interface RedactPathMatchers {
  exactPaths: Set<string>
  pathGlobs: RegExp[]
  keyGlobs: RegExp[]
  /** Single-segment shorthands (`password` → `**.password`), stored lowercased, matched case-insensitively on leaf keys. */
  caseInsensitiveLeaves: Set<string>
}

/**
 * Normalize a redact path pattern.
 * Single segments without wildcards are shorthand for `**.<segment>`.
 */
export function normalizeRedactPathPattern(pattern: string): string {
  if (!pattern.includes('*') && !pattern.includes('.')) {
    return `**.${pattern}`
  }
  return pattern
}

/**
 * Compile `RedactConfig.paths` into exact paths, path globs, and key globs.
 * Returns `undefined` when `patterns` is empty.
 */
export function compileRedactPathMatchers(patterns?: string[]): RedactPathMatchers | undefined {
  if (!patterns?.length) return undefined

  const exactPaths = new Set<string>()
  const pathGlobs: RegExp[] = []
  const keyGlobs: RegExp[] = []
  const caseInsensitiveLeaves = new Set<string>()

  for (const raw of patterns) {
    if (!raw.includes('*')) {
      if (raw.includes('.')) {
        exactPaths.add(raw)
      } else {
        addPathGlobPattern(normalizeRedactPathPattern(raw), exactPaths, pathGlobs, caseInsensitiveLeaves)
      }
      continue
    }

    if (!raw.includes('.')) {
      keyGlobs.push(globToRegExp(raw, '.'))
    } else {
      addPathGlobPattern(raw, exactPaths, pathGlobs, caseInsensitiveLeaves)
    }
  }

  if (exactPaths.size === 0 && pathGlobs.length === 0 && keyGlobs.length === 0 && caseInsensitiveLeaves.size === 0) {
    return undefined
  }

  return { exactPaths, pathGlobs, keyGlobs, caseInsensitiveLeaves }
}

/** `**.segment` also matches a top-level `segment` field. */
function addPathGlobPattern(
  pattern: string,
  exactPaths: Set<string>,
  pathGlobs: RegExp[],
  caseInsensitiveLeaves: Set<string>,
): void {
  pathGlobs.push(globToRegExp(pattern, '.'))
  const leaf = pattern.match(/^\*\*\.([^.?*]+)$/)
  if (leaf) {
    exactPaths.add(leaf[1]!)
    caseInsensitiveLeaves.add(leaf[1]!.toLowerCase())
  }
}

/**
 * Whether a field at `fullPath` (dot-notation from root) with leaf key `leafKey`
 * should be fully redacted.
 */
export function matchesRedactPath(fullPath: string, leafKey: string, matchers: RedactPathMatchers): boolean {
  if (matchers.exactPaths.has(fullPath)) return true

  if (matchesRedactKey(leafKey, matchers)) return true

  for (const glob of matchers.pathGlobs) {
    glob.lastIndex = 0
    if (glob.test(fullPath)) return true
  }

  return false
}

/** Whether a key is redacted wherever it appears: a single-segment path or a key glob. */
function matchesRedactKey(key: string, matchers: RedactPathMatchers): boolean {
  if (matchers.caseInsensitiveLeaves.has(key.toLowerCase())) return true

  for (const glob of matchers.keyGlobs) {
    glob.lastIndex = 0
    if (glob.test(key)) return true
  }

  return false
}

/**
 * Resolve a {@link RedactReplacement} for one matched value.
 *
 * A throwing or non-string-returning function falls back to the default
 * replacement: a broken policy must degrade to over-redaction, never to
 * emitting the raw value it was meant to scrub.
 */
function resolveReplacement(
  replacement: RedactReplacement,
  matched: unknown,
  ctx: RedactReplacementContext,
): string {
  if (typeof replacement === 'string') return replacement

  try {
    const result = replacement(matched, ctx)
    if (typeof result !== 'string') {
      console.error(
        `[evlog] redact replacement returned ${typeof result} for "${ctx.path}", expected string — using ${DEFAULT_REPLACEMENT}`,
      )
      return DEFAULT_REPLACEMENT
    }
    return result
  } catch (err) {
    console.error(`[evlog] redact replacement failed for "${ctx.path}":`, err)
    return DEFAULT_REPLACEMENT
  }
}

/**
 * Redact fields matching path globs recursively. Mutates `obj` in place (use on a clone).
 */
export function redactPathsInTree(
  obj: unknown,
  matchers: RedactPathMatchers,
  replacement: RedactReplacement,
  prefix = '',
): void {
  if (obj === null || obj === undefined) return

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const segment = String(i)
      const fullPath = prefix ? `${prefix}.${segment}` : segment
      redactPathsInTree(obj[i], matchers, replacement, fullPath)
    }
    return
  }

  if (obj instanceof Map || obj instanceof Set) {
    redactCollection(obj, prefix, (value, key, path, named) => {
      if (named && matchesRedactPath(path, key, matchers)) return resolveReplacement(replacement, value, { path, key })
      redactPathsInTree(value, matchers, replacement, path)
      return value
    })
    return
  }

  if (typeof obj === 'object') {
    const record = obj as Record<string, unknown>
    for (const key of redactableKeys(record)) {
      const fullPath = prefix ? `${prefix}.${key}` : key
      if (matchesRedactPath(fullPath, key, matchers)) {
        setRedacted(record, key, resolveReplacement(replacement, record[key], { path: fullPath, key }), fullPath)
      } else {
        redactPathsInTree(record[key], matchers, replacement, fullPath)
      }
    }
  }
}

/** Own fields an Error keeps non-enumerable. `structuredClone` copies them onto a cloned Error. */
const ERROR_OWN_FIELDS = ['message', 'stack', 'cause'] as const

/**
 * Own enumerable keys, plus an Error's own `message`, `stack` and `cause`. None for
 * built-ins such as `Date`, which a copy keeps by reference.
 *
 * `for…in` walks the prototype chain, which on platform objects hands back
 * getter-only accessors — a `DOMException` cause yields `code`, `name` and 25
 * legacy constants, none of them assignable. Own keys keep the walk on data the
 * caller actually set, on plain records and class instances alike.
 */
function redactableKeys(record: Record<string, unknown>): string[] {
  if (Object.getPrototypeOf(record) === Object.prototype) return Object.keys(record)
  if (!(record instanceof Error)) return isFieldRecord(record) ? Object.keys(record) : []
  const keys = Object.keys(record)
  for (const key of ERROR_OWN_FIELDS) {
    if (Object.hasOwn(record, key) && !keys.includes(key)) keys.push(key)
  }
  return keys
}

/**
 * Walk the values of a Map or Set. `visit` returns the value to keep. A string Map
 * key names its value like a field key (`named`); Set values and other Map keys are
 * positions, named by index like array items. A Set has no slot to rewrite, so it is
 * rebuilt in order when a value changes.
 */
function redactCollection(
  collection: Map<unknown, unknown> | Set<unknown>,
  prefix: string,
  visit: (value: unknown, key: string, path: string, named: boolean) => unknown,
): void {
  if (collection instanceof Map) {
    let index = 0
    for (const [mapKey, value] of collection) {
      const named = typeof mapKey === 'string'
      const key = named ? mapKey : String(index)
      const next = visit(value, key, prefix ? `${prefix}.${key}` : key, named)
      if (!Object.is(next, value)) collection.set(mapKey, next)
      index++
    }
    return
  }

  const items = [...collection]
  let changed = false
  for (let i = 0; i < items.length; i++) {
    const key = String(i)
    const next = visit(items[i], key, prefix ? `${prefix}.${key}` : key, false)
    if (!Object.is(next, items[i])) {
      items[i] = next
      changed = true
    }
  }
  if (!changed) return
  collection.clear()
  for (const item of items) collection.add(item)
}

/**
 * A `key=value` or `"key": value` pair in free text. Groups: the part before the value,
 * the quoted key, the bare key, the opening quote and the quoted text, or the bare value.
 * A quoted value honours backslash escapes and runs to the end of the line when it is
 * not closed. A bare value stops at the next `=` after its first character, so a non-secret
 * value never swallows the next pair and `token==abc` still matches.
 */
const INLINE_FIELD = /(?<![\w-])((?:"([A-Za-z_][\w-]{0,63})"\s{0,4}:|([A-Za-z_][\w-]{0,63})\s{0,4}=)\s{0,4})(?:(["'])((?:(?!\4)[^\\\n]|\\(?:.|$))*)|([^\s"'][^\s"'=]*))/gm

/** The rest of a secret's bare value, up to whitespace or a quote: `password=a=b,c` is replaced whole. */
const BARE_VALUE_TAIL = /[^\s"']*/y

/** A serialized error or an Error instance: a string `name` and `message`. */
function isErrorShaped(record: Record<string, unknown>): boolean {
  return (record instanceof Error || isFieldRecord(record))
    && typeof record.name === 'string'
    && typeof record.message === 'string'
}

/**
 * Replace the values of secret keys written into an error's `message` and `stack`,
 * where a secret shows up as `password=…` rather than under a field of its own.
 */
function redactErrorText(
  record: Record<string, unknown>,
  prefix: string,
  isSecretKey: (key: string) => boolean,
  replacement: RedactReplacement,
): void {
  for (const field of ['message', 'stack']) {
    const text = record[field]
    if (typeof text !== 'string' || (!text.includes('=') && !text.includes(':'))) continue
    const path = prefix ? `${prefix}.${field}` : field
    const redacted = redactInlineFields(text, isSecretKey, replacement, path)
    if (redacted !== text) setRedacted(record, field, redacted, path)
  }
}

/**
 * Replace the value of every pair in `text` whose key `isSecretKey` accepts. The scan
 * resumes inside the value of any other key, so `url=https://host/?token=abc` and
 * `data="token=abc"` still reach `token`.
 */
function redactInlineFields(
  text: string,
  isSecretKey: (key: string) => boolean,
  replacement: RedactReplacement,
  path: string,
): string {
  const parts: string[] = []
  let copied = 0
  // A replacement function can log, and so reach this scan again: keep the cursor per call.
  const scan = new RegExp(INLINE_FIELD)
  for (let m = scan.exec(text); m !== null; m = scan.exec(text)) {
    const [match, head, quotedKey, bareKey, quote] = m
    const key = (quotedKey ?? bareKey)!
    const valueStart = m.index + head!.length
    if (!isSecretKey(key)) {
      scan.lastIndex = quote ? valueStart + 1 : valueStart
      continue
    }

    let from = valueStart
    let to = m.index + match.length
    if (quote) {
      from++
    } else {
      BARE_VALUE_TAIL.lastIndex = to
      BARE_VALUE_TAIL.exec(text)
      to = BARE_VALUE_TAIL.lastIndex
      scan.lastIndex = to
    }
    parts.push(text.slice(copied, from), resolveReplacement(replacement, text.slice(from, to), { path, key }))
    copied = to
  }
  if (copied === 0) return text
  parts.push(text.slice(copied))
  return parts.join('')
}

/** Walk the event for errors and redact secret pairs written into their text. */
function redactErrorTextInTree(
  obj: unknown,
  isSecretKey: (key: string) => boolean,
  replacement: RedactReplacement,
  prefix = '',
): void {
  if (obj === null || typeof obj !== 'object') return

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      redactErrorTextInTree(obj[i], isSecretKey, replacement, prefix ? `${prefix}.${i}` : String(i))
    }
    return
  }

  if (obj instanceof Map || obj instanceof Set) {
    redactCollection(obj, prefix, (value, _key, path) => {
      redactErrorTextInTree(value, isSecretKey, replacement, path)
      return value
    })
    return
  }

  const record = obj as Record<string, unknown>
  if (isErrorShaped(record)) redactErrorText(record, prefix, isSecretKey, replacement)
  for (const key of redactableKeys(record)) {
    redactErrorTextInTree(record[key], isSecretKey, replacement, prefix ? `${prefix}.${key}` : key)
  }
}

/** Keys whose value is replaced in error text: `secrets` key names, and bare keys and key globs from `paths`. */
function errorTextKeyMatcher(
  secrets: boolean,
  matchers: RedactPathMatchers | undefined,
): ((key: string) => boolean) | undefined {
  if (secrets && matchers) return key => isSecretKey(key) || matchesRedactKey(key, matchers)
  if (secrets) return isSecretKey
  if (matchers) return key => matchesRedactKey(key, matchers)
  return undefined
}

/**
 * Write a redacted value onto a record evlog does not own. `Reflect.set` reports
 * failure instead of throwing, so a field that cannot be scrubbed degrades to a
 * warning rather than taking down the request that produced the event.
 */
function setRedacted(record: Record<string, unknown>, key: string, value: unknown, path: string): void {
  if (Reflect.set(record, key, value)) return

  const desc = Object.getOwnPropertyDescriptor(record, key)
  if (desc && 'value' in desc && desc.configurable) {
    Object.defineProperty(record, key, { ...desc, value })
    return
  }

  console.warn(`[evlog] redact could not rewrite read-only field "${path}" — value left as-is`)
}

/** Escape one JSON Pointer segment (RFC 6901): `~` becomes `~0`, `/` becomes `~1`. */
export function escapePointerSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1')
}

function unescapePointerSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~')
}

/**
 * Return a copy of `value` with path-pattern matches replaced by `replacement`.
 * Used by audit diffs; does not mutate the input.
 *
 * `pointerPath` is a JSON Pointer (e.g. `/user/password`).
 */
// eslint-disable-next-line max-params
export function redactValueByPaths(
  value: unknown,
  matchers: RedactPathMatchers,
  replacement: RedactReplacement,
  pointerPath = '',
  ancestors = new Set<object>(),
): unknown {
  const segments = pointerPath.split('/').slice(1).map(unescapePointerSegment)
  const dotPath = segments.join('.')
  const leafKey = segments.at(-1) ?? ''

  if (dotPath && matchesRedactPath(dotPath, leafKey, matchers)) {
    return resolveReplacement(replacement, value, { path: dotPath, key: leafKey })
  }

  if (value === null || typeof value !== 'object') return value
  if (!Array.isArray(value) && !isFieldRecord(value)) return value

  // Returning the original object here would hand back its fields unredacted.
  if (ancestors.has(value)) return '[Circular]'
  ancestors.add(value)

  try {
    if (Array.isArray(value)) {
      return value.map((v, i) => redactValueByPaths(v, matchers, replacement, `${pointerPath}/${i}`, ancestors))
    }

    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      const childPointer = `${pointerPath}/${escapePointerSegment(k)}`
      const childDot = dotPath ? `${dotPath}.${k}` : k
      out[k] = matchesRedactPath(childDot, k, matchers)
        ? resolveReplacement(replacement, v, { path: childDot, key: k })
        : redactValueByPaths(v, matchers, replacement, childPointer, ancestors)
    }
    return out
  } finally {
    ancestors.delete(value)
  }
}

/**
 * @internal Whether `value` keeps its state in own fields and is walked key by key:
 * plain objects, null-prototype objects and class instances. Built-ins that keep
 * their state in internal slots (`Date`, `RegExp`, `Map`, `Set`, ...) are not.
 * Classified by prototype chain, not `Object.prototype.toString`, so a
 * `Symbol.toStringTag` cannot opt an object out of field redaction.
 */
export function isFieldRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  return !(
    value instanceof Date
    || value instanceof RegExp
    || value instanceof Map
    || value instanceof Set
    || value instanceof WeakMap
    || value instanceof WeakSet
    || value instanceof Promise
    || value instanceof Error
    || value instanceof ArrayBuffer
    || ArrayBuffer.isView(value)
    || value instanceof Boolean
    || value instanceof Number
    || value instanceof String
  )
}

/** Whether a string of decimal digits passes the Luhn checksum used by card numbers. */
function passesLuhn(digits: string): boolean {
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }
  return sum % 10 === 0
}

/**
 * Trace-correlation keys whose values the built-in value patterns leave alone.
 * A 16-hex OpenTelemetry span id is all decimal digits about once in 1,844 ids and
 * would otherwise read as a card number. A Datadog id is a decimal number.
 */
const TRACE_ID_KEYS: ReadonlySet<string> = new Set([
  'traceId',
  'spanId',
  'parentSpanId',
  'trace_id',
  'span_id',
  'parent_span_id',
  'traceparent',
])

/** A W3C trace or span id (32 or 16 hex), a decimal Datadog id, or a whole `traceparent`. */
const TRACE_ID_VALUE = /^(?:[\da-f]{16}|[\da-f]{32}|\d{1,20}|[\da-f]{2}-[\da-f]{32}-[\da-f]{16}-[\da-f]{2})$/i

/**
 * Whether the built-in value patterns skip this field. Only a value shaped like a trace
 * id is skipped, so free text stored under one of these keys is still scanned.
 */
function isTraceIdField(key: string, value: string): boolean {
  return TRACE_ID_KEYS.has(key) && TRACE_ID_VALUE.test(value)
}

/**
 * Built-in PII detection patterns with smart masking.
 * Each builtin preserves just enough signal for debugging while scrubbing PII.
 * They run on every string of every wide event, so each must stay linear in the input length.
 * They run in this order. Bearer comes first so its token is masked whole before
 * a shorter pattern rewrites part of it. The credential patterns follow for the same
 * reason: `email` would otherwise rewrite the `pass@host` part of a URL first.
 * IBAN comes before credit cards, whose pattern matches the digits inside a spaced
 * IBAN and would leave the rest of it in the clear.
 */
export const builtinPatterns = {
  /** Bearer tokens → Bearer *** */
  bearer: {
    pattern: /\bBearer\s+[\w\-.~+/]{8,}=*/gi,
    mask: () => 'Bearer ***',
  },
  /** Provider API keys and tokens by fixed prefix → ghp_*** (GitHub, npm, Anthropic, OpenAI, Stripe, Slack, AWS) */
  apiKeys: {
    // Every alternative starts with a literal prefix, so the scan stays linear.
    pattern: /github_pat_[A-Za-z0-9_]{22,}|gh[pousr]_[A-Za-z0-9]{36,}|npm_[A-Za-z0-9]{36,}|sk-ant-[A-Za-z0-9_-]{32,}|sk-proj-[A-Za-z0-9_-]{32,}|[sr]k_live_[A-Za-z0-9]{24,}|xox[bp]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{10,}|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    mask: (m: string) => `${API_KEY_PREFIXES.find(prefix => m.startsWith(prefix)) ?? ''}***`,
  },
  /** PEM private key blocks → -----BEGIN RSA PRIVATE KEY-----*** */
  privateKey: {
    // A block with no END runs to the end of the value. The scan never restarts inside it, so the cost stays linear, and text after a stray BEGIN is masked too.
    pattern: /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,40}PRIVATE KEY-----|$)/g,
    mask: (m: string) => `${m.slice(0, m.indexOf('-----', 5) + 5)}***`,
  },
  /** URLs with a password → postgres://user:***@host, redis://:***@host */
  urlPassword: {
    // The password may hold `@`, `?` or `#` and ends at the last `@` before the path or a query. Digits followed by `?` or `#` are a port and a query, not a password.
    pattern: /\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s:/?#@]{0,256}:(?!\d{1,5}[?#])[^\s/@]+(?:@[^\s/?#@]*)*@/gi,
    mask: (m: string) => `${m.slice(0, m.indexOf(':', m.indexOf('://') + 3) + 1)}***@`,
  },
  /** IBAN → FR76****189 (country + check digits + last 3) */
  iban: {
    pattern: /\b[A-Z]{2}\d{2}[\s-]?[\dA-Z]{4}[\s-]?[\dA-Z]{4}[\s-]?[\dA-Z]{4}[\s-]?[\dA-Z]{0,4}[\s-]?[\dA-Z]{0,4}[\s-]?[\dA-Z]{0,4}\b/g,
    mask: (m: string) => {
      const clean = m.replace(/[\s-]/g, '')
      return `${clean.slice(0, 4)}****${clean.slice(-3)}`
    },
  },
  /** Credit card numbers → ****1111 (PCI DSS: last 4 allowed) */
  creditCard: {
    // A whole UUID is matched first and kept, so its digit groups never read as a card.
    // Its edges are any non-hex character, so `_` next to it (`id_<uuid>_v2`) still counts.
    // A card may not end inside a whole UUID (`2026-0001-<uuid>`), or it would take the
    // UUID's first groups before the UUID alternative reaches them.
    pattern: /(?<![\dA-Fa-f])[\dA-Fa-f]{8}-[\dA-Fa-f]{4}-[\dA-Fa-f]{4}-[\dA-Fa-f]{4}-[\dA-Fa-f]{12}(?![\dA-Fa-f])|\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b(?<!(?<![\dA-Fa-f])(?=[\dA-Fa-f]{8}-[\dA-Fa-f]{4}-[\dA-Fa-f]{4}-[\dA-Fa-f]{4}-[\dA-Fa-f]{12}(?![\dA-Fa-f]))[\dA-Fa-f-]{1,35})/g,
    // Every real card number passes the Luhn checksum. Most 16-digit ids, order numbers
    // and timestamps do not, so they are kept.
    mask: (m: string) => {
      if (m.length === 36) return m
      const digits = m.replace(/[\s-]/g, '')
      return passesLuhn(digits) ? `****${digits.slice(-4)}` : m
    },
  },
  /** Email addresses → a***@***.com */
  email: {
    // Letters-only TLD, so pnpm store segments like `name@1.2.3` are not treated as addresses.
    // RFC 5321 lengths bound the scan from each start position.
    pattern: /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})*\.[a-zA-Z]{2,63}\b/g,
    mask: (m: string) => {
      const at = m.indexOf('@')
      if (at < 1) return '***@***'
      const tld = m.slice(m.lastIndexOf('.'))
      return `${m[0]}***@***${tld}`
    },
  },
  /** IPv4 addresses → ***.***.***.100 (last octet only) */
  ipv4: {
    pattern: /\b(?!0\.0\.0\.0\b)(?!127\.0\.0\.1\b)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g,
    mask: (m: string) => `***.***.***.${m.split('.').pop()}`,
  },
  /**
   * International phone numbers → `+33******78` (country code + last 2 digits).
   *
   * Requires an explicit phone signal (`+countryCode` prefix or `(areaCode)`
   * parens) to avoid false positives on digit-rich identifiers (UUIDs,
   * idempotency keys, order ids, hex hashes). Bare digit runs like `12345678`
   * are intentionally not matched — opt in via custom `patterns` if your app
   * stores phones in unformatted form.
   */
  phone: {
    pattern: /(?:\+\d{1,3}[\s.-]?\(?\d{1,4}\)?|\(\d{1,4}\))(?:[\s.-]?\d{2,4}){2,4}\b/g,
    mask: (m: string) => {
      const digits = m.replace(/[^\d]/g, '')
      const hasPlus = m.startsWith('+')
      if (hasPlus && digits.length > 4) {
        const ccMatch = m.match(/^\+\d{1,3}/)
        const cc = ccMatch ? ccMatch[0] : '+'
        return `${cc}******${digits.slice(-2)}`
      }
      if (digits.length > 2) {
        return `${'*'.repeat(digits.length - 2)}${digits.slice(-2)}`
      }
      return '***'
    },
  },
  /** JWT tokens → eyJ***.*** */
  jwt: {
    // The header stops at the next `-eyJ`, where another match could start, so no start rescans it.
    pattern: /\beyJ(?:(?!-eyJ)[\w-])*\.[\w-]*\.[\w-]*\b/g,
    mask: () => 'eyJ***.***',
  },
} as const

export type BuiltinPatternName = keyof typeof builtinPatterns

const DIGIT = 1
const DIGIT_RUN = 2
const AT = 4
const DOT = 8
const PHONE_LEAD = 16
const JWT_HEAD = 32
const BEARER = 64
const URL_SCHEME = 128
const PEM_HEAD = 256
const API_KEY_HEAD = 512

const HAS_DIGIT = /\d/
const HAS_DIGIT_RUN = /\d{4}/
const HAS_BEARER = /bearer\s/i
// Every literal prefix of the `apiKeys` pattern, without what follows it.
const HAS_API_KEY_HEAD = /github_pat_|gh[pousr]_|npm_|sk-ant-|sk-proj-|[sr]k_live_|xox[bp]-|xapp-|AKIA|ASIA/

/** Which of the `wanted` signal bits `value` carries. */
function probeSignals(value: string, wanted: number): number {
  let found = 0
  if ((wanted & DIGIT) !== 0 && HAS_DIGIT.test(value)) found |= DIGIT
  if ((wanted & DIGIT_RUN) !== 0 && HAS_DIGIT_RUN.test(value)) found |= DIGIT_RUN
  if ((wanted & AT) !== 0 && value.includes('@')) found |= AT
  if ((wanted & DOT) !== 0 && value.includes('.')) found |= DOT
  if ((wanted & PHONE_LEAD) !== 0 && (value.includes('+') || value.includes('('))) found |= PHONE_LEAD
  if ((wanted & JWT_HEAD) !== 0 && value.includes('eyJ')) found |= JWT_HEAD
  if ((wanted & BEARER) !== 0 && HAS_BEARER.test(value)) found |= BEARER
  if ((wanted & URL_SCHEME) !== 0 && value.includes('://')) found |= URL_SCHEME
  if ((wanted & PEM_HEAD) !== 0 && value.includes('-----BEGIN ')) found |= PEM_HEAD
  if ((wanted & API_KEY_HEAD) !== 0 && HAS_API_KEY_HEAD.test(value)) found |= API_KEY_HEAD
  return found
}

/**
 * Necessary condition for each built-in to match, checked before its pattern runs.
 * A gate may let a non-matching string through, never reject a matching one:
 * tighten a pattern and its gate together.
 */
const builtinGates: Record<BuiltinPatternName, [minLength: number, signals: number]> = {
  bearer: [15, BEARER],
  apiKeys: [15, API_KEY_HEAD],
  privateKey: [27, PEM_HEAD],
  urlPassword: [7, URL_SCHEME | AT],
  iban: [16, DIGIT],
  creditCard: [16, DIGIT_RUN],
  email: [6, AT],
  ipv4: [7, DIGIT | DOT],
  phone: [7, DIGIT | PHONE_LEAD],
  jwt: [5, JWT_HEAD],
}

/** Every name accepted by `RedactConfig.builtins`: the value patterns plus key-based `secrets`. */
export type BuiltinRedactName = BuiltinPatternName | 'secrets'

/**
 * Keys whose name ends in one of the secret words, case-insensitive:
 * `password`, `newPassword`, `client_secret`, `accessToken`, `API_TOKEN`,
 * `apiKey`, `private_key`, `credentials`, `authorization`, `dsn`, `connectionString`.
 * Suffixes only, so `cacheKey`, `idempotencyKey` and `tokensPerSecond` do not match.
 */
const SECRET_KEY = /(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|credentials|authorization|dsn|connection[_-]?string)$/i

/** The last letters a {@link SECRET_KEY} match can end in (`d`, `t`, `n`, `y`, `s`, `g`); checking the last character rules most keys out first. */
const SECRET_KEY_ENDINGS = new Set('dtnysg'.split('').map(c => c.charCodeAt(0)))

function isSecretKey(key: string): boolean {
  const last = key.charCodeAt(key.length - 1) | 0x20
  return SECRET_KEY_ENDINGS.has(last) && SECRET_KEY.test(key)
}

/** Booleans and `null` under a secret key carry no secret (`hasPassword: true`). */
function isSecretField(key: string, value: unknown): boolean {
  return value !== null && value !== undefined && typeof value !== 'boolean' && isSecretKey(key)
}

/** A non-empty `name=value` pair opened by the `?`, `&` or `#` of a URL query string or fragment. */
const URL_PARAM = /([?&#])([^\s=&#?]+)=([^\s&#]+)/g

/** A percent escape of an ASCII character. Others cannot end a {@link SECRET_KEY} name and stay as written. */
const ASCII_ESCAPE = /%([0-7][\da-f])/gi

function isSecretParamName(name: string): boolean {
  const decoded = name.includes('%')
    ? name.replace(ASCII_ESCAPE, (_escape: string, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    : name
  return isSecretKey(decoded)
}

/** A URL userinfo with a password, which may hold `?`, `#` and `=`, or a {@link URL_PARAM}. Only the second captures. */
const USERINFO_OR_URL_PARAM = new RegExp(`${builtinPatterns.urlPassword.pattern.source}|${URL_PARAM.source}`, 'gi')

const QUERY_MARK = /[?#]/g

/** Index of the first `?` or `#` outside a URL userinfo, or -1. */
function queryStart(value: string): number {
  if (!value.includes('://')) return value.search(/[?#]/)

  // Search again only when a userinfo covers the mark found, so each scan starts past the last one.
  let start = indexOfQuery(value, 0)
  for (const userinfo of value.matchAll(builtinPatterns.urlPassword.pattern)) {
    if (start === -1 || start < userinfo.index) return start
    const end = userinfo.index + userinfo[0].length
    if (start < end) start = indexOfQuery(value, end)
  }
  return start
}

function indexOfQuery(value: string, from: number): number {
  QUERY_MARK.lastIndex = from
  return QUERY_MARK.exec(value)?.index ?? -1
}

/**
 * Replace the value of every query or fragment parameter whose name is a
 * {@link SECRET_KEY} (`?access_token=…`, `#token=…`) in a string. Only the part
 * from the first `?` or `#` is read, so a string with neither is returned as is.
 * A URL userinfo is left whole for `urlPassword`, which needs it up to the `@`;
 * a URL inside a parameter value belongs to that parameter.
 */
function redactSecretParams(value: string, replacement: RedactReplacement, path: Array<string | number>, key: string): string {
  const start = queryStart(value)
  if (start === -1 || !value.includes('=', start)) return value

  const tail = value.slice(start)
  const redacted = tail.replace(USERINFO_OR_URL_PARAM, (match: string, separator?: string, name?: string, param?: string) =>
    separator !== undefined && isSecretParamName(name!)
      ? `${separator}${name}=${resolveReplacement(replacement, param, { path: path.join('.'), key })}`
      : match)
  return redacted === tail ? value : value.slice(0, start) + redacted
}

/**
 * Replace every value stored under a {@link SECRET_KEY} key, at any depth, and
 * every secret query or fragment parameter inside a string value.
 * Booleans and `null` carry no secret (`hasPassword: true`) and are kept.
 * Mutates `obj` in place (use on a clone).
 */
function redactSecretKeys(obj: unknown, replacement: RedactReplacement, path: Array<string | number> = []): void {
  if (obj === null || typeof obj !== 'object') return

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const item = obj[i]
      path.push(i)
      if (typeof item === 'string') {
        const redacted = redactSecretParams(item, replacement, path, String(i))
        if (redacted !== item) obj[i] = redacted
      } else {
        redactSecretKeys(item, replacement, path)
      }
      path.pop()
    }
    return
  }

  if (obj instanceof Map || obj instanceof Set) {
    redactCollection(obj, '', (value, key, _path, named) => {
      path.push(key)
      let next = value
      if (named && isSecretField(key, value)) next = resolveReplacement(replacement, value, { path: path.join('.'), key })
      else if (typeof value === 'string') next = redactSecretParams(value, replacement, path, key)
      else redactSecretKeys(value, replacement, path)
      path.pop()
      return next
    })
    return
  }

  // The dotted path is only built for a field that is replaced.
  const record = obj as Record<string, unknown>
  for (const key of redactableKeys(record)) {
    const value = record[key]
    path.push(key)
    if (isSecretField(key, value)) {
      const fullPath = path.join('.')
      setRedacted(record, key, resolveReplacement(replacement, value, { path: fullPath, key }), fullPath)
    } else if (typeof value === 'string') {
      const redacted = redactSecretParams(value, replacement, path, key)
      if (redacted !== value) setRedacted(record, key, redacted, path.join('.'))
    } else {
      redactSecretKeys(value, replacement, path)
    }
    path.pop()
  }
}

/**
 * Resolve a `redact` option (boolean or object) into a concrete `RedactConfig`.
 *
 * - `true` → all built-in patterns with smart masking, no custom paths
 * - `{ ... }` → built-in maskers merged with user config (opt-out: `builtins: false`)
 * - `false` / `undefined` → `undefined` (no redaction)
 */
export function resolveRedactConfig(input: boolean | RedactConfig | undefined): RedactConfig | undefined {
  if (input === undefined || input === false) return undefined

  if (input === true) {
    return { _maskers: builtinMaskers(), _secretKeys: true }
  }

  if (input.builtins === false) {
    return {
      ...input,
      _pathMatchers: compileRedactPathMatchers(input.paths),
    }
  }

  const { builtins } = input
  const maskers = Array.isArray(builtins)
    ? builtinMaskers(name => builtins.includes(name))
    : builtinMaskers()

  return {
    ...input,
    _maskers: maskers,
    _secretKeys: !Array.isArray(input.builtins) || input.builtins.includes('secrets'),
    _pathMatchers: compileRedactPathMatchers(input.paths),
  }
}

/** Fresh maskers for the selected built-ins (all of them by default), in {@link builtinPatterns} order. */
function builtinMaskers(include: (name: BuiltinPatternName) => boolean = () => true): Masker[] {
  return (Object.keys(builtinPatterns) as BuiltinPatternName[])
    .filter(include)
    .map(name => [cloneRegex(builtinPatterns[name].pattern), builtinPatterns[name].mask, ...builtinGates[name]])
}

function cloneRegex(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags)
}

/** Who did what is what an audit record is for, so an audit store keeps these values. */
const IDENTITY_PATTERN_SOURCES = new Set([builtinPatterns.email, builtinPatterns.ipv4, builtinPatterns.phone].map(p => p.pattern.source))

/**
 * @internal The redaction an audit store applies: `config` without the email,
 * IPv4 and phone maskers. Paths, `secrets`, custom patterns and the credential
 * and card maskers still apply.
 */
export function withoutIdentityMaskers(config: RedactConfig): RedactConfig {
  if (!config._maskers?.length) return config
  return { ...config, _maskers: config._maskers.filter(([pattern]) => !IDENTITY_PATTERN_SOURCES.has(pattern.source)) }
}

/** @internal Set on wide events after initLogger redaction so middleware skips a second pass. */
export const globallyRedacted = Symbol.for('evlog.globallyRedacted')

/** @internal Mark a wide event as already redacted by {@link initLogger}. */
export function markGloballyRedacted(event: Record<string, unknown>): void {
  Object.defineProperty(event, globallyRedacted, { value: true, enumerable: false, configurable: true })
}

/** @internal Whether global redaction already ran on this wide event. */
export function isGloballyRedacted(event: Record<string, unknown>): boolean {
  return Reflect.has(event, globallyRedacted)
}

const NOT_PLAIN = Symbol('evlog.notPlain')

/**
 * Deep-copy a tree of primitives, plain objects and dense arrays. Returns
 * `NOT_PLAIN` for anything `structuredClone` treats differently (class
 * instances, `Date`, `Map`, functions, shared or circular references), so the
 * caller can hand the whole event to it instead.
 */
function clonePlainValue(value: unknown, seen: Set<object>): unknown {
  if (value === null) return value
  const type = typeof value
  if (type !== 'object') {
    return type === 'function' || type === 'symbol' ? NOT_PLAIN : value
  }

  const source = value as object
  if (seen.has(source)) return NOT_PLAIN
  seen.add(source)

  if (Array.isArray(source)) {
    const { length } = source
    if (Object.keys(source).length !== length) return NOT_PLAIN
    const out = new Array<unknown>(length)
    for (let i = 0; i < length; i++) {
      if (!(i in source)) return NOT_PLAIN
      const copy = clonePlainValue(source[i], seen)
      if (copy === NOT_PLAIN) return NOT_PLAIN
      out[i] = copy
    }
    return out
  }

  if (Object.getPrototypeOf(source) !== Object.prototype) return NOT_PLAIN

  const record = source as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(record)) {
    // Assigning `__proto__` would set the prototype of the copy instead of a field.
    if (key === '__proto__') return NOT_PLAIN
    const copy = clonePlainValue(record[key], seen)
    if (copy === NOT_PLAIN) return NOT_PLAIN
    out[key] = copy
  }
  return out
}

function clonePlainEvent(event: Record<string, unknown>): Record<string, unknown> | undefined {
  try {
    const copy = clonePlainValue(event, new Set())
    return copy === NOT_PLAIN ? undefined : copy as Record<string, unknown>
  } catch {
    return undefined
  }
}

const CIRCULAR = '[Circular]'

/**
 * Clone before redaction. Wide events are JSON-shaped, so a plain copy covers
 * them; anything else goes through `structuredClone`, then JSON when
 * `structuredClone` rejects non-cloneable values (functions, symbols, etc.).
 * Every redaction stage writes into the copy, so it shares no record, array,
 * Map, Set or Error with the caller and holds no cycle.
 */
function cloneForRedaction(event: Record<string, unknown>): Record<string, unknown> {
  const plain = clonePlainEvent(event)
  if (plain !== undefined) return plain

  let copy: Record<string, unknown>
  try {
    copy = structuredClone(event)
  } catch {
    try {
      return JSON.parse(JSON.stringify(event)) as Record<string, unknown>
    } catch {
      return copyContainers(event) as Record<string, unknown>
    }
  }
  breakCycles(copy)
  return copy
}

/**
 * Replace every reference back to an ancestor with `'[Circular]'`, in place.
 * `structuredClone` keeps cycles, and the redaction stages would follow one forever.
 */
function breakCycles(node: unknown, ancestors = new Set<object>(), done = new Set<object>()): unknown {
  if (node === null || typeof node !== 'object') return node
  if (ancestors.has(node)) return CIRCULAR
  // A value reached again through another path was already cut, so shared values cost one visit.
  if (done.has(node)) return node
  ancestors.add(node)

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const next = breakCycles(node[i], ancestors, done)
      if (next !== node[i]) node[i] = next
    }
  } else if (node instanceof Map || node instanceof Set) {
    redactCollection(node, '', value => breakCycles(value, ancestors, done))
  } else {
    const record = node as Record<string, unknown>
    for (const key of redactableKeys(record)) {
      const next = breakCycles(record[key], ancestors, done)
      if (next !== record[key]) setRedacted(record, key, next, key)
    }
  }

  ancestors.delete(node)
  done.add(node)
  return node
}

const ERROR_TEXT_FIELDS = ['name', 'message', 'stack'] as const

/**
 * Copy for an event neither `structuredClone` nor JSON can copy, such as one holding
 * both a function and a BigInt. Copies the records, arrays, Maps, Sets and Errors the
 * redaction stages write into, with every own property (a non-enumerable `toJSON`
 * included), and keeps other values by reference. A value referenced twice is copied once.
 */
function copyContainers(value: unknown, ancestors = new Set<object>(), copies = new Map<object, unknown>()): unknown {
  if (value === null || typeof value !== 'object') return value
  if (ancestors.has(value)) return CIRCULAR
  if (copies.has(value)) return copies.get(value)
  if (!Array.isArray(value) && !(value instanceof Map) && !(value instanceof Set) && !(value instanceof Error) && !isFieldRecord(value)) {
    return value
  }
  ancestors.add(value)

  let copy: unknown
  if (Array.isArray(value)) {
    copy = value.map(item => copyContainers(item, ancestors, copies))
  } else if (value instanceof Map) {
    copy = new Map([...value].map(([key, item]) => [key, copyContainers(item, ancestors, copies)]))
  } else if (value instanceof Set) {
    copy = new Set([...value].map(item => copyContainers(item, ancestors, copies)))
  } else {
    const source = value as Record<PropertyKey, unknown>
    const record = Object.create(Object.getPrototypeOf(source)) as Record<PropertyKey, unknown>
    const isError = source instanceof Error
    for (const key of Reflect.ownKeys(source)) {
      if (isError && (ERROR_TEXT_FIELDS as readonly PropertyKey[]).includes(key)) continue
      const descriptor = Object.getOwnPropertyDescriptor(source, key)!
      if ('value' in descriptor) descriptor.value = copyContainers(descriptor.value, ancestors, copies)
      Object.defineProperty(record, key, descriptor)
    }
    // V8 keeps `stack` in an accessor tied to the original, and a platform error's
    // `name` and `message` are prototype getters that throw on a copy.
    if (isError) {
      for (const key of ERROR_TEXT_FIELDS) {
        Object.defineProperty(record, key, { value: source[key], writable: true, configurable: true })
      }
    }
    copy = record
  }

  ancestors.delete(value)
  copies.set(value, copy)
  return copy
}

/**
 * Redact sensitive data from a wide event without mutating the input.
 *
 * Returns a deep clone with redaction applied. Strategies run in order:
 * 0. **Transform**: user hook, sees raw values so it can derive replacements; the stages below still run after it.
 * 1. **Path-based**: dot-notation paths with optional globs (`password`, `**.password`, `*_token`, `user.*`) — full value replacement.
 *    The `secrets` built-in adds every key ending in a secret word (`password`, `token`, `apiKey`, `dsn`, ...),
 *    and URL query and fragment parameters with those names.
 * 2. **Masker-based**: built-in patterns with smart partial masking (e.g. `****1111`).
 * 3. **Pattern-based**: custom RegExp patterns on string values replaced with `replacement`.
 * 4. **Error text**: in an error's `message` and `stack`, the value after a `secrets` key name or a bare `paths` key (`password=…`).
 *
 * @returns A redacted deep clone of `event`.
 */
export function redactEvent(event: Record<string, unknown>, config: RedactConfig): Record<string, unknown> {
  const clone = cloneForRedaction(event)
  const replacement = config.replacement ?? DEFAULT_REPLACEMENT

  // Runs first so the hook sees raw values; declarative stages then still apply
  // to whatever it leaves behind, so a hook that misses a field is not the last
  // line of defence. Failures are reported and swallowed like drain failures.
  if (config.transform) {
    try {
      config.transform(clone as WideEvent)
    } catch (err) {
      console.error('[evlog] redact transform failed:', err)
    }
    // The hook can link the event back to itself, which the stages below would follow forever.
    breakCycles(clone)
  }

  // Configs resolved via resolveRedactConfig carry precompiled matchers; compile lazily for ad-hoc configs.
  const pathMatchers = config._pathMatchers ?? compileRedactPathMatchers(config.paths)
  if (pathMatchers) {
    redactPathsInTree(clone, pathMatchers, replacement)
  }

  if (config._secretKeys) {
    redactSecretKeys(clone, replacement)
  }

  if (config._maskers?.length) {
    applyMaskersToTree(clone, config._maskers)
  }

  if (config.patterns?.length) {
    redactPatterns(clone, config.patterns, replacement)
  }

  // Last, so a custom pattern sees a credential whole before part of it is replaced.
  const isErrorTextKey = errorTextKeyMatcher(config._secretKeys === true, pathMatchers)
  if (isErrorTextKey) {
    redactErrorTextInTree(clone, isErrorTextKey, replacement)
  }

  return clone
}

function redactPatterns(obj: unknown, patterns: RegExp[], replacement: RedactReplacement, prefix = ''): void {
  if (obj === null || obj === undefined) return

  if (obj instanceof Map || obj instanceof Set) {
    redactCollection(obj, prefix, (value, key, path) => {
      if (typeof value === 'string') return applyPatterns(value, patterns, replacement, path, key)
      redactPatterns(value, patterns, replacement, path)
      return value
    })
    return
  }

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const key = String(i)
      const fullPath = prefix ? `${prefix}.${key}` : key
      if (typeof obj[i] === 'string') {
        obj[i] = applyPatterns(obj[i] as string, patterns, replacement, fullPath, key)
      } else if (typeof obj[i] === 'object') {
        redactPatterns(obj[i], patterns, replacement, fullPath)
      }
    }
    return
  }

  if (typeof obj === 'object') {
    const record = obj as Record<string, unknown>
    for (const key of redactableKeys(record)) {
      const val = record[key]
      const fullPath = prefix ? `${prefix}.${key}` : key
      if (typeof val === 'string') {
        setRedacted(record, key, applyPatterns(val, patterns, replacement, fullPath, key), fullPath)
      } else if (typeof val === 'object') {
        redactPatterns(val, patterns, replacement, fullPath)
      }
    }
  }
}

// eslint-disable-next-line max-params
function applyPatterns(
  value: string,
  patterns: RegExp[],
  replacement: RedactReplacement,
  path: string,
  key: string,
): string {
  let result = value
  for (const pattern of patterns) {
    if (typeof replacement === 'string') {
      result = result.replace(pattern, replacement)
      continue
    }
    result = result.replace(pattern, (...args) => {
      const match = args[0] as string
      return resolveReplacement(replacement, match, { path, key, groups: captureGroups(args) })
    })
  }
  return result
}

/**
 * Extract the capture groups from a `String.prototype.replace` callback's args.
 * Trailing args are `offset, string` — plus a named-groups object when the
 * pattern declares any.
 */
function captureGroups(args: unknown[]): Array<string | undefined> {
  const last = args.at(-1)
  const trailing = typeof last === 'object' && last !== null ? 3 : 2
  return args.slice(1, Math.max(1, args.length - trailing)) as Array<string | undefined>
}

function applyMaskersToTree(obj: unknown, maskers: Masker[]): void {
  if (obj === null || obj === undefined) return

  if (obj instanceof Map || obj instanceof Set) {
    redactCollection(obj, '', (value, key, _path, named) => {
      if (typeof value !== 'string') {
        applyMaskersToTree(value, maskers)
        return value
      }
      return named && isTraceIdField(key, value) ? value : applyMaskers(value, maskers)
    })
    return
  }

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      if (typeof obj[i] === 'string') {
        const masked = applyMaskers(obj[i] as string, maskers)
        if (masked !== obj[i]) obj[i] = masked
      } else if (typeof obj[i] === 'object') {
        applyMaskersToTree(obj[i], maskers)
      }
    }
    return
  }

  if (typeof obj === 'object') {
    const record = obj as Record<string, unknown>
    for (const key of redactableKeys(record)) {
      const val = record[key]
      if (typeof val === 'string') {
        if (isTraceIdField(key, val)) continue
        const masked = applyMaskers(val, maskers)
        if (masked !== val) setRedacted(record, key, masked, key)
      } else if (typeof val === 'object') {
        applyMaskersToTree(val, maskers)
      }
    }
  }
}

function applyMaskers(value: string, maskers: Masker[]): string {
  let result = value
  let probed = 0
  let found = 0
  for (const [pattern, mask, minLength, signals] of maskers) {
    if (result.length < minLength) continue

    const unprobed = signals & ~probed
    if (unprobed !== 0) {
      found |= probeSignals(result, unprobed)
      probed |= unprobed
    }
    if ((found & signals) !== signals) continue

    // `replace` with a mask function costs more than `test` on a string that does not match.
    if (!pattern.test(result)) continue
    result = result.replace(pattern, mask)
    probed = 0
    found = 0
  }
  return result
}

/**
 * Whether a `redact` option carries function-valued policy (`replacement` or
 * `transform`).
 *
 * Build-time config bridges (`__EVLOG_CONFIG__`, `process.env.__EVLOG_CONFIG`)
 * go through `JSON.stringify`, which drops functions without a word. Modules
 * that serialize user config call this first so a policy declared in
 * `nuxt.config.ts` fails loudly instead of silently not redacting — the same
 * class of defect as #408 and #441.
 */
export function hasFunctionRedactPolicy(redact: unknown): boolean {
  if (!redact || typeof redact !== 'object') return false
  const config = redact as Record<string, unknown>
  return typeof config.replacement === 'function' || typeof config.transform === 'function'
}

/** Message shared by every config bridge that serializes `redact` through JSON. */
export const FUNCTION_REDACT_POLICY_WARNING
  = '[evlog] redact.replacement / redact.transform is a function and cannot be serialized into the build config. '
    + 'Declare it at runtime instead — initLogger({ redact: { ... } }) from a server plugin — or use a string replacement.'

/**
 * Prepare a `redact` config for the config bridges (`__EVLOG_CONFIG__`,
 * `process.env.__EVLOG_CONFIG`, a framework runtimeConfig). RegExp patterns
 * are rewritten in place to `{ source, flags }` — the shape
 * `deserializeRegexList` reads back — because JSON.stringify reduces a
 * RegExp to `{}` and the pattern is silently dropped. A function-valued
 * policy cannot survive any bridge; warn so the missing redaction is loud.
 * Modules that serialize user config call this before `JSON.stringify`.
 */
export function prepareRedactForBridge(redact: unknown): void {
  if (hasFunctionRedactPolicy(redact)) {
    console.warn(FUNCTION_REDACT_POLICY_WARNING)
  }
  if (!redact || typeof redact !== 'object') return
  const { patterns } = redact as { patterns?: unknown }
  if (!Array.isArray(patterns)) return
  ;(redact as { patterns: unknown[] }).patterns = patterns.map(p =>
    p instanceof RegExp ? { source: p.source, flags: p.flags } : p,
  )
}

/**
 * Normalize a redact config that may have been deserialized from JSON
 * (e.g. via `process.env.__EVLOG_CONFIG`). Converts pattern strings
 * back to RegExp instances, then resolves built-in patterns.
 */
export function normalizeRedactConfig(raw: boolean | Record<string, unknown> | undefined): RedactConfig | undefined {
  if (raw === undefined || raw === false) return undefined
  if (raw === true) return resolveRedactConfig(true)

  const config: RedactConfig = {}

  if (Array.isArray(raw.paths)) {
    config.paths = raw.paths as string[]
  }

  // Function-valued policy survives only when the config object reached us live
  // (e.g. Nitro's in-process runtimeConfig). Through the JSON bridges it is gone
  // before this point — `hasFunctionRedactPolicy` warns at that boundary instead.
  if (typeof raw.replacement === 'string' || typeof raw.replacement === 'function') {
    config.replacement = raw.replacement as RedactReplacement
  }

  if (typeof raw.transform === 'function') {
    config.transform = raw.transform as (event: WideEvent) => void
  }

  if (raw.builtins === false) {
    config.builtins = false
  } else if (Array.isArray(raw.builtins)) {
    config.builtins = raw.builtins as BuiltinRedactName[]
  }

  if (Array.isArray(raw.patterns)) {
    config.patterns = deserializeRegexList(raw.patterns)
  }

  return resolveRedactConfig(config)
}

function deserializeRegexList(raw: unknown[]): RegExp[] {
  const patterns: RegExp[] = []
  for (const p of raw) {
    try {
      if (p instanceof RegExp) {
        patterns.push(cloneRegex(p))
        continue
      }
      if (typeof p === 'string') {
        patterns.push(new RegExp(p, 'g'))
        continue
      }
      if (typeof p !== 'object' || p === null) continue
      if (typeof (p as { source?: unknown }).source !== 'string') {
        console.warn('[normalizeRedactConfig] Ignoring redact pattern object without a `source` field')
        continue
      }
      const flags = typeof (p as { flags?: unknown }).flags === 'string'
        ? (p as { flags: string }).flags
        : 'g'
      patterns.push(new RegExp((p as { source: string }).source, flags))
    } catch {
      console.warn('[normalizeRedactConfig] Ignoring invalid redact regex entry')
    }
  }
  return patterns
}
