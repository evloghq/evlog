import type { RequestLogger } from '../types'
import { matchesPattern } from '../utils'

/**
 * Minimal session shape returned by Better Auth's `api.getSession`.
 */
export interface BetterAuthSession {
  user: object
  session: object
}

/**
 * Default loose session shape used when no specific Better Auth instance type is inferred.
 */
export interface DefaultBetterAuthSession {
  user: Record<string, unknown>
  session: Record<string, unknown>
}

/**
 * Minimal type for the Better Auth instance.
 * Only requires `api.getSession` — compatible with any Better Auth configuration.
 *
 * Headers are typed as `Headers` (not a wider union) so a real Better Auth
 * instance is assignable. Record-style headers are normalized internally
 * before being passed to `auth.api.getSession`.
 * @upstream npm:better-auth packages/better-auth/src/api/routes/session.ts#getSession
 */
export interface BetterAuthInstance<TSession extends BetterAuthSession = BetterAuthSession> {
  api: {
    getSession: (opts: {
      headers: Headers
    }) => Promise<TSession | null | undefined>
  }
}

type InferBetterAuthSession<TAuth extends BetterAuthInstance> =
  NonNullable<Awaited<ReturnType<TAuth['api']['getSession']>>>

/**
 * A Better Auth instance, or a function that returns one (or a promise of one)
 * for apps that create Better Auth lazily. The function is called on the first
 * request that needs a session, and its result is reused; a rejected promise
 * is retried on the next request.
 */
export type BetterAuthSource<TAuth extends BetterAuthInstance = BetterAuthInstance> = TAuth | (() => TAuth | Promise<TAuth>)

/**
 * Headers in any shape commonly produced by HTTP frameworks.
 * Normalized internally to a `Headers` instance before calling Better Auth.
 */
export type HeadersInput = Headers | Record<string, string | string[] | undefined>

/**
 * Nitro v2 / H3 v1 request event shape accepted by {@link createAuthIdentifier}.
 */
export interface NitroV2AuthEvent {
  path: string
  headers: HeadersInput
  context: object
}

/**
 * Nitro v3 / H3 v2 (`HTTPEvent`) request event shape accepted by {@link createAuthIdentifier}.
 */
export interface NitroV3AuthEvent {
  req: {
    url: string
    headers: HeadersInput
    context?: object
  }
}

/**
 * Event shape accepted by {@link createAuthIdentifier} (Nitro v2 and Nitro v3).
 */
export type AuthIdentifierEvent = NitroV2AuthEvent | NitroV3AuthEvent

function toHeaders(input: HeadersInput): Headers {
  if (input instanceof Headers) return input
  const headers = new Headers()
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item)
    } else {
      headers.set(key, value)
    }
  }
  return headers
}

/**
 * User fields extracted from a Better Auth session.
 */
export interface AuthUserData {
  id: string
  name?: string
  email?: string
  image?: string
  emailVerified?: boolean
  createdAt?: string
}

/**
 * Session fields extracted from a Better Auth session.
 */
export interface AuthSessionData {
  id: string
  expiresAt?: string
  ipAddress?: string
  userAgent?: string
  createdAt?: string
  /** Admin user ID when the Better Auth `admin` plugin is impersonating this session. */
  impersonatedBy?: string
  /** Active organization ID from the Better Auth `organization` plugin. */
  activeOrganizationId?: string
  /** Active team ID from the Better Auth `organization` plugin. */
  activeTeamId?: string
}

