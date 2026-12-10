import { HANDLER_KINDS } from './types'
import type { MapRule } from './types'

/**
 * This project uses Better Auth — do its events know who the user is?
 *
 * Gated on `better-auth` being a dependency. `evlog/better-auth` attaches the
 * user and session to every event, which is what turns "a request failed" into
 * "this user's request failed" when someone reports a problem.
 */
export const authIdentityRule = {
  id: 'auth-identity',
  category: 'opportunity',
  /* One Nitro plugin, installed once — not a per-handler edit. */
  scope: 'project',
  title: 'identity',
  expects: 'evlog/better-auth',
  question: 'Do events carry the authenticated user?',
  docs: '/use-cases/better-auth/overview',
  appliesTo: {
    kinds: HANDLER_KINDS,
    when: ({ project, facts, target }) => {
      if (!project.pairable.has('better-auth')) return false
      if (project.features.has('better-auth')) return false
      /* Only where auth is actually in play: the auth routes themselves, or a
         handler that reads the session. */
      const touchesAuth = target.sensitivity.reasons.some(reason => reason.startsWith('auth:'))
      const readsSession = facts.callsTo('getSession').length > 0
        || facts.imports.has('auth')
        || facts.names.has('session')
      return touchesAuth || readsSession
    },
  },

  suggest({ framework, project }) {
    if (framework === 'nitro') {
      const isNitroV2 = project.dependencies?.has('nitropack') && !project.dependencies.has('nitro')
      if (isNitroV2) {
        return [
          'import { createAuthMiddleware } from \'evlog/better-auth\'',
          '',
          'const identify = createAuthMiddleware(auth)',
          '',
          'export default defineEventHandler(async (event) => {',
          '  if (event.context.log) await identify(event.context.log, event.headers, event.path)',
          '})',
        ]
      }
      return [
        'import { defineHandler } from \'nitro/h3\'',
        'import { createAuthMiddleware } from \'evlog/better-auth\'',
        '',
        'const identify = createAuthMiddleware(auth)',
        '',
        'export default defineHandler(async (event) => {',
        '  const log = event.req.context?.log',
        '  if (log) await identify(log, event.req.headers, event.req.url)',
        '})',
      ]
    }
    if (framework === 'nuxt') {
      return [
        'import { createAuthMiddleware } from \'evlog/better-auth\'',
        '',
        'const identify = createAuthMiddleware(auth)',
        '',
        'export default defineEventHandler(async (event) => {',
        '  if (event.context.log) await identify(event.context.log, event.headers, event.path)',
        '})',
      ]
    }
    if (framework === 'next') {
      return [
        'import { createAuthMiddleware } from \'evlog/better-auth\'',
        'import { withEvlog, useLogger } from \'@/lib/evlog\'',
        '',
        'const identify = createAuthMiddleware(auth)',
        '',
        'export const GET = withEvlog(async (request: Request) => {',
        '  await identify(useLogger(), request.headers, new URL(request.url).pathname)',
        '  return Response.json({ ok: true })',
        '})',
      ]
    }
    if (framework === 'hono') {
      return [
        'import { createAuthMiddleware } from \'evlog/better-auth\'',
        '',
        'const identify = createAuthMiddleware(auth)',
        'app.use(async (c, next) => {',
        '  await identify(c.get(\'log\'), c.req.raw.headers, c.req.path)',
        '  await next()',
        '})',
      ]
    }
    if (framework === 'express') {
      return [
        'import { createAuthMiddleware } from \'evlog/better-auth\'',
        '',
        'const identify = createAuthMiddleware(auth)',
        'app.use(async (req, res, next) => {',
        '  await identify(req.log, req.headers, req.path)',
        '  next()',
        '})',
      ]
    }
    if (framework === 'fastify') {
      return [
        'import { createAuthMiddleware } from \'evlog/better-auth\'',
        '',
        'const identify = createAuthMiddleware(auth)',
        'app.addHook(\'onRequest\', async (request) => {',
        '  await identify(request.evlog, request.headers, request.url)',
        '})',
      ]
    }
    return [
      'import type { RequestLogger } from \'evlog\'',
      'import { createAuthMiddleware } from \'evlog/better-auth\'',
      '',
      'const identify = createAuthMiddleware(auth)',
      '',
      'async function handleRequest(request: Request, log: RequestLogger) {',
      '  await identify(log, request.headers, new URL(request.url).pathname)',
      '}',
    ]
  },

  create(context) {
    return {
      onEnd() {
        context.report({
          message: 'Better Auth is installed but evlog/better-auth is not — events carry no user identity',
        })
      },
    }
  },
} satisfies MapRule
