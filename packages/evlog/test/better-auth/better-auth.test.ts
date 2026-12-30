import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { fileURLToPath } from 'node:url'
import { createEvent as createH3V1Event } from 'h3'
import { H3Event as H3V2Event } from 'nitro/h3'
import ts from 'typescript'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { createRequestLogger } from '../../src/logger'
import type { RequestLogger } from '../../src/types'
import {
  createAuthIdentifier,
  createAuthMiddleware,
  identifyUser,
  maskEmail,
} from '../../src/better-auth'

function createMockLogger(initialContext: Record<string, unknown> = {}): RequestLogger & { setCalls: Array<Record<string, unknown>> } {
  const setCalls: Array<Record<string, unknown>> = []
  const context: Record<string, unknown> = { ...initialContext }
  return {
    setCalls,
    set: vi.fn((data: Record<string, unknown>) => {
      setCalls.push(structuredClone(data))
      Object.assign(context, data)
    }),
    error: vi.fn(),
    fatal: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
    discard: vi.fn(),
    setLevel: vi.fn(),
    emit: vi.fn(() => null),
    getContext: vi.fn(() => ({ ...context })),
  }
}

function createMockSession(overrides?: {
  user?: Partial<Record<string, unknown>>
  session?: Partial<Record<string, unknown>>
}) {
  return {
    user: {
      id: 'usr_123',
      name: 'Hugo Richard',
      email: 'hugo@example.com',
      image: 'https://example.com/avatar.png',
      emailVerified: true,
      createdAt: new Date('2024-01-15T10:00:00Z'),
      ...overrides?.user,
    },
    session: {
      id: 'sess_abc',
      expiresAt: new Date('2024-01-22T10:00:00Z'),
      ipAddress: '192.168.1.1',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      createdAt: new Date('2024-01-15T10:00:00Z'),
      token: 'secret_token_value',
      userId: 'usr_123',
      ...overrides?.session,
    },
  }
}

function createMockAuth(session: ReturnType<typeof createMockSession> | null = createMockSession()) {
  return {
    api: {
      getSession: vi.fn(() => Promise.resolve(session)),
    },
  }
}

describe('maskEmail', () => {
  it('masks a standard email', () => {
    expect(maskEmail('hugo@example.com')).toBe('h***@example.com')
  })

  it('handles single-char local part', () => {
    expect(maskEmail('a@b.com')).toBe('a***@b.com')
  })

  it('handles missing @ symbol', () => {
    expect(maskEmail('noemail')).toBe('***')
  })
})