export interface IdentifyOptions<TSession extends BetterAuthSession = DefaultBetterAuthSession> {
  /**
   * Privacy-first ID-only mode. Emits only `userId` (no `user` object unless
   * `fields` is set, no `session` metadata unless `session: true`), rejects
   * email-shaped user IDs, and skips Better Auth anonymous users unless
   * `skipAnonymous: false`.
   * @default false
   */
  minimal?: boolean
  /**
   * Skip identifying users created by Better Auth's `anonymous` plugin
   * (`user.isAnonymous === true`) so anonymous visitors are not assigned a
   * `userId` (and do not create person profiles in drains like PostHog).
   * @default false (`true` when `minimal: true`)
   */
  skipAnonymous?: boolean
  /**
   * Whether to mask the user email (e.g. `h***@domain.com`).
   * @default false
   */
  maskEmail?: boolean
  /**
   * Whether to include session metadata on the wide event.
   * @default true (`false` when `minimal: true`)
   */
  session?: boolean
  /**
   * Whitelist of user fields to include.
   * @default ['id', 'name', 'email', 'image', 'emailVerified', 'createdAt']
   */
  fields?: string[]
  /**
   * Extend the wide event with additional fields derived from the session.
   * Useful for Better Auth plugins (organizations, roles, etc.).
   *
   * @example
   * ```ts
   * identifyUser(log, session, {
   *   extend: (session) => ({
   *     organizationId: session.session.activeOrganizationId,
   *     role: session.user.role,
   *   }),
   * })
   * ```
   */
  extend?: (session: TSession) => Record<string, unknown> | undefined
}

export interface AuthMiddlewareOptions<TSession extends BetterAuthSession = DefaultBetterAuthSession> extends IdentifyOptions<TSession> {
  /**
   * Route patterns to skip session resolution (glob).
   * @default ['/api/auth/**']
   */
  exclude?: string[]
  /**
   * Route patterns to apply session resolution (glob).
   * If set, only matching routes are resolved.
   */
  include?: string[]
  /**
   * Skip session resolution when `userId` is already set on the logger
   * (for example by a Bearer-token or API-key auth layer).
   * @default true
   */
  skipIfIdentified?: boolean
  /**
   * Skip calling `auth.api.getSession()` when the request carries none of the
   * expected credential headers (`cookie`, `authorization`). Pass an array of
   * header names to customize which headers count (e.g. `['cookie', 'x-api-key']`).
   * @default false
   */
  skipWithoutCredentials?: boolean | string[]
  /**
   * Called after a user is successfully identified.
   * Use to add conditional logic based on user data (e.g. tag requests for tail sampling).
   */
  onIdentify?: (log: RequestLogger, session: TSession) => void | Promise<void>
  /**
   * Called when no session is found (anonymous request).
   */
  onAnonymous?: (log: RequestLogger) => void | Promise<void>
}

export type AuthIdentifierOptions<TSession extends BetterAuthSession = DefaultBetterAuthSession> = AuthMiddlewareOptions<TSession>

const DEFAULT_USER_FIELDS = ['id', 'name', 'email', 'image', 'emailVerified', 'createdAt']
const DEFAULT_CREDENTIAL_HEADERS = ['cookie', 'authorization']

function isEmailShaped(value: string): boolean {
  if (/\s/.test(value)) return false
  const at = value.indexOf('@')
  if (at <= 0 || value.indexOf('@', at + 1) !== -1) return false
  const dot = value.lastIndexOf('.')
  return dot > at + 1 && dot < value.length - 1
}

const isDev = typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production'

/**
 * Mask an email address for safe logging: `hugo@example.com` -> `h***@example.com`.
 */
export function maskEmail(email: string): string {
  const atIndex = email.indexOf('@')
  if (atIndex <= 0) return '***'
  return `${email[0]}***${email.slice(atIndex)}`
}

function extractUserData<TSession extends BetterAuthSession>(
  user: Record<string, unknown>,
  options?: IdentifyOptions<TSession>,
): AuthUserData {
  const fields = options?.fields ?? DEFAULT_USER_FIELDS
  const data: Record<string, unknown> = {}

  if (user.id !== undefined && user.id !== null) {
    data.id = user.id
  }

  for (const field of fields) {
    if (field === 'id') continue
    const value = user[field]
    if (value === undefined || value === null) continue

    if (field === 'email' && options?.maskEmail && typeof value === 'string') {
      data[field] = maskEmail(value)
    } else if (field === 'createdAt' && value instanceof Date) {
      data[field] = value.toISOString()
    } else {
      data[field] = value
    }
  }

  return data as unknown as AuthUserData
}

