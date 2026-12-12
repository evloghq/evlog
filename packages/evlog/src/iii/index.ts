import { currentSpanId, currentTraceId } from '@iii-dev/helpers/observability'
import type { CallerInfo, IIIClient, InvocationContext } from 'iii-sdk'
import { defineFrameworkIntegration } from '../shared/integration'
import type { BaseEvlogOptions } from '../shared/middleware'
import { flushPendingDrains } from '../shared/shutdown'
import { createLoggerStorage } from '../shared/storage'

export { createIIIDrain, type EvlogIIIDrainOptions } from './drain'

const { storage, useLogger } = createLoggerStorage(
  'iii function handler. Register the function through the client returned by `withEvlog()` from evlog/iii.',
  'evlog:iii',
)

/**
 * Access the logger of the current invocation from anywhere in the handler's
 * async call stack. Requires the function to be registered through
 * {@link withEvlog}.
 */
export { useLogger }

/** Options accepted by {@link withEvlog}. `include`, `exclude` and `routes` match function ids. */
export interface EvlogIIIOptions extends BaseEvlogOptions {
  /**
   * The worker's name, as passed to `registerWorker(url, { workerName })`.
   * The iii client does not expose it, so pass it here to record it on every event
   * as `iii.worker`. When `III_WORKER_NAME` is set, the SDK registers under
   * that name instead, so pass the same value.
   */
  workerName?: string
}

/** The methods {@link withEvlog} calls. The client `registerWorker()` returns has them. */
export type IIIClientLike = Pick<IIIClient, 'registerFunction' | 'currentInvocation'>

interface InvocationScope {
  functionId: string
  invocation: InvocationContext | undefined
  workerName: string | undefined
}

type Method = (...args: unknown[]) => unknown

function isMethod(value: unknown): value is Method {
  return typeof value === 'function'
}

function definedOnly(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
}

function callerFields(caller: Omit<CallerInfo, 'parent'>) {
  return definedOnly({
    workerId: caller.worker_id,
    workerName: caller.worker_name,
    functionId: caller.function_id,
    invocationId: caller.invocation_id,
  })
}

/**
 * What a handler threw, for the event. An object is recorded as it is, with its own fields, and so is
 * a function, which is never turned into a string.
 * A primitive is wrapped, since a falsy one (`0`, `''`, `null`) would otherwise read as no error.
 */
function toError(thrown: unknown): Error {
  if (typeof thrown === 'function' || (typeof thrown === 'object' && thrown !== null)) return thrown as Error
  return new Error(String(thrown))
}

/** The trace and span ids of the active span: the SDK's `execute` span inside a handler. */
function traceFields(): Record<string, string> {
  const traceId = currentTraceId()
  const spanId = currentSpanId()
  return traceId && spanId ? { traceId, spanId } : {}
}

function invocationFields({ invocation, workerName }: InvocationScope): Record<string, unknown> {
  const caller = invocation?.caller
  const iii = definedOnly({
    worker: workerName,
    caller: caller && definedOnly({
      ...callerFields(caller),
      parent: caller.parent && callerFields(caller.parent),
    }),
    activation: invocation?.activation && definedOnly({
      observerId: invocation.activation.observer_id,
      activationId: invocation.activation.activation_id,
    }),
  })
  return {
    ...(Object.keys(iii).length > 0 ? { iii } : {}),
    ...traceFields(),
  }
}

function iiiIntegration(workerName: string | undefined) {
  // A fresh object per fork, so a drain or enrich that writes into one event's `iii` leaves the others alone.
  const workerFields = () => (workerName === undefined ? {} : { iii: { worker: workerName } })
  return defineFrameworkIntegration<InvocationScope>({
    name: 'iii',
    extractRequest: ({ functionId, invocation }) => ({
      method: 'III',
      path: functionId,
      requestId: invocation?.invocation_id,
    }),
    attachLogger: (ctx, logger) => {
      logger.set(invocationFields(ctx))
    },
    storage,
    // A forked event names the worker and belongs to the invocation's trace, even when its drain runs inside another invocation.
    forkLifecycle: {
      onChildEnter: child => child.set({ ...workerFields(), ...traceFields() }),
    },
  })
}

/**
 * Wrap an iii client so every function registered through it emits one wide
 * event per invocation. Its `path` is the function id and its `requestId` the
 * invocation id. It carries the caller from `iii.currentInvocation()` and, when
 * the SDK's OpenTelemetry is on, the trace and span ids of its `execute` span.
 * It is emitted when the handler returns, or with the error when it throws. The
 * error is re-thrown so the caller still receives it.
 *
 * The returned client wraps the given one, with `registerFunction` replaced and
 * `shutdown()` flushing evlog's drain pipelines before the SDK shuts down.
 * Everything else passes through, and a method that returns the client returns
 * the wrapped one. Functions filtered out by `include` / `exclude` run with no
 * wide event. Inside a handler, `useLogger()` returns the invocation's logger.
 *
 * @example
 * ```ts
 * import { registerWorker } from 'iii-sdk'
 * import { initLogger } from 'evlog'
 * import { createIIIDrain, useLogger, withEvlog } from 'evlog/iii'
 *
 * initLogger({ env: { service: 'orders' } })
 *
 * const worker = registerWorker(process.env.III_URL, { workerName: 'orders' })
 * const iii = withEvlog(worker, {
 *   workerName: 'orders',
 *   drain: createIIIDrain(worker),
 * })
 *
 * iii.registerFunction('orders::create', async (input: { sku: string }) => {
 *   const log = useLogger()
 *   log.set({ order: { sku: input.sku } })
 *   return { ok: true }
 * })
 * ```
 */
export function withEvlog<TClient extends IIIClientLike>(iii: TClient, options: EvlogIIIOptions = {}): TClient {
  const { workerName, ...middlewareOptions } = options
  const integration = iiiIntegration(workerName)

  const registerFunction: IIIClient['registerFunction'] = (functionId, handler, registerOptions) => {
    if (typeof handler !== 'function') return iii.registerFunction(functionId, handler, registerOptions)

    return iii.registerFunction(functionId, async (data, metadata) => {
      const ctx: InvocationScope = { functionId, invocation: iii.currentInvocation(), workerName }
      const { skipped, finish, runWith } = integration.start(ctx, middlewareOptions)
      if (skipped) return runWith(() => handler(data, metadata))

      try {
        const result = await runWith(() => handler(data, metadata))
        await finish()
        return result
      } catch (error) {
        await finish({ error: toError(error) })
        throw error
      }
    }, registerOptions)
  }

  // One wrapper per method, so `iii.call === iii.call` holds on the wrapped client too.
  const wrappers = new WeakMap<Method, Method>()
  const wrap = (prop: PropertyKey, method: Method): Method => {
    if (prop === 'shutdown') {
      return async (...args: unknown[]) => {
        await flushPendingDrains()
        return method.apply(iii, args)
      }
    }
    return (...args: unknown[]) => {
      const result = method.apply(iii, args)
      return result === iii ? wrapped : result
    }
  }
  const wrapped: TClient = new Proxy(iii, {
    get(target, prop) {
      if (prop === 'registerFunction') return registerFunction
      const value: unknown = Reflect.get(target, prop)
      if (!isMethod(value)) return value
      let wrapper = wrappers.get(value)
      if (!wrapper) {
        wrapper = wrap(prop, value)
        wrappers.set(value, wrapper)
      }
      return wrapper
    },
  })
  return wrapped
}