describe('identifyUser', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('emits only userId by default (minimal: true)', () => {
    const log = createMockLogger()
    const identified = identifyUser(log, createMockSession())

    expect(identified).toBe(true)
    expect(log.set).toHaveBeenCalledOnce()
    expect(log.setCalls[0]).toEqual({ userId: 'usr_123' })
  })

  it('sets userId, user, and session on the logger when minimal is false', () => {
    const log = createMockLogger()
    const session = createMockSession()

    identifyUser(log, session, { minimal: false })

    expect(log.set).toHaveBeenCalledOnce()
    const [call] = log.setCalls

    expect(call.userId).toBe('usr_123')

    const user = call.user as Record<string, unknown>
    expect(user.id).toBe('usr_123')
    expect(user.name).toBe('Hugo Richard')
    expect(user.email).toBe('hugo@example.com')
    expect(user.image).toBe('https://example.com/avatar.png')
    expect(user.emailVerified).toBe(true)
    expect(user.createdAt).toBe('2024-01-15T10:00:00.000Z')

    const sess = call.session as Record<string, unknown>
    expect(sess.id).toBe('sess_abc')
    expect(sess.expiresAt).toBe('2024-01-22T10:00:00.000Z')
    expect(sess.ipAddress).toBe('192.168.1.1')
  })

  it('returns true when user is identified', () => {
    const log = createMockLogger()
    expect(identifyUser(log, createMockSession())).toBe(true)
  })

  it('returns false when user id is missing', () => {
    const log = createMockLogger()
    const session = createMockSession({ user: { id: '' } })
    expect(identifyUser(log, session)).toBe(false)
    expect(log.set).not.toHaveBeenCalled()
  })

  it('does not include session token or userId in session data', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { session: true })

    const sess = log.setCalls[0].session as Record<string, unknown>
    expect(sess.token).toBeUndefined()
    expect(sess.userId).toBeUndefined()
  })

  it('includes userAgent in session data when session is enabled', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { session: true })

    const sess = log.setCalls[0].session as Record<string, unknown>
    expect(sess.userAgent).toBe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')
  })

  it('masks email when maskEmail option is true', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { minimal: false, maskEmail: true })

    const user = log.setCalls[0].user as Record<string, unknown>
    expect(user.email).toBe('h***@example.com')
  })

  it('excludes session when session option is false with minimal: false', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { minimal: false, session: false })

    expect(log.setCalls[0].session).toBeUndefined()
    expect(log.setCalls[0].userId).toBe('usr_123')
    expect(log.setCalls[0].user).toBeDefined()
  })

  it('respects custom fields whitelist', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { fields: ['id', 'name'] })

    const user = log.setCalls[0].user as Record<string, unknown>
    expect(user.id).toBe('usr_123')
    expect(user.name).toBe('Hugo Richard')
    expect(user.email).toBeUndefined()
    expect(user.image).toBeUndefined()
    expect(user.emailVerified).toBeUndefined()
  })

  it('always includes id even when fields omits it', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { fields: ['name', 'email'] })

    const user = log.setCalls[0].user as Record<string, unknown>
    expect(user.id).toBe('usr_123')
    expect(user.name).toBe('Hugo Richard')
    expect(user.email).toBe('hugo@example.com')
  })

  it('handles string dates in session', () => {
    const log = createMockLogger()
    const session = createMockSession({
      session: {
        expiresAt: '2024-01-22T10:00:00Z',
        createdAt: '2024-01-15T10:00:00Z',
      },
    })

    identifyUser(log, session, { session: true })

    const sess = log.setCalls[0].session as Record<string, unknown>
    expect(sess.expiresAt).toBe('2024-01-22T10:00:00Z')
  })

  it('handles missing optional user fields', () => {
    const log = createMockLogger()
    const session = createMockSession({
      user: { id: 'usr_456', name: undefined, email: undefined, image: undefined },
    })

    identifyUser(log, session, { minimal: false })

    const user = log.setCalls[0].user as Record<string, unknown>
    expect(user.id).toBe('usr_456')
    expect(user.name).toBeUndefined()
    expect(user.email).toBeUndefined()
  })

  it('applies extend callback to add custom fields', () => {
    const log = createMockLogger()
    const session = createMockSession({
      user: { id: 'usr_123', name: 'Hugo', role: 'admin', activeOrganization: 'org_42' },
    })

    identifyUser(log, session, {
      extend: (s) => ({
        organization: (s.user as Record<string, unknown>).activeOrganization,
        role: (s.user as Record<string, unknown>).role,
      }),
    })

    const [call] = log.setCalls
    expect(call.organization).toBe('org_42')
    expect(call.role).toBe('admin')
    expect(call.userId).toBe('usr_123')
  })

  it('handles extend returning undefined', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), {
      extend: () => undefined,
    })

    expect(log.set).toHaveBeenCalledOnce()
    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('emits only userId in minimal mode without user or session objects', () => {
    const log = createMockLogger()
    const identified = identifyUser(log, createMockSession(), { minimal: true })

    expect(identified).toBe(true)
    expect(log.setCalls[0]).toEqual({ userId: 'usr_123' })
  })

  it('allows opting back into fields or session when minimal is true', () => {
    const log = createMockLogger()
    identifyUser(log, createMockSession(), { minimal: true, fields: ['id', 'name'], session: true })

    expect(log.setCalls[0].userId).toBe('usr_123')
    expect(log.setCalls[0].user).toEqual({ id: 'usr_123', name: 'Hugo Richard' })
    expect((log.setCalls[0].session as Record<string, unknown>).id).toBe('sess_abc')
  })

  it('rejects email-shaped userId in minimal mode without regex backtracking', () => {
    const log = createMockLogger()
    const session = createMockSession({ user: { id: 'hugo@example.com' } })

    expect(identifyUser(log, session, { minimal: true })).toBe(false)
    expect(log.set).not.toHaveBeenCalled()

    const nonEmailLog = createMockLogger()
    const nonEmailSession = createMockSession({ user: { id: 'alice.smith@localhost' } })
    expect(identifyUser(nonEmailLog, nonEmailSession, { minimal: true })).toBe(true)
    expect(nonEmailLog.setCalls[0]).toEqual({ userId: 'alice.smith@localhost' })
  })

  it('skips Better Auth anonymous users by default and respects skipAnonymous / minimal overrides', () => {
    const anonSession = createMockSession({ user: { id: 'anon_1', isAnonymous: true } })

    const logDefault = createMockLogger()
    expect(identifyUser(logDefault, anonSession)).toBe(false)
    expect(logDefault.set).not.toHaveBeenCalled()

    const logFullDefault = createMockLogger()
    expect(identifyUser(logFullDefault, anonSession, { minimal: false })).toBe(true)
    expect(logFullDefault.setCalls[0].userId).toBe('anon_1')

    const logFullSkip = createMockLogger()
    expect(identifyUser(logFullSkip, anonSession, { minimal: false, skipAnonymous: true })).toBe(false)
    expect(logFullSkip.set).not.toHaveBeenCalled()

    const logMinimalOptIn = createMockLogger()
    expect(identifyUser(logMinimalOptIn, anonSession, { skipAnonymous: false })).toBe(true)
    expect(logMinimalOptIn.setCalls[0]).toEqual({ userId: 'anon_1' })
  })

  it('surfaces admin impersonatedBy and organization plugin session fields', () => {
    const session = createMockSession({
      session: {
        impersonatedBy: 'usr_admin',
        activeOrganizationId: 'org_42',
        activeTeamId: 'team_7',
      },
    })

    const logFull = createMockLogger()
    identifyUser(logFull, session, { minimal: false })
    expect(logFull.setCalls[0].auth).toEqual({ impersonatedBy: 'usr_admin' })
    expect(logFull.setCalls[0].session).toMatchObject({
      impersonatedBy: 'usr_admin',
      activeOrganizationId: 'org_42',
      activeTeamId: 'team_7',
    })

    const logMinimal = createMockLogger()
    identifyUser(logMinimal, session)
    expect(logMinimal.setCalls[0]).toEqual({
      userId: 'usr_123',
      auth: { impersonatedBy: 'usr_admin' },
    })

    const logMerged = createMockLogger()
    identifyUser(logMerged, session, {
      extend: () => ({ auth: { provider: 'github' } }),
    })
    expect(logMerged.setCalls[0]).toEqual({
      userId: 'usr_123',
      auth: { impersonatedBy: 'usr_admin', provider: 'github' },
    })
  })

  it('omits email-shaped impersonatedBy in minimal mode', () => {
    const log = createMockLogger()
    const session = createMockSession({
      session: { impersonatedBy: 'admin@example.com' },
    })

    identifyUser(log, session, { minimal: true })
    expect(log.setCalls[0]).toEqual({ userId: 'usr_123' })
  })
})