function extractSessionData(
  session: Record<string, unknown>,
): AuthSessionData {
  const data: AuthSessionData = {
    id: session.id !== undefined && session.id !== null ? String(session.id) : '',
  }

  if (session.expiresAt) {
    data.expiresAt = session.expiresAt instanceof Date
      ? session.expiresAt.toISOString()
      : String(session.expiresAt)
  }
  if (typeof session.ipAddress === 'string') data.ipAddress = session.ipAddress
  if (typeof session.userAgent === 'string') data.userAgent = session.userAgent
  if (session.createdAt) {
    data.createdAt = session.createdAt instanceof Date
      ? session.createdAt.toISOString()
      : String(session.createdAt)
  }
  if (typeof session.impersonatedBy === 'string' && session.impersonatedBy.length > 0) {
    data.impersonatedBy = session.impersonatedBy
  }
  if (typeof session.activeOrganizationId === 'string' && session.activeOrganizationId.length > 0) {
    data.activeOrganizationId = session.activeOrganizationId
  }
  if (typeof session.activeTeamId === 'string' && session.activeTeamId.length > 0) {
    data.activeTeamId = session.activeTeamId
  }

  return data
}

/**
 * Identify a user on a wide event from a Better Auth session result.
 *
 * Sets `userId`, and unless `minimal: true`, `user` and `session` fields on the
 * logger. Only extracts whitelisted fields and never logs passwords or tokens.
 * Surfaces `impersonatedBy` from Better Auth's `admin` plugin under `auth.impersonatedBy`
 * (and `session.impersonatedBy` when session metadata is enabled).
 *
 * Returns `true` if the user was identified, `false` if session data was missing
 * or skipped (e.g. anonymous user or email-shaped ID in `minimal` mode).
 *
 * @example
 * ```ts
 * import { identifyUser } from 'evlog/better-auth'
 *
 * const session = await auth.api.getSession({ headers: event.headers })
 * if (session) {
 *   identifyUser(log, session)
 * }
 * ```
 *
 * @example Privacy-first ID-only mode (ideal with PostHog)
 * ```ts
 * identifyUser(log, session, { minimal: true })
 * // sets only { userId }
 * ```
 *
 * @example With email masking
 * ```ts
 * identifyUser(log, session, { maskEmail: true })
 * // user.email → "h***@example.com"
 * ```
 *
 * @example With extend for Better Auth plugins
 * ```ts
 * identifyUser(log, session, {
 *   extend: (s) => ({
 *     organizationId: s.session.activeOrganizationId,
 *     role: s.user.role,
 *   }),
 * })
 * ```
 */
export function identifyUser<TSession extends BetterAuthSession = DefaultBetterAuthSession>(
  log: RequestLogger,
  session: TSession,
  options?: IdentifyOptions<TSession>,
): boolean {
  const userRecord = session.user as Record<string, unknown>
  const sessionRecord = (session.session ?? {}) as Record<string, unknown>

  const rawId = userRecord.id
  if (rawId === undefined || rawId === null || rawId === '') return false

  const skipAnonymous = options?.skipAnonymous ?? (options?.minimal === true)
  if (skipAnonymous && userRecord.isAnonymous === true) return false

  const idString = String(rawId)
  if (options?.minimal && isEmailShaped(idString)) return false

  const includeUser = !options?.minimal || options.fields !== undefined
  const includeSession = options?.session ?? !options?.minimal

  const data: Record<string, unknown> = {
    userId: rawId,
  }

  if (includeUser) {
    data.user = extractUserData(userRecord, options)
  }

  if (includeSession && session.session) {
    data.session = extractSessionData(sessionRecord)
  }

  const impersonatedBy = typeof sessionRecord.impersonatedBy === 'string' && sessionRecord.impersonatedBy.length > 0
    ? sessionRecord.impersonatedBy
    : undefined
  if (impersonatedBy && (!options?.minimal || !isEmailShaped(impersonatedBy))) {
    data.auth = { impersonatedBy }
  }

  if (options?.extend) {
    const extra = options.extend(session)
    if (extra) {
      if (data.auth && typeof extra.auth === 'object' && extra.auth !== null && !Array.isArray(extra.auth)) {
        const { auth: extraAuth, ...rest } = extra
        Object.assign(data, rest)
        data.auth = { ...(data.auth as Record<string, unknown>), ...(extraAuth as Record<string, unknown>) }
      } else {
        Object.assign(data, extra)
      }
    }
  }

  log.set(data)
  return true
}

