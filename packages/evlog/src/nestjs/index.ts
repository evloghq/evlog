import type { ServerResponse } from 'node:http'
import type { Request } from 'express'
import type { DynamicModule, MiddlewareConsumer, NestModule, OnApplicationShutdown, Provider } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'
import type { ForkableLogger } from '../audit'
import { noopLogger } from '../logger'
import { defineFrameworkIntegration } from '../shared/integration'
import type { BaseEvlogOptions } from '../shared/middleware'
import { bindNodeResponseLifecycle } from '../shared/nodeResponse'
import { flushPendingDrains } from '../shared/shutdown'
import { createLoggerStorage } from '../shared/storage'

const { storage, useLogger, getLogger } = createLoggerStorage(
  'middleware context. Make sure EvlogModule.forRoot() is imported in your AppModule.',
  'evlog:nestjs',
)

export type EvlogNestJSOptions = BaseEvlogOptions

export { getLogger, useLogger }

export interface EvlogModuleAsyncOptions {
  /** Modules to import (for dependency injection into the factory) */
  imports?: any[]
  /** Factory function that returns evlog options. Can be async. */
  useFactory: (...args: any[]) => EvlogNestJSOptions | Promise<EvlogNestJSOptions>
  /** Injection tokens to resolve and pass to the factory */
  inject?: any[]
}

declare module 'http' {
  interface IncomingMessage {
    log?: ForkableLogger
  }
}

declare module 'express-serve-static-core' {
  interface Request {
    log?: ForkableLogger
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    /**
     * The evlog request logger on `@nestjs/platform-fastify`, the same one
     * `useLogger()` returns. On a route the middleware skips, it accepts every
     * call and emits nothing.
     */
    evlog: ForkableLogger
  }
}

/**
 * The logger the middleware attached, by raw request. On a route it skips,
 * `@fastify/middie` leaves Fastify's own logger on the raw request's `log`.
 */
const attachedLoggers = new WeakMap<object, ForkableLogger>()

const integration = defineFrameworkIntegration<Request>({
  name: 'nestjs',
  extractRequest: (req) => ({
    method: req.method || 'GET',
    path: new URL(req.originalUrl || req.url || '/', 'http://localhost').pathname,
    headers: req.headers,
    requestId: typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined,
  }),
  attachLogger: (req, logger) => {
    req.log = logger
    attachedLoggers.set(req, logger)
  },
  storage,
})

function createEvlogMiddleware(getOptions: () => EvlogNestJSOptions) {
  return (req: Request, res: ServerResponse, next: () => void) => {
    const { logger, finish, skipped, runWith } = integration.start(req, getOptions())

    if (skipped) {
      req.log = logger as ForkableLogger
      void runWith(() => next())
      return
    }

    bindNodeResponseLifecycle(res, logger, finish)

    void runWith(() => next())
  }
}

/**
 * On `@nestjs/platform-fastify`, Nest middleware runs through `@fastify/middie`
 * on the raw `IncomingMessage`, while handlers receive a `FastifyRequest` whose
 * `log` is Fastify's own logger. A `preHandler` hook copies the evlog logger to
 * `request.evlog` and `request.log` before guards, interceptors, pipes, and
 * controllers run.
 */
const fastifyRequestLogProvider: Provider = {
  provide: 'EVLOG_FASTIFY_REQUEST_LOG',
  inject: [HttpAdapterHost],
  useFactory: (host: HttpAdapterHost) => ({
    onModuleInit: () => {
      // `httpAdapter` is unset in standalone application contexts.
      if (host.httpAdapter?.getType() !== 'fastify') return
      host.httpAdapter.getInstance<FastifyInstance>().addHook('preHandler', (request, _reply, done) => {
        const logger = attachedLoggers.get(request.raw)
        request.evlog = logger ?? noopLogger
        // The evlog logger is a superset of Fastify's logger at runtime; the types do not
        // overlap (no child/level/silent), so the handoff is an explicit cast.
        if (logger) request.log = logger as unknown as FastifyBaseLogger
        done()
      })
    },
  }),
}

/**
 * NestJS module for evlog wide event logging.
 *
 * Registers a global middleware that creates a request-scoped logger
 * for every incoming request. Use `useLogger()` to access it anywhere
 * in the call stack, or `req.log` directly in controllers, on both
 * `@nestjs/platform-express` and `@nestjs/platform-fastify`.
 *
 * @example
 * ```ts
 * import { Module } from '@nestjs/common'
 * import { EvlogModule } from 'evlog/nestjs'
 * import { createAxiomDrain } from 'evlog/axiom'
 *
 * @Module({
 *   imports: [
 *     EvlogModule.forRoot({
 *       drain: createAxiomDrain(),
 *       exclude: ['/health'],
 *     }),
 *   ],
 * })
 * export class AppModule {}
 * ```
 */
export class EvlogModule implements NestModule, OnApplicationShutdown {

  private static options: EvlogNestJSOptions = {}

  /**
   * Register evlog with static configuration.
   *
   * @example
   * ```ts
   * EvlogModule.forRoot({
   *   drain: createAxiomDrain(),
   *   enrich: (ctx) => { ctx.event.region = process.env.FLY_REGION },
   * })
   * ```
   */
  static forRoot(options: EvlogNestJSOptions = {}): DynamicModule {
    EvlogModule.options = options
    return {
      module: EvlogModule,
      providers: [fastifyRequestLogProvider],
      global: true,
    }
  }

  /**
   * Register evlog with async configuration (e.g. from `ConfigService`).
   *
   * @example
   * ```ts
   * EvlogModule.forRootAsync({
   *   imports: [ConfigModule],
   *   inject: [ConfigService],
   *   useFactory: (config: ConfigService) => ({
   *     drain: createAxiomDrain({ apiKey: config.get('AXIOM_API_KEY') }),
   *   }),
   * })
   * ```
   */
  static forRootAsync(asyncOptions: EvlogModuleAsyncOptions): DynamicModule {
    return {
      module: EvlogModule,
      imports: asyncOptions.imports || [],
      providers: [
        {
          provide: 'EVLOG_OPTIONS',
          useFactory: async (...args: any[]) => {
            EvlogModule.options = await asyncOptions.useFactory(...args)
            return EvlogModule.options
          },
          inject: asyncOptions.inject || [],
        },
        fastifyRequestLogProvider,
      ],
      global: true,
    }
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createEvlogMiddleware(() => EvlogModule.options))
      .forRoutes('*')
  }

  onApplicationShutdown(): Promise<void> {
    return flushPendingDrains()
  }

}
