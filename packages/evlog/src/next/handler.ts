import type { AuditInput, AuditMethod } from '../audit'
import { createLogger, getGlobalDrain, initLogger, isEnabled, isLoggerLocked, noopLogger, outputWideEvent, shouldKeep } from '../logger'
import type { DrainWindow } from '../logger'
import { extractErrorStatus } from '../shared/errors'
import { defineFrameworkIntegration } from '../shared/integration'
import { pickBaseEvlogOptions, resolveMiddlewarePluginRunner, runEnrichAndDrain } from '../shared/middleware'
import type { MiddlewareLoggerOptions } from '../shared/middleware'
import { finishWithResponse } from '../shared/finishResponse'
import { attachForkToLogger } from '../shared/fork'
import { getServiceForPath, shouldLog } from '../shared/routes'
import { getVercelWaitUntil } from '../shared/shutdown'
import { hasWideEventPublisher } from '../shared/wideEventChannel'
import { elapsedMs } from '../utils'
import { EvlogError } from '../error'
import { enrichNextErrorStackForDev } from './enrich-error-stack'
import type { NextEvlogOptions, WithEvlogHandlerOptions } from './types'
import { evlogStorage } from './storage'

interface WithEvlogState {
  options: NextEvlogOptions
}

const state: WithEvlogState = {
  options: {},
}

export function configureHandler(options: NextEvlogOptions): void {
  state.options = options

  // Skip if instrumentation register() already configured the logger.
  // Re-initializing would wipe the global drain.
  if (isLoggerLocked()) return

  // Don't pass drain to initLogger — the global drain fires inside emitWideEvent
  // which doesn't have request/header context. The shared middleware pipeline
  // calls the drain itself, after enrich, with full request context.
  initLogger({
    enabled: options.enabled,
    env: {
      service: options.service,
      ...options.env,
    },
    pretty: options.pretty,
    silent: options.silent,
    sampling: options.sampling,
    minLevel: options.minLevel,
    stringify: options.stringify,
    redact: options.redact,
    _suppressDrainWarning: true,
  })
}

type AfterFn = (task: () => unknown) => void

let cachedAfter: AfterFn | null | undefined

/**
 * Resolve Next's `after()` once. It is the Next equivalent of a serverless
 * `waitUntil`: work registered with it runs once the response has been sent.
 * Returns `null` on older Next versions or outside a Next runtime.
 */
async function resolveAfter(): Promise<AfterFn | null> {
  if (cachedAfter !== undefined) return cachedAfter
  try {
    const { after } = await import('next/server')
    cachedAfter = typeof after === 'function' ? (after as AfterFn) : null
  } catch {
    cachedAfter = null
  }
  return cachedAfter
}

/**
 * Rethrow `error` if Next.js recognizes it as an internal control-flow signal
 * (`redirect()`, `notFound()`, `forbidden()`, `unauthorized()`, ...) rather than a real
 * application error. No-ops otherwise, letting the caller continue with normal error
 * logging.
 *
 * Delegates to Next's own `unstable_rethrow`, which covers current and future signal
 * types without hardcoding digest strings — including signals wrapped in `error.cause`,
 * which it rethrows unwrapped. `next/navigation` import failures (older Next.js versions,
 * non-Next runtimes) are swallowed so the caller falls through to normal logging.
 */
async function rethrowIfNextNavigationSignal(error: unknown): Promise<void> {
  let unstableRethrow: ((error: unknown) => void) | undefined
  try {
    const nextNavigation = await import('next/navigation') as {
      unstable_rethrow?: (error: unknown) => void
    }
    unstableRethrow = nextNavigation.unstable_rethrow
  } catch {
    return
  }

  if (typeof unstableRethrow !== 'function') return

  // Throws (possibly the unwrapped `error.cause`) iff this is a recognized signal.
  unstableRethrow(error)
}

/**
 * Request shape handed to the shared integration for HTTP route handlers.
 */
interface NextRequestContext {
  request: Request
}

const integration = defineFrameworkIntegration<NextRequestContext>({
  name: 'next',
  extractRequest: ({ request }) => ({
    method: request.method,
    path: new URL(request.url, 'http://localhost').pathname,
    headers: request.headers,
    requestId: request.headers.get('x-request-id') ?? undefined,
  }),
  attachLogger: () => {
    /* Next exposes the logger through AsyncLocalStorage only (`useLogger()`). */
  },
  storage: evlogStorage,
})