function normalizePath(input: string): string {
  let path = input
  if (path.startsWith('http://') || path.startsWith('https://')) {
    try {
      path = new URL(path).pathname
    } catch {
      // fall through to query/hash stripping
    }
  }
  const queryIndex = path.indexOf('?')
  const hashIndex = path.indexOf('#')
  let end = path.length
  if (queryIndex !== -1 && queryIndex < end) end = queryIndex
  if (hashIndex !== -1 && hashIndex < end) end = hashIndex
  return end === path.length ? path : path.slice(0, end)
}

function shouldResolve(path: string, options?: { exclude?: string[], include?: string[] }): boolean {
  const pathname = normalizePath(path)
  const exclude = options?.exclude ?? ['/api/auth/**']
  for (const pattern of exclude) {
    if (matchesPattern(pathname, pattern)) return false
  }

  if (options?.include) {
    for (const pattern of options.include) {
      if (matchesPattern(pathname, pattern)) return true
    }
    return false
  }

  return true
}

function hasCredentialHeader(headers: HeadersInput, config: boolean | string[] | undefined): boolean {
  if (!config) return true
  const names = Array.isArray(config) ? config : DEFAULT_CREDENTIAL_HEADERS
  if (names.length === 0) return true

  if (headers instanceof Headers) {
    return names.some((name) => {
      const value = headers.get(name)
      return value !== null && value.trim().length > 0
    })
  }

  const targets = new Set(names.map(name => name.toLowerCase()))
  for (const [key, value] of Object.entries(headers)) {
    if (!targets.has(key.toLowerCase())) continue
    if (typeof value === 'string' && value.trim().length > 0) return true
    if (Array.isArray(value) && value.some(item => item.trim().length > 0)) return true
  }
  return false
}

function isAlreadyIdentified(log: RequestLogger): boolean {
  if (typeof log.getContext !== 'function') return false
  const { userId } = log.getContext()
  return userId !== undefined && userId !== null && userId !== ''
}

/**
 * Create an async function that resolves a Better Auth session from headers
 * and identifies the user on the logger.
 *
 * Works with any framework — just pass the auth instance (or a function that
 * returns it, see {@link BetterAuthSource}) and call the returned
 * function with a logger and headers. Supports `include`/`exclude` route patterns,
 * credential header fast-path, `minimal` privacy mode, and lifecycle hooks
 * (`onIdentify`, `onAnonymous`). Session types are inferred from `auth`.
 *
 * @example Nuxt server middleware
 * ```ts
 * import { createAuthMiddleware } from 'evlog/better-auth'
 *
 * const identify = createAuthMiddleware(auth, {
 *   exclude: ['/api/auth/**', '/api/public/**'],
 * })
 *
 * export default defineEventHandler(async (event) => {
 *   if (!event.context.log) return
 *   await identify(event.context.log, event.headers, event.path)
 * })
 * ```
 *
 * @example Privacy-first with credential fast-path
 * ```ts
 * const identify = createAuthMiddleware(auth, {
 *   minimal: true,
 *   skipWithoutCredentials: true,
 *   exclude: ['/api/auth/**', '/mcp/**'],
 * })
 * ```
 */