describe('createAuthMiddleware', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves session and identifies user', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth)

    const result = await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(result).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('normalizes record-style headers to a Headers instance', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth)

    const result = await identify(log, {
      cookie: 'session=abc',
      'x-forwarded-for': ['1.2.3.4', '5.6.7.8'],
      'x-empty': undefined,
    })

    expect(result).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
    const passed = ((auth.api.getSession.mock.calls[0]! as unknown as [{ headers: Headers }])[0]).headers
    expect(passed).toBeInstanceOf(Headers)
    expect(passed.get('cookie')).toBe('session=abc')
    expect(passed.get('x-forwarded-for')).toBe('1.2.3.4, 5.6.7.8')
    expect(passed.has('x-empty')).toBe(false)
  })

  it('passes through Headers instances unchanged', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth)

    const headers = new Headers({ cookie: 'session=abc' })
    await identify(log, headers)

    const passed = ((auth.api.getSession.mock.calls[0]! as unknown as [{ headers: Headers }])[0]).headers
    expect(passed).toBe(headers)
  })

  it('returns false when session is null', async () => {
    const log = createMockLogger()
    const auth = createMockAuth(null)
    const identify = createAuthMiddleware(auth)

    const result = await identify(log, new Headers())

    expect(result).toBe(false)
  })

  it('sets auth.resolvedIn timing on identified request', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth)

    await identify(log, new Headers({ cookie: 'session=abc' }))

    const authData = log.setCalls.find(c => c.auth)?.auth as Record<string, unknown>
    expect(authData).toBeDefined()
    expect(authData.identified).toBe(true)
    expect(typeof authData.resolvedIn).toBe('number')
  })

  it('sets auth.identified false on anonymous request', async () => {
    const log = createMockLogger()
    const auth = createMockAuth(null)
    const identify = createAuthMiddleware(auth)

    await identify(log, new Headers({ cookie: 'session=expired' }))

    expect(auth.api.getSession).toHaveBeenCalledOnce()
    const authData = log.setCalls.find(c => c.auth)?.auth as Record<string, unknown>
    expect(authData).toBeDefined()
    expect(authData.identified).toBe(false)
  })

  it('catches errors and sets auth metadata with error flag', async () => {
    const log = createMockLogger()
    const auth = {
      api: {
        getSession: vi.fn(() => Promise.reject(new Error('DB connection failed'))),
      },
    }
    const identify = createAuthMiddleware(auth)

    const result = await identify(log, new Headers({ cookie: 'session=abc' }))
    expect(result).toBe(false)
    const authData = log.setCalls.find(c => c.auth)?.auth as Record<string, unknown>
    expect(authData).toBeDefined()
    expect(authData.identified).toBe(false)
    expect(authData.error).toBe(true)
    expect(typeof authData.resolvedIn).toBe('number')
  })

  it('calls onAnonymous on error path', async () => {
    const log = createMockLogger()
    const auth = {
      api: {
        getSession: vi.fn(() => Promise.reject(new Error('DB down'))),
      },
    }
    const onAnonymous = vi.fn()
    const identify = createAuthMiddleware(auth, { onAnonymous })

    await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(onAnonymous).toHaveBeenCalledOnce()
    expect(onAnonymous).toHaveBeenCalledWith(log)
  })

  it('passes identify options through', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, { minimal: false, maskEmail: true, session: false })

    await identify(log, new Headers({ cookie: 'session=abc' }))

    const user = log.setCalls[0].user as Record<string, unknown>
    expect(user.email).toBe('h***@example.com')
    expect(log.setCalls[0].session).toBeUndefined()
  })

  it('skips excluded routes', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, {
      exclude: ['/api/auth/**', '/api/public/**'],
    })

    const result = await identify(log, new Headers({ cookie: 'session=abc' }), '/api/auth/sign-in')
    expect(result).toBe(false)
    expect(auth.api.getSession).not.toHaveBeenCalled()
  })

  it('only resolves included routes', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, {
      exclude: [],
      include: ['/api/protected/**'],
    })

    expect(await identify(log, new Headers({ cookie: 'session=abc' }), '/api/public/health')).toBe(false)
    expect(auth.api.getSession).not.toHaveBeenCalled()

    expect(await identify(log, new Headers({ cookie: 'session=abc' }), '/api/protected/dashboard')).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
  })

  it('skips excluded routes even with query strings or hashes', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, {
      exclude: ['/api/auth/**', '/api/health'],
    })

    expect(await identify(log, new Headers({ cookie: 'session=abc' }), '/api/health?verbose=1')).toBe(false)
    expect(await identify(log, new Headers({ cookie: 'session=abc' }), '/api/health#top')).toBe(false)
    expect(await identify(log, new Headers({ cookie: 'session=abc' }), 'https://example.com/api/health?verbose=1')).toBe(false)
    expect(auth.api.getSession).not.toHaveBeenCalled()
  })

  it('matches included routes even with query strings', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, {
      exclude: [],
      include: ['/api/checkout'],
    })

    expect(await identify(log, new Headers({ cookie: 'session=abc' }), '/api/checkout?coupon=SAVE10')).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
  })

  it('resolves when no path is provided (backwards compat)', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, { exclude: ['/api/auth/**'] })

    const result = await identify(log, new Headers({ cookie: 'session=abc' }))
    expect(result).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalled()
  })

  it('calls onIdentify hook when user is identified', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const onIdentify = vi.fn()
    const identify = createAuthMiddleware(auth, { onIdentify })

    await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(onIdentify).toHaveBeenCalledOnce()
    expect(onIdentify).toHaveBeenCalledWith(log, expect.objectContaining({
      user: expect.objectContaining({ id: 'usr_123' }),
    }))
  })

  it('calls onAnonymous hook when no session', async () => {
    const log = createMockLogger()
    const auth = createMockAuth(null)
    const onAnonymous = vi.fn()
    const identify = createAuthMiddleware(auth, { onAnonymous })

    await identify(log, new Headers({ cookie: 'session=expired' }))

    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(onAnonymous).toHaveBeenCalledOnce()
    expect(onAnonymous).toHaveBeenCalledWith(log)
  })

  it('does not call onAnonymous when user is identified', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const onAnonymous = vi.fn()
    const identify = createAuthMiddleware(auth, { onAnonymous })

    await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(onAnonymous).not.toHaveBeenCalled()
  })

  it('skips getSession by default when no credential header is present', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const onAnonymous = vi.fn()
    const identify = createAuthMiddleware(auth, { onAnonymous })

    expect(await identify(log, new Headers())).toBe(false)
    expect(await identify(log, { cookie: '   ' })).toBe(false)
    expect(auth.api.getSession).not.toHaveBeenCalled()
    expect(onAnonymous).toHaveBeenCalledTimes(2)
    expect(log.setCalls[0]).toEqual({ auth: { resolvedIn: 0, identified: false } })
  })

  it('resolves without credential headers when skipWithoutCredentials is false', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, { skipWithoutCredentials: false })

    expect(await identify(log, new Headers())).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
  })

  it('resolves by default when cookie or authorization header is present', async () => {
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth)

    expect(await identify(createMockLogger(), { Cookie: 'better-auth.session_token=abc' })).toBe(true)
    expect(await identify(createMockLogger(), new Headers({ authorization: 'Bearer tok_123' }))).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledTimes(2)
  })

  it('supports custom header names for skipWithoutCredentials', async () => {
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, { skipWithoutCredentials: ['x-api-key'] })

    expect(await identify(createMockLogger(), new Headers({ authorization: 'Bearer tok_123' }))).toBe(false)
    expect(auth.api.getSession).not.toHaveBeenCalled()

    expect(await identify(createMockLogger(), { 'X-Api-Key': 'key_123' })).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
  })

  it('skips getSession by default when userId is already set on the logger', async () => {
    const log = createMockLogger({ userId: 'usr_from_bearer' })
    const auth = createMockAuth()
    const onAnonymous = vi.fn()
    const identify = createAuthMiddleware(auth, { onAnonymous })

    const result = await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(result).toBe(false)
    expect(auth.api.getSession).not.toHaveBeenCalled()
    expect(log.set).not.toHaveBeenCalled()
    expect(onAnonymous).not.toHaveBeenCalled()
    expect(log.getContext().userId).toBe('usr_from_bearer')
  })

  it('resolves when skipIfIdentified is false even if userId is already set', async () => {
    const log = createMockLogger({ userId: 'usr_from_bearer' })
    const auth = createMockAuth()
    const identify = createAuthMiddleware(auth, { skipIfIdentified: false })

    const result = await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(result).toBe(true)
    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(log.getContext().userId).toBe('usr_123')
  })

  it('marks auth.anonymous when skipping a Better Auth anonymous session', async () => {
    const log = createMockLogger()
    const auth = createMockAuth(createMockSession({ user: { id: 'anon_1', isAnonymous: true } }))
    const onAnonymous = vi.fn()
    const identify = createAuthMiddleware(auth, { minimal: true, onAnonymous })

    const result = await identify(log, new Headers({ cookie: 'session=abc' }))

    expect(result).toBe(false)
    expect(onAnonymous).toHaveBeenCalledOnce()
    expect(log.getContext().userId).toBeUndefined()
    expect(log.setCalls[0].auth).toMatchObject({ identified: false, anonymous: true })
  })

  it('merges impersonatedBy with auth timing on a real RequestLogger', async () => {
    const log = createRequestLogger({ method: 'POST', path: '/api/admin/action' })
    const auth = createMockAuth(createMockSession({ session: { impersonatedBy: 'usr_admin' } }))
    const identify = createAuthMiddleware(auth, { minimal: true })

    await identify(log, new Headers({ cookie: 'session=abc' }), '/api/admin/action')

    const ctx = log.getContext()
    expect(ctx.userId).toBe('usr_123')
    expect(ctx.user).toBeUndefined()
    expect(ctx.session).toBeUndefined()
    expect(ctx.auth).toMatchObject({
      impersonatedBy: 'usr_admin',
      identified: true,
    })
    expect(typeof (ctx.auth as Record<string, unknown>).resolvedIn).toBe('number')
  })

  it('resolves a lazy async auth factory once, on the first request that needs a session', async () => {
    const auth = createMockAuth()
    const useAuth = vi.fn(() => Promise.resolve(auth))
    const identify = createAuthMiddleware(useAuth, { include: ['/api/**'] })

    await identify(createMockLogger(), { cookie: 'session=abc' }, '/api/auth/get-session')
    await identify(createMockLogger(), { cookie: 'session=abc' }, '/about')
    expect(useAuth).not.toHaveBeenCalled()

    const first = createMockLogger()
    const second = createMockLogger()
    await Promise.all([
      identify(first, { cookie: 'session=abc' }, '/api/users'),
      identify(second, { cookie: 'session=abc' }, '/api/orders'),
    ])
    await identify(createMockLogger(), { cookie: 'session=abc' }, '/api/teams')

    expect(useAuth).toHaveBeenCalledOnce()
    expect(auth.api.getSession).toHaveBeenCalledTimes(3)
    expect(first.setCalls[0].userId).toBe('usr_123')
    expect(second.setCalls[0].userId).toBe('usr_123')
  })

  it('accepts a sync auth factory', async () => {
    const auth = createMockAuth()
    const log = createMockLogger()

    await expect(createAuthMiddleware(() => auth)(log, { cookie: 'session=abc' })).resolves.toBe(true)
    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('retries a lazy auth factory after it rejects', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const auth = createMockAuth()
    const useAuth = vi.fn(() => Promise.resolve(auth))
      .mockImplementationOnce(() => Promise.reject(new Error('secret not ready')))
    const identify = createAuthMiddleware(useAuth)

    const failed = createMockLogger()
    await expect(identify(failed, { cookie: 'session=abc' })).resolves.toBe(false)
    expect(failed.setCalls.at(-1)).toMatchObject({ auth: { identified: false, error: true } })

    const ok = createMockLogger()
    await expect(identify(ok, { cookie: 'session=abc' })).resolves.toBe(true)
    expect(useAuth).toHaveBeenCalledTimes(2)
    expect(ok.setCalls[0].userId).toBe('usr_123')
  })

  it('infers exact session types from the Better Auth instance without casts', async () => {
    interface TypedUser {
      id: string
      role: 'admin' | 'member'
    }
    interface TypedSession {
      id: string
      activeOrganizationId?: string
    }
    const typedAuth = {
      api: {
        getSession: vi.fn((_opts: { headers: Headers }): Promise<{ user: TypedUser, session: TypedSession } | null> => Promise.resolve({
          user: { id: 'usr_typed', role: 'admin' },
          session: { id: 'sess_typed', activeOrganizationId: 'org_typed' },
        })),
      },
    }

    const log = createMockLogger()
    const identify = createAuthMiddleware(typedAuth, {
      minimal: true,
      extend: (s) => {
        expectTypeOf(s.user.role).toEqualTypeOf<'admin' | 'member'>()
        expectTypeOf(s.session.activeOrganizationId).toEqualTypeOf<string | undefined>()
        return { role: s.user.role, orgId: s.session.activeOrganizationId }
      },
      onIdentify: (_log, s) => {
        expectTypeOf(s.user.id).toEqualTypeOf<string>()
        expectTypeOf(s.user.role).toEqualTypeOf<'admin' | 'member'>()
      },
    })

    await identify(log, new Headers({ cookie: 'session=abc' }))
    expect(log.setCalls[0]).toEqual({
      userId: 'usr_typed',
      role: 'admin',
      orgId: 'org_typed',
    })
  })
})