async function runNonHttpHandler<TArgs extends unknown[], TReturn>(
  handler: (...args: TArgs) => TReturn,
  args: TArgs,
  handlerOptions: WithEvlogHandlerOptions | undefined,
  after: AfterFn | null,
): Promise<Awaited<TReturn>> {
  const baseOptions = pickBaseEvlogOptions(state.options)
  const waitUntil = baseOptions.waitUntil
    ?? (after ? (promise: Promise<unknown>) => after(() => promise) : undefined)
    ?? getVercelWaitUntil()
  const requestId = crypto.randomUUID()
  const operation = handlerOptions?.operation || handler.name || undefined
  const explicitAction = handlerOptions?.operation !== undefined || handlerOptions?.source !== undefined
  const source = handlerOptions?.source ?? 'server-action'
  const path = operation ? `action:${operation}` : '/'
  const middlewareOptions: MiddlewareLoggerOptions = {
    ...baseOptions,
    method: 'ACTION',
    path,
    requestId,
    waitUntil,
  }
  const routeService = getServiceForPath(path, baseOptions.routes)

  if (!shouldLog(path, baseOptions.include, baseOptions.exclude)) {
    const pendingAudits: Array<Promise<void>> = []
    const audit = ((input: AuditInput) => {
      const auditLogger = createLogger({
        requestId,
        ...(operation ? { operation } : {}),
        ...(explicitAction ? { source } : {}),
      }, { _deferDrain: true })
      if (routeService) auditLogger.set({ service: routeService })
      auditLogger.audit(input)
      const event = auditLogger.emit()
      if (event) {
        const delivery = runEnrichAndDrain(event, middlewareOptions, undefined).catch((err) => {
          console.error('[evlog] audit drain failed:', err)
        })
        if (waitUntil) {
          waitUntil(delivery)
        } else {
          pendingAudits.push(delivery)
        }
      }
    }) as AuditMethod
    audit.deny = (reason, input) => audit({ ...input, outcome: 'denied', reason })
    const filteredLogger = waitUntil
      ? {
        ...noopLogger,
        audit,
        fork: ((label, fn) => {
          const lifetime = noopLogger.fork(label, fn)
          waitUntil(lifetime)
          return lifetime
        }) as typeof noopLogger.fork,
      }
      : { ...noopLogger, audit }
    try {
      return await evlogStorage.run(filteredLogger, () => handler(...args)) as Awaited<TReturn>
    } finally {
      if (pendingAudits.length > 0) {
        await Promise.all(pendingAudits)
      }
    }
  }

  const drainWindow: DrainWindow = { started: false }

  const initialContext: Record<string, unknown> = {
    requestId,
    ...(operation ? { operation } : {}),
  }

  const logger = createLogger(initialContext, { _deferDrain: true, _drainWindow: drainWindow })
  if (routeService) {
    logger.set({ service: routeService })
  }
  const pluginRunner = resolveMiddlewarePluginRunner(baseOptions)
  if (pluginRunner.hasExtendLogger) {
    pluginRunner.applyExtendLogger(logger)
  }

  const requestInfo = { method: middlewareOptions.method, path, requestId }
  if (pluginRunner.hasRequestLifecycle) {
    pluginRunner.runOnRequestStart({
      logger,
      request: requestInfo,
    })
  }

  const forkable = attachForkToLogger(evlogStorage, logger, middlewareOptions)
  const startTime = Date.now()

  async function finalizeAction(
    opts?: { status?: number, error?: Error },
    drainWaitUntil?: (promise: Promise<unknown>) => void,
  ): Promise<void> {
    const { status, error } = opts ?? {}
    if (error) {
      forkable.error(error)
    } else if (status !== undefined) {
      forkable.set({ status })
    }

    const retentionStatus = error ? extractErrorStatus(error) : status
    const durationMs = elapsedMs(startTime)
    let forceKeep: boolean
    if (baseOptions.keep || pluginRunner.hasKeep) {
      const tailCtx = {
        status: retentionStatus,
        duration: durationMs,
        path: middlewareOptions.path,
        method: middlewareOptions.method,
        context: forkable.getContext(),
        shouldKeep: false,
      }
      if (baseOptions.keep) await baseOptions.keep(tailCtx)
      if (pluginRunner.hasKeep) await pluginRunner.runKeep(tailCtx)
      forceKeep = tailCtx.shouldKeep || shouldKeep(tailCtx)
    } else {
      forceKeep = shouldKeep({ status: retentionStatus, duration: durationMs, path: middlewareOptions.path })
    }

    const defaultLevel = retentionStatus !== undefined && retentionStatus >= 500 ? 'error' as const : undefined
    const emittedEvent = forkable.emit({
      _forceKeep: forceKeep,
      _durationMs: durationMs,
      ...(defaultLevel ? { _defaultLevel: defaultLevel } : {}),
    })
    if (emittedEvent) {
      if (baseOptions.enrich || baseOptions.drain || pluginRunner.hasEnrich || pluginRunner.hasDrain || getGlobalDrain() || hasWideEventPublisher()) {
        const drainOptions = drainWaitUntil ? { ...middlewareOptions, waitUntil: drainWaitUntil } : middlewareOptions
        await runEnrichAndDrain(emittedEvent, drainOptions, undefined, status, pluginRunner, drainWindow)
      } else {
        outputWideEvent(emittedEvent)
      }
    }

    if (pluginRunner.hasRequestLifecycle) {
      pluginRunner.runOnRequestFinish({
        logger,
        request: requestInfo,
        event: emittedEvent,
        status: retentionStatus,
        durationMs,
        error,
      })
    }
  }

  try {
    const result = await evlogStorage.run(forkable, () => handler(...args))
    if (!explicitAction && result instanceof Response) {
      return await finishWithResponse(result, result.status, waitUntil, finalizeAction) as Awaited<TReturn>
    }
    forkable.set({ source })
    await finalizeAction()
    return result as Awaited<TReturn>
  } catch (error) {
    await rethrowIfNextNavigationSignal(error)
    forkable.set({ source })
    const err = error instanceof Error ? error : new Error(String(error))
    await enrichNextErrorStackForDev(err, { pretty: state.options.pretty })
    await finalizeAction({ error: err })
    throw error
  }
}