export function createAuthMiddleware<TAuth extends BetterAuthInstance>(
  auth: BetterAuthSource<TAuth>,
  options?: AuthMiddlewareOptions<InferBetterAuthSession<TAuth>>,
): (log: RequestLogger, headers: HeadersInput, path?: string) => Promise<boolean> {
  let pending: Promise<TAuth> | undefined
  const resolveAuth = (): TAuth | Promise<TAuth> => {
    if (typeof auth !== 'function') return auth
    pending ??= Promise.resolve(auth()).catch((err: unknown) => {
      pending = undefined
      throw err
    })
    return pending
  }

  return async (log, headers, path?) => {
    if (path && !shouldResolve(path, options)) return false
    if (options?.skipIfIdentified !== false && isAlreadyIdentified(log)) return false

    if (!hasCredentialHeader(headers, options?.skipWithoutCredentials)) {
      log.set({ auth: { resolvedIn: 0, identified: false } } as Record<string, unknown>)
      if (options?.onAnonymous) await options.onAnonymous(log)
      return false
    }

    const start = Date.now()
    try {
      const session = await (await resolveAuth()).api.getSession({ headers: toHeaders(headers) }) as InferBetterAuthSession<TAuth> | null | undefined
      const resolvedIn = Date.now() - start

      if (session) {
        const identified = identifyUser(log, session, options)
        if (identified) {
          log.set({ auth: { resolvedIn, identified: true } } as Record<string, unknown>)
          if (options?.onIdentify) await options.onIdentify(log, session)
          return true
        }
        const isAnonymous = (session.user as Record<string, unknown>).isAnonymous === true
        log.set({
          auth: {
            resolvedIn,
            identified: false,
            ...(isAnonymous ? { anonymous: true } : {}),
          },
        } as Record<string, unknown>)
        if (options?.onAnonymous) await options.onAnonymous(log)
        return false
      }

      log.set({ auth: { resolvedIn, identified: false } } as Record<string, unknown>)
      if (options?.onAnonymous) await options.onAnonymous(log)
      return false
    } catch (err) {
      const resolvedIn = Date.now() - start
      log.set({ auth: { resolvedIn, identified: false, error: true } } as Record<string, unknown>)
      if (isDev) console.warn('[evlog/better-auth] Session resolution failed:', err)
      if (options?.onAnonymous) await options.onAnonymous(log)
      return false
    }
  }
}

/**
 * Create a Nitro `request` hook that auto-identifies users from Better Auth sessions.
 *
 * Works with both Nitro v2 (`event.context.log`, `event.headers`, `event.path`)
 * and Nitro v3 (`event.req.context.log`, `event.req.headers`, `event.req.url`).
 * Skips `/api/auth/**` by default to avoid resolving sessions during auth flows.
 *
 * @example Nitro v3
 * ```ts
 * // plugins/evlog-auth.ts
 * import { definePlugin } from 'nitro'
 * import { createAuthIdentifier } from 'evlog/better-auth'
 * import { auth } from '../lib/auth'
 *
 * export default definePlugin((nitroApp) => {
 *   nitroApp.hooks.hook('request', createAuthIdentifier(auth))
 * })
 * ```
 *
 * @example Nitro v2
 * ```ts
 * // server/plugins/evlog-auth.ts
 * import { createAuthIdentifier } from 'evlog/better-auth'
 * import { auth } from '~/lib/auth'
 *
 * export default defineNitroPlugin((nitroApp) => {
 *   nitroApp.hooks.hook('request', createAuthIdentifier(auth, {
 *     maskEmail: true,
 *     exclude: ['/api/auth/**', '/api/public/**'],
 *   }))
 * })
 * ```
 */
export function createAuthIdentifier<TAuth extends BetterAuthInstance>(
  auth: BetterAuthSource<TAuth>,
  options?: AuthIdentifierOptions<InferBetterAuthSession<TAuth>>,
): (event: AuthIdentifierEvent) => Promise<void> {
  const middleware = createAuthMiddleware(auth, options)

  return async (event) => {
    if ('context' in event) {
      const log = (event.context as { log?: RequestLogger } | undefined)?.log
      if (log) {
        await middleware(log, event.headers, event.path)
        return
      }
    }
    if ('req' in event && event.req) {
      const log = (event.req.context as { log?: RequestLogger } | undefined)?.log
      if (!log) return
      await middleware(log, event.req.headers, event.req.url)
    }
  }
}