describe('createAuthIdentifier', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function createMockEvent(path: string, log?: RequestLogger) {
    return {
      path,
      headers: new Headers({ cookie: 'session=abc' }),
      context: { log },
    }
  }

  it('identifies user on a regular API request', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    await hook(createMockEvent('/api/users', log))

    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('skips /api/auth/** by default', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    await hook(createMockEvent('/api/auth/sign-in/email', log))

    expect(auth.api.getSession).not.toHaveBeenCalled()
    expect(log.set).not.toHaveBeenCalled()
  })

  it('skips when no logger on context', async () => {
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    await hook(createMockEvent('/api/users'))

    expect(auth.api.getSession).not.toHaveBeenCalled()
  })

  it('respects custom exclude patterns', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth, { exclude: ['/api/public/**'] })

    await hook(createMockEvent('/api/public/health', log))
    expect(auth.api.getSession).not.toHaveBeenCalled()

    await hook(createMockEvent('/api/auth/sign-in/email', log))
    expect(auth.api.getSession).toHaveBeenCalled()
  })

  it('respects include patterns', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth, {
      exclude: [],
      include: ['/api/protected/**'],
    })

    await hook(createMockEvent('/api/public/health', log))
    expect(auth.api.getSession).not.toHaveBeenCalled()

    await hook(createMockEvent('/api/protected/dashboard', log))
    expect(auth.api.getSession).toHaveBeenCalled()
  })

  it('catches errors silently', async () => {
    const log = createMockLogger()
    const auth = {
      api: {
        getSession: vi.fn(() => Promise.reject(new Error('DB error'))),
      },
    }
    const hook = createAuthIdentifier(auth)

    await expect(hook(createMockEvent('/api/users', log))).resolves.toBeUndefined()
  })

  it('handles Nitro v2 H3Event objects that also expose a deprecated req getter', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    const h3v1Event = {
      path: '/api/orders',
      headers: new Headers({ cookie: 'session=abc' }),
      context: { log },
      get req() {
        return { url: '/api/orders', headers: { cookie: 'session=abc' } }
      },
    }

    await hook(h3v1Event)

    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('supports Nitro v3 HTTPEvent shape (req.url, req.headers, req.context.log)', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    await hook({
      req: {
        url: 'http://localhost:3000/api/users?page=2',
        headers: new Headers({ cookie: 'session=abc' }),
        context: { log },
      },
    })

    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('skips /api/auth/** on Nitro v3 HTTPEvent with full URL and query', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    await hook({
      req: {
        url: 'http://localhost:3000/api/auth/callback/github?code=abc',
        headers: new Headers({ cookie: 'session=abc' }),
        context: { log },
      },
    })

    expect(auth.api.getSession).not.toHaveBeenCalled()
    expect(log.set).not.toHaveBeenCalled()
  })

  it('reads headers and the normalized path from a real H3 v2 event', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth, { include: ['/api/**'] })

    const event = new H3V2Event(new Request('http://localhost:3000/%61pi/users?page=2', {
      headers: { cookie: 'session=abc' },
    }))
    event.context.log = log
    await hook(event)

    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(auth.api.getSession.mock.calls[0][0].headers.get('cookie')).toBe('session=abc')
    expect(log.setCalls[0].userId).toBe('usr_123')

    const authRoute = new H3V2Event(new Request('http://localhost:3000/api/auth/get-session', {
      headers: { cookie: 'session=abc' },
    }))
    authRoute.context.log = log
    await hook(authRoute)

    expect(auth.api.getSession).toHaveBeenCalledOnce()
  })

  it('reads headers and path from a real H3 v1 event', async () => {
    const log = createMockLogger()
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth, { include: ['/api/**'] })

    function h3v1Event(url: string) {
      const req = new IncomingMessage(new Socket())
      req.url = url
      req.headers = { cookie: 'session=abc' }
      const event = createH3V1Event(req, new ServerResponse(req))
      event.context.log = log
      return event
    }

    await hook(h3v1Event('/api/auth/get-session'))
    expect(auth.api.getSession).not.toHaveBeenCalled()

    await hook(h3v1Event('/api/users?page=2'))
    expect(auth.api.getSession).toHaveBeenCalledOnce()
    expect(auth.api.getSession.mock.calls[0][0].headers.get('cookie')).toBe('session=abc')
    expect(log.setCalls[0].userId).toBe('usr_123')
  })

  it('accepts H3 v1 and v2 events and lazy auth in Nitro request hooks without type errors', () => {
    const packageRoot = fileURLToPath(new URL('../..', import.meta.url))
    const fixture = fileURLToPath(new URL('../fixtures/better-auth-types.ts', import.meta.url))
    const config = ts.readConfigFile(`${packageRoot}/tsconfig.json`, ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, packageRoot)
    const program = ts.createProgram([fixture], { ...parsed.options, noEmit: true })

    expect(ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), {
      getCurrentDirectory: () => packageRoot,
      getCanonicalFileName: file => file,
      getNewLine: () => '\n',
    })).toBe('')
  }, 30_000)

  it('skips Nitro v3 HTTPEvent when req.context.log is missing', async () => {
    const auth = createMockAuth()
    const hook = createAuthIdentifier(auth)

    await hook({
      req: {
        url: 'http://localhost:3000/api/users',
        headers: new Headers({ cookie: 'session=abc' }),
        context: {},
      },
    })

    expect(auth.api.getSession).not.toHaveBeenCalled()
  })
})