/**
 * Wrap a Next.js route handler or server action with evlog request-scoped logging.
 *
 * Pass `{ operation }` as a second argument for Server Actions to name the
 * operation explicitly and skip HTTP `Request` auto-detection. Server actions
 * emit `source: 'server-action'` (and `operation` when named) without phantom
 * HTTP `method`, `path`, or `status` fields.
 *
 * @example
 * ```ts
 * // Route handler
 * export const POST = withEvlog(async (request: NextRequest) => {
 *   const log = useLogger()
 *   log.set({ user: { id: '123' } })
 *   return Response.json({ success: true })
 * })
 *
 * // Server action
 * export const checkout = withEvlog(
 *   async (formData: FormData) => {
 *     const log = useLogger()
 *     log.set({ cart: { items: 3 } })
 *     return { success: true }
 *   },
 *   { operation: 'checkout.submit' },
 * )
 * ```
 */
export function createWithEvlog(options: NextEvlogOptions) {
  configureHandler(options)

  return function withEvlog<TArgs extends unknown[], TReturn>(
    handler: (...args: TArgs) => TReturn,
    handlerOptions?: WithEvlogHandlerOptions,
  ): (...args: TArgs) => Promise<Awaited<TReturn>> {
    return async (...args: TArgs): Promise<Awaited<TReturn>> => {
      const [firstArg] = args
      const forcedAction = handlerOptions?.operation !== undefined || handlerOptions?.source !== undefined
      const isRequest = !forcedAction && firstArg instanceof Request

      if (!isEnabled()) {
        try {
          return await evlogStorage.run(noopLogger, () => handler(...args)) as Awaited<TReturn>
        } catch (error) {
          await rethrowIfNextNavigationSignal(error)
          if (isRequest && EvlogError.isEvlogError(error)) {
            return Response.json(error.toJSON(), { status: error.status }) as Awaited<TReturn>
          }
          throw error
        }
      }

      // Next's `after()` is its `waitUntil`: drain work runs once the response
      // has been sent. Resolved before `start()` so it reaches the pipeline.
      const after = await resolveAfter()

      if (!isRequest) {
        return await runNonHttpHandler(handler, args, handlerOptions, after)
      }

      const request = firstArg
      const { logger, finish, finishResponse, skipped, runWith } = integration.start(
        { request },
        {
          ...pickBaseEvlogOptions(state.options),
          ...(after ? { waitUntil: (promise: Promise<unknown>) => after(() => promise) } : {}),
        },
      )

      if (skipped) {
        return await runWith(() => handler(...args)) as Awaited<TReturn>
      }

      const startHeader = request.headers.get('x-evlog-start')
      if (startHeader) {
        logger.set({ middlewareStart: Number(startHeader) })
      }

      try {
        const result = await runWith(() => handler(...args))

        if (result instanceof Response) {
          return await finishResponse(result, { status: result.status }) as Awaited<TReturn>
        }

        await finish({ status: 200 })
        return result as Awaited<TReturn>
      } catch (error) {
        // redirect()/notFound()/forbidden()/unauthorized() throw a control-flow signal
        // that Next.js turns into a real response — not an application error. Rethrow it
        // untouched instead of logging a phantom ERROR@500 (see #436).
        await rethrowIfNextNavigationSignal(error)

        const err = error instanceof Error ? error : new Error(String(error))
        await enrichNextErrorStackForDev(err, { pretty: state.options.pretty })

        // `finish({ error })` records the error and derives the status via the
        // shared `extractErrorStatus`, matching every other integration.
        await finish({ error: err })

        // Return structured JSON response for EvlogErrors (like H3 does for Nuxt)
        if (EvlogError.isEvlogError(error)) {
          return Response.json(error.toJSON(), { status: extractErrorStatus(error) }) as Awaited<TReturn>
        }

        throw error
      }
    }
  }
}
