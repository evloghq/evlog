import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createError as h3CreateError } from 'h3'
import { audit } from '../../src/audit'
import { createAuditLog, memoryAuditStore } from '../../src/audit-log'
import { EvlogError, createError } from '../../src/error'
import { child, createLogger, createRequestLogger, getEnvironment, initLogger, isEnabled, log } from '../../src/logger'
import { withFakeTimers } from '../helpers/timers'
import { defined } from '../helpers/defined'
import type { LogLevel, WideEvent } from '../../src/types'
import { createPipelineSpies, findEventViaDrain } from '../helpers/framework'

describe('initLogger', () => {
  beforeEach(() => {
    vi.unstubAllEnvs()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('initializes with default values', () => {
    initLogger()
    const env = getEnvironment()

    expect(env.service).toBe('app')
    expect(env.environment).toBeDefined()
  })

  it('uses custom config values', () => {
    initLogger({
      env: {
        service: 'my-api',
        environment: 'staging',
        version: '1.2.3',
      },
    })

    const env = getEnvironment()

    expect(env.service).toBe('my-api')
    expect(env.environment).toBe('staging')
    expect(env.version).toBe('1.2.3')
  })

  it('reads from environment variables', () => {
    vi.stubEnv('SERVICE_NAME', 'env-service')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('APP_VERSION', '2.0.0')

    initLogger()
    const env = getEnvironment()

    expect(env.service).toBe('env-service')
    expect(env.environment).toBe('production')
    expect(env.version).toBe('2.0.0')
  })

  it('prefers config over env vars', () => {
    vi.stubEnv('SERVICE_NAME', 'env-service')

    initLogger({
      env: { service: 'config-service' },
    })

    const env = getEnvironment()
    expect(env.service).toBe('config-service')
  })
})

describe('log', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    initLogger({ pretty: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs tagged message with info level', () => {
    log.info('auth', 'User logged in')
    expect(infoSpy).toHaveBeenCalled()
    const [[output]] = infoSpy.mock.calls
    expect(output).toContain('"level":"info"')
    expect(output).toContain('"tag":"auth"')
    expect(output).toContain('"message":"User logged in"')
  })

  it('logs wide event object', () => {
    log.info({ action: 'checkout', items: 3 })
    expect(infoSpy).toHaveBeenCalled()
    const [[output]] = infoSpy.mock.calls
    expect(output).toContain('"action":"checkout"')
    expect(output).toContain('"items":3')
  })

  it('logs a non-HTTP EvlogError without a status field', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain })
    log.error(createError({ message: 'Export job stalled', why: 'Upstream timed out' }))

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event).not.toHaveProperty('status')
    expect(event.error).toMatchObject({ name: 'EvlogError', message: 'Export job stalled', why: 'Upstream timed out' })
    expect(event.error).not.toHaveProperty('status')
  })

  it('preserves standard Error fields in the global drain', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain })
    const error = Object.assign(new Error('Database unavailable'), { code: 'DB_UNAVAILABLE', status: 503 })
    log.error(error)

    expect(drain).toHaveBeenCalledTimes(1)
    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({
      name: 'Error', message: 'Database unavailable', code: 'DB_UNAVAILABLE', status: 503,
    })
    expect(event.error?.stack).toContain('Database unavailable')
  })

  it('keeps why, fix and link on any error, as the client logger does', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain })
    log.error(Object.assign(new Error('Quota exceeded'), { why: 'Plan limit reached', fix: 'Upgrade the plan', link: 'https://example.com/plans' }))

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ why: 'Plan limit reached', fix: 'Upgrade the plan', link: 'https://example.com/plans' })
  })

  it('preserves EvlogError guidance and redacts internal fields in the global drain', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, drain, redact: { paths: ['error.internal.token'] } })
    const error = createError({
      message: 'Payment failed', status: 402, code: 'PAYMENT_FAILED',
      why: 'The card was declined', fix: 'Use another card', link: 'https://example.com/help',
      internal: { token: 'secret', provider: 'test' },
    })
    log.error(error)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({
      message: error.message, status: 402, code: 'PAYMENT_FAILED',
      why: error.why, fix: error.fix, link: error.link,
      internal: { provider: 'test' },
    })
    expect(JSON.stringify(event)).not.toContain('secret')
    expect(drain).toHaveBeenCalledTimes(1)
  })

  it('preserves non-cyclic metadata values and their serialization', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    const data = {
      timestamp: new Date('2026-01-01T00:00:00Z'),
      url: new URL('https://example.com'),
      duration: Number.NaN,
    }
    log.error(Object.assign(new Error('Request failed'), { data }))

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error?.data).toBe(data)
    expect(JSON.stringify(event)).toContain('2026-01-01T00:00:00.000Z')
    expect(JSON.stringify(event)).toContain('https://example.com/')
  })

  it.each([
    { scoped: false, redact: false },
    { scoped: true, redact: false },
    { scoped: false, redact: true },
    { scoped: true, redact: true },
  ])('emits cyclic error metadata safely (scoped=$scoped, redact=$redact)', ({ scoped, redact }) => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain, redact: redact ? { paths: ['error.internal.token'] } : false })
    const shared = { provider: 'test' }
    const data: Record<string, unknown> = { first: shared, second: shared }
    const internal: Record<string, unknown> = { token: 'secret', data }
    const error = Object.assign(new Error('Payment failed'), { data, internal })
    error.cause = error
    data.self = data
    data.items = [data]
    internal.self = internal

    expect(() => {
      if (scoped) {
        const logger = createLogger()
        logger.error(error)
        logger.emit()
      } else {
        log.error(error)
      }
    }).not.toThrow()

    expect(drain).toHaveBeenCalledTimes(1)
    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({
      message: 'Payment failed',
      cause: '[Circular]',
      data: { first: shared, second: shared, self: '[Circular]', items: ['[Circular]'] },
      internal: { self: '[Circular]' },
    })
    expect(JSON.stringify(event)).toContain(redact ? '[REDACTED]' : 'secret')
    if (redact) expect(JSON.stringify(event)).not.toContain('secret')
    expect(error.cause).toBe(error)
    expect(data.self).toBe(data)
    expect(internal.token).toBe('secret')
  })

  it('serializes an Error cause instead of flattening it to {}', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const logger = createRequestLogger({ method: 'GET', path: '/x' })
    logger.error(new Error('Failed query', {
      cause: new Error('Connection terminated due to connection timeout'),
    }))
    logger.emit()

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    const serialized = JSON.parse(JSON.stringify(event.error))
    expect(serialized.cause).toMatchObject({
      name: 'Error',
      message: 'Connection terminated due to connection timeout',
      stack: expect.any(String),
    })
  })

  it('serializes an Error at any depth of an object event', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const error = new Error('Failed query', {
      cause: new Error('Connection terminated due to connection timeout'),
    })
    log.error({ error, job: { failure: error }, message: 'Job failed' })

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    const serialized = JSON.parse(JSON.stringify(event))
    const expected = {
      name: 'Error',
      message: 'Failed query',
      stack: expect.any(String),
      cause: { name: 'Error', message: 'Connection terminated due to connection timeout', stack: expect.any(String) },
    }
    expect(serialized.error).toEqual(expected)
    expect(serialized.job.failure).toEqual(expected)
    expect(serialized.message).toBe('Job failed')
  })

  it('leaves an object that defines toJSON to it', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    class Card {
      constructor(readonly number: string, readonly error: Error) {}
      toJSON() {
        return { last4: this.number.slice(-4) }
      }
    }
    log.error({ action: 'checkout', card: new Card('4242424242424242', new Error('Declined')) })

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(JSON.parse(JSON.stringify(event)).card).toEqual({ last4: '4242' })
  })

  it.each([
    ['an Error', (error: Error) => log.error(error)],
    ['an object event', (error: Error) => log.error({ action: 'checkout', error })],
  ])('drops the data and internal fields an error\'s own toJSON leaves out (%s)', (_name, logIt) => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    class PaymentError extends Error {
      data = { cardNumber: '4242424242424242' }
      internal = { token: 'tok_secret' }
      toJSON() {
        return { name: this.name, message: this.message }
      }
    }
    logIt(new PaymentError('Declined'))

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ name: 'Error', message: 'Declined', stack: expect.any(String) })
    expect(JSON.stringify(event)).not.toContain('4242424242424242')
    expect(JSON.stringify(event)).not.toContain('tok_secret')
  })

  it.each([
    ['an Error', (error: Error) => log.error(error)],
    ['an object event', (error: Error) => log.error({ action: 'checkout', error })],
    ['an h3 wrapper', (error: Error) => log.error({ action: 'checkout', error: h3CreateError(error) })],
  ])('logs the data and internal values an error\'s own toJSON rewrites (%s)', (_name, logIt) => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    class PaymentError extends Error {
      data = { cardNumber: '4242424242424242', orderId: 'ord_1' }
      internal = { token: 'tok_secret' }
      toJSON() {
        return { name: this.name, message: this.message, data: { orderId: this.data.orderId, cardNumber: '[REDACTED]' }, internal: undefined }
      }
    }
    logIt(new PaymentError('Declined'))

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ message: 'Declined', data: { orderId: 'ord_1', cardNumber: '[REDACTED]' } })
    expect(event.error).not.toHaveProperty('internal')
    expect(JSON.stringify(event)).not.toContain('4242424242424242')
    expect(JSON.stringify(event)).not.toContain('tok_secret')
  })

  it('keeps the data an h3 error carries', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    log.error({ action: 'checkout', error: h3CreateError({ statusCode: 502, message: 'Upstream failed', data: { provider: 'stripe' } }) })

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ status: 502, data: { provider: 'stripe' }, stack: expect.any(String) })
  })

  it('serializes an error with status and message only', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    log.error({ action: 'checkout', error: createError({ status: 402, message: 'Payment could not be completed' }) })

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ status: 402, message: 'Payment could not be completed' })
    expect(event.error).not.toHaveProperty('statusCode')
    expect(event.error).not.toHaveProperty('statusMessage')
    expect(event.error).not.toHaveProperty('statusText')
  })

  it('maps the statusCode of an h3 error to status', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    log.error({ action: 'checkout', error: h3CreateError({ statusCode: 402, message: 'Payment could not be completed' }) })

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ status: 402, message: 'Payment could not be completed' })
    expect(event.error).not.toHaveProperty('statusCode')
  })

  it('serializes an h3 wrapper once, keeping its status and the original error', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const original = createError({ message: 'Payment failed', status: 402, why: 'Card declined by the issuer', fix: 'Use a different payment method' })
    log.error(h3CreateError(original as any) as any)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    const serialized = JSON.parse(JSON.stringify(event.error))
    expect(serialized).toEqual({
      name: 'EvlogError',
      message: 'Payment failed',
      stack: original.stack,
      status: 402,
      why: 'Card declined by the issuer',
      fix: 'Use a different payment method',
    })
    expect(serialized).not.toHaveProperty('cause')
  })

  it('drains an EvlogError with status and message, without the legacy status fields', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    log.error({ action: 'checkout', error: createError({ message: 'Payment failed', status: 402 }) })

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ status: 402, message: 'Payment failed' })
    for (const key of ['statusCode', 'statusText', 'statusMessage']) expect(event.error).not.toHaveProperty(key)
  })

  it('marks the data of an h3 wrapper that points back at it as circular', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, redact: false, drain })
    const wrapper = h3CreateError(new Error('kaboom') as any) as any
    wrapper.data = { self: wrapper }
    log.error(wrapper)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ message: 'kaboom', data: { self: '[Circular]' } })
  })

  it('serializes a plain error wrapped by h3 once, keeping the h3 status code', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const original = new Error('kaboom')
    log.error(h3CreateError(original as any) as any)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    const serialized = JSON.parse(JSON.stringify(event.error))
    expect(serialized).toMatchObject({ name: 'Error', message: 'kaboom', stack: original.stack, status: 500 })
    expect(serialized).not.toHaveProperty('cause')
  })

  it('keeps cause when it is a different error with the same message', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const cause = new Error('Payment failed')
    log.error(new Error('Payment failed', { cause }))

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ message: 'Payment failed', cause: { name: 'Error', message: 'Payment failed', stack: cause.stack } })
  })

  it('drops the options object h3 keeps as cause', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    log.error(h3CreateError({ statusCode: 400, message: 'Missing required field: timestamp' }) as any)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    const serialized = JSON.parse(JSON.stringify(event.error))
    expect(serialized).toMatchObject({ message: 'Missing required field: timestamp', status: 400 })
    expect(serialized).not.toHaveProperty('cause')
  })

  it('keeps fatal and unhandled from the h3 options cause it drops', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    log.error(h3CreateError({ statusCode: 500, message: 'Failure', fatal: true, unhandled: true }) as any)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    const serialized = JSON.parse(JSON.stringify(event.error))
    expect(serialized).toMatchObject({ message: 'Failure', status: 500, fatal: true, unhandled: true })
    expect(serialized).not.toHaveProperty('cause')
  })

  it('keeps an h3 options cause that carries fields the error does not', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    log.error(h3CreateError({ status: 409, message: 'Conflict', requestId: 'req_1' } as any) as any)

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({ status: 409, cause: { requestId: 'req_1' } })
  })

  it('serializes a cyclic cause chain', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const outer = new Error('Outer')
    const inner = Object.assign(new Error('Inner', { cause: outer }), { code: 'ECONNREFUSED' })
    outer.cause = inner

    expect(() => log.error(outer)).not.toThrow()

    const event = defined(findEventViaDrain(drain, event => event.level === 'error'))
    expect(event.error).toMatchObject({
      message: 'Outer',
      cause: { name: 'Error', message: 'Inner', code: 'ECONNREFUSED', cause: '[Circular]' },
    })
    expect(outer.cause).toBe(inner)
  })

  it('cuts a cycle in context that holds no error', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const node: Record<string, unknown> = { id: 'a' }
    node.self = node
    const logger = createLogger()
    logger.set({ node })
    logger.emit()

    const event = defined(findEventViaDrain(drain, () => true))
    expect(event.node).toEqual({ id: 'a', self: '[Circular]' })
  })

  it('serializes an error inside an array that overrides its own methods', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const items = Object.assign([new Error('boom')], { some: undefined })
    const logger = createLogger()
    logger.set({ items })
    logger.emit()

    const [first] = defined(findEventViaDrain(drain, () => true)).items as unknown[]
    expect(first).toMatchObject({ message: 'boom' })
    expect(first).not.toBeInstanceOf(Error)
  })

  it('does not read inherited fields of a context value', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    const proto = {
      get boom(): never {
        throw new Error('inherited getter')
      },
    }
    const value = Object.assign(Object.create(proto), { id: 'a' })
    const logger = createLogger()
    expect(() => logger.set({ value })).not.toThrow()
    logger.emit()

    expect(defined(findEventViaDrain(drain, () => true)).value).toEqual({ id: 'a' })
  })

  it('serializes an error nested deeper than a few levels of context', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, drain })
    let value: Record<string, unknown> = { error: new Error('deep') }
    for (let i = 0; i < 40; i++) value = { child: value }
    const logger = createLogger()
    logger.set({ value })
    logger.emit()

    let node = defined(findEventViaDrain(drain, () => true)).value as Record<string, unknown>
    for (let i = 0; i < 40; i++) node = node.child as Record<string, unknown>
    expect(node.error).toMatchObject({ name: 'Error', message: 'deep' })
    expect(node.error).not.toBeInstanceOf(Error)
  })

  it('uses error console method for error level', () => {
    const errorSpy = vi.spyOn(console, 'error')
    log.error('db', 'Connection failed')
    expect(errorSpy).toHaveBeenCalled()
  })

  it('uses warn console method for warn level', () => {
    const warnSpy = vi.spyOn(console, 'warn')
    log.warn('cache', 'Cache miss')
    expect(warnSpy).toHaveBeenCalled()
  })
})

describe('minLevel', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'debug').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('suppresses simple log calls below minLevel', () => {
    initLogger({ pretty: false, minLevel: 'warn' })
    log.info({ action: 'x' })
    log.debug({ action: 'y' })
    expect(infoSpy).not.toHaveBeenCalled()
    log.warn({ action: 'z' })
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('does not apply minLevel to createLogger.emit wide events', () => {
    initLogger({ pretty: false, minLevel: 'warn' })
    const logger = createRequestLogger({ method: 'GET', path: '/ok' })
    logger.set({ ok: true })
    logger.emit()
    expect(infoSpy).toHaveBeenCalledTimes(1)
    const [[output]] = infoSpy.mock.calls
    expect(String(output)).toContain('"level":"info"')
  })

  it('filters by minLevel even when sampling would keep the level', () => {
    initLogger({
      pretty: false,
      minLevel: 'warn',
      sampling: { rates: { info: 100, warn: 100 } },
    })
    log.info({ n: 1 })
    expect(infoSpy).not.toHaveBeenCalled()
    log.warn({ n: 2 })
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('still applies head sampling when minLevel allows the level', () => {
    initLogger({
      pretty: false,
      minLevel: 'debug',
      sampling: { rates: { info: 0 } },
    })
    log.info({ n: 1 })
    expect(infoSpy).not.toHaveBeenCalled()
  })
})
describe('sampling.minLevel', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('drops wide events below the floor and keeps the rest', () => {
    initLogger({ pretty: false, sampling: { minLevel: 'warn' } })

    expect(createRequestLogger({ path: '/info' }).emit()).toBeNull()
    expect(createLogger({ job: 'sync' }).emit()).toBeNull()

    const warnLogger = createRequestLogger({ path: '/warn' })
    warnLogger.warn('slow upstream')
    expect(defined(warnLogger.emit()).level).toBe('warn')
  })

  it('always emits error and fatal events', () => {
    initLogger({ pretty: false, sampling: { minLevel: 'warn' } })

    const errorLogger = createRequestLogger({ path: '/error' })
    errorLogger.error(new Error('boom'))
    expect(defined(errorLogger.emit()).level).toBe('error')

    const fatalLogger = createRequestLogger({ path: '/fatal' })
    fatalLogger.fatal('down')
    expect(defined(fatalLogger.emit()).level).toBe('fatal')
  })

  it('emits error and fatal events when the floor arrives untyped, as from an env variable', () => {
    for (const floor of ['WARN', 'fatal']) {
      initLogger({ pretty: false, sampling: { minLevel: floor as 'warn' } })

      const errorLogger = createRequestLogger({ path: '/error' })
      errorLogger.error(new Error('boom'))
      expect(defined(errorLogger.emit()).level).toBe('error')

      const fatalLogger = createRequestLogger({ path: '/fatal' })
      fatalLogger.fatal('down')
      expect(defined(fatalLogger.emit()).level).toBe('fatal')
    }
  })

  it('runs before sampling.keep, so a keep rule does not rescue an event below the floor', () => {
    initLogger({ pretty: false, sampling: { minLevel: 'warn', keep: [{ duration: 0 }] } })

    const logger = createRequestLogger({ path: '/slow' })
    expect(logger.emit({ _durationMs: 5000 })).toBeNull()
  })

  it('runs before a tail-sampling force keep from middleware', () => {
    initLogger({ pretty: false, sampling: { minLevel: 'warn' } })

    expect(createRequestLogger({ path: '/kept' }).emit({ _forceKeep: true })).toBeNull()
  })

  it('still emits audit events below the floor', async () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, sampling: { minLevel: 'warn' }, drain })

    await audit({
      action: 'invoice.refund',
      actor: { type: 'user', id: 'u1' },
      target: { type: 'invoice', id: 'inv_1' },
      outcome: 'success',
    })
    const event = defined(findEventViaDrain(drain, e => e.audit?.action === 'invoice.refund'), 'audit event')
    expect(event.level).toBe('info')
  })

  it('does not apply to the global log API', () => {
    const { drain } = createPipelineSpies()
    initLogger({ pretty: false, sampling: { minLevel: 'warn' }, drain })

    log.info({ action: 'checkout' })
    expect(drain).toHaveBeenCalledTimes(1)
  })

  it('keeps every level when unset', () => {
    initLogger({ pretty: false })

    expect(defined(createRequestLogger({ path: '/info' }).emit()).level).toBe('info')
  })
})

describe('createLogger', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    initLogger({ pretty: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates logger with arbitrary initial context', () => {
    const logger = createLogger({
      jobId: 'job-123',
      queue: 'emails',
      workerId: 'w-1',
    })

    const context = logger.getContext()
    expect(context.jobId).toBe('job-123')
    expect(context.queue).toBe('emails')
    expect(context.workerId).toBe('w-1')
  })

  // A handler that logs the error it then throws hands the same instance to
  // log.error() and to the integration's finish({ error }) (#457).
  it('records the same error twice without touching its read-only fields', () => {
    const internal = Object.defineProperty({}, 'code', {
      value: 'UPSTREAM_TIMEOUT',
      enumerable: true,
      writable: false,
    })
    const error = createError({ message: 'Upstream request failed', internal })
    const logger = createLogger()

    logger.error(error)
    expect(() => logger.error(error)).not.toThrow()

    const event = defined(logger.emit(), 'emitted event')
    expect(event.error).toMatchObject({
      message: 'Upstream request failed',
      internal: { code: 'UPSTREAM_TIMEOUT' },
    })
  })

  it('replaces the fields of an earlier error() call and keeps the error fields set() added', () => {
    const logger = createLogger()
    logger.set({ error: { step: 'receipt' } })
    logger.error(createError({ message: 'Receipt email not sent', code: 'RECEIPT_EMAIL_FAILED', fix: 'The receipt job retries it', cause: new Error('ETIMEDOUT') }))
    logger.error(createError({ message: 'Stock sync failed', code: 'STOCK_SYNC_FAILED', why: 'Warehouse API returned 503' }))

    const event = defined(logger.emit(), 'emitted event')
    const { stack: _, ...error } = event.error as Record<string, unknown>
    expect(error).toEqual({
      step: 'receipt',
      name: 'EvlogError',
      message: 'Stock sync failed',
      code: 'STOCK_SYNC_FAILED',
      why: 'Warehouse API returned 503',
    })
  })

  it('does not write into a payload logged as context and then thrown as error data', () => {
    const data = { reason: 'refresh token rejected' }
    const logger = createLogger()

    logger.warn('refresh failed', { error: data })
    logger.error(h3CreateError({ status: 401, message: 'Unauthorized', data }))

    expect(data).toEqual({ reason: 'refresh token rejected' })
    const event = defined(logger.emit(), 'emitted event')
    expect(() => JSON.stringify(event)).not.toThrow()
  })

  it('does not write into a nested object when a later set merges into its key', () => {
    const user = { id: '123' }
    const logger = createLogger()

    logger.set({ user })
    logger.set({ user: { plan: 'pro' } })

    expect(user).toEqual({ id: '123' })
    expect(logger.getContext().user).toEqual({ id: '123', plan: 'pro' })
  })

  it('keeps null fields and a non-enumerable toJSON on a nested record', () => {
    const payload = { status: null, visible: 1, hidden: 2 }
    Object.defineProperty(payload, 'toJSON', { value: () => ({ visible: 1 }), enumerable: false })
    const logger = createLogger()

    logger.set({ payload, other: { status: null } })

    const context = logger.getContext()
    expect(context.other).toEqual({ status: null })
    expect(JSON.stringify(context.payload)).toBe('{"visible":1}')
  })

  it('keeps a non-enumerable toJSON when a nested record is set twice under the same key', () => {
    const payload = { visible: 1, secret: 'hunter2' }
    Object.defineProperty(payload, 'toJSON', { value: () => ({ visible: 1 }), enumerable: false })
    const logger = createLogger()

    logger.set({ payload })
    logger.set({ payload: { extra: 2 } })

    expect(JSON.stringify(logger.getContext().payload)).toBe('{"visible":1}')
  })

  it('stores a __proto__ key as a field instead of writing to Object.prototype', () => {
    const logger = createLogger()

    logger.set(JSON.parse('{"__proto__":{"polluted":true},"nested":{"__proto__":{"polluted":true}}}'))

    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('stores a __proto__ key as a field when merging into a field that already exists', () => {
    const logger = createLogger({ user: { id: '1' } })

    logger.info('payload', JSON.parse('{"user":{"__proto__":{"polluted":true},"plan":"pro"}}'))

    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    const user = logger.getContext().user as Record<string, unknown>
    expect(user).toMatchObject({ id: '1', plan: 'pro' })
    expect(Object.getOwnPropertyDescriptor(user, '__proto__')?.value).toEqual({ polluted: true })
  })

  it('cuts a cycle in the initial context instead of overflowing the stack', () => {
    initLogger({ pretty: false, redact: true })
    const context: Record<string, unknown> = { jobId: 'job-1' }
    context.self = context
    const event = defined(createLogger(context).emit(), 'emitted event')
    expect(event.self).toBe('[Circular]')
    expect(() => JSON.stringify(event)).not.toThrow()
  })

  it('cuts a cycle passed to emit()', () => {
    initLogger({ pretty: false, redact: true })
    const extra: Record<string, unknown> = { a: 1 }
    extra.self = extra
    const event = defined(createLogger().emit({ extra }), 'emitted event')
    expect(event.extra).toEqual({ a: 1, self: '[Circular]' })
  })

  it('serializes an error in the initial context like one passed to set()', () => {
    const event = defined(createLogger({ cause: new Error('upstream down') }).emit(), 'emitted event')
    expect(event.cause).not.toBeInstanceOf(Error)
    expect(JSON.parse(JSON.stringify(event)).cause).toMatchObject({ name: 'Error', message: 'upstream down' })
  })

  it('replaces a class instance instead of writing into the caller\'s object', () => {
    class Account {
      constructor(public id: string) {}
    }
    const account = new Account('acc_1')
    const logger = createLogger()
    logger.set({ account })
    logger.set({ account: { plan: 'pro' } })

    expect(account).toEqual(new Account('acc_1'))
    expect(logger.getContext().account).toEqual({ plan: 'pro' })
  })

  it.each(['set()', 'the initial context'])('replaces a class instance holding an error, passed to %s', (via) => {
    class Account {
      constructor(public id: string, public lastError: Error) {}
    }
    const account = new Account('acc_1', new Error('card declined'))
    const logger = via === 'set()' ? createLogger() : createLogger({ account })
    if (via === 'set()') logger.set({ account })
    logger.set({ account: { plan: 'pro' } })
    expect(logger.getContext().account).toEqual({ plan: 'pro' })
  })

  it('replaces a Date with the next value set on the same key', () => {
    const first = new Date(0)
    const second = new Date(86_400_000)
    const logger = createLogger()
    logger.set({ at: first })
    logger.set({ at: second })
    expect(logger.getContext().at).toBe(second)

    logger.set({ at: { tz: 'UTC' } })
    expect(logger.getContext().at).toEqual({ tz: 'UTC' })
    expect(Object.hasOwn(second, 'tz')).toBe(false)
  })

  it('keeps a class instance in the error field untouched when error() records an error', () => {
    class Failure {
      constructor(public reason: string) {}
    }
    const failure = new Failure('declined')
    const logger = createLogger()
    logger.set({ error: failure })
    logger.error(new Error('Payment failed'))

    expect(failure).toEqual(new Failure('declined'))
    expect(logger.getContext().error).toMatchObject({ name: 'Error', message: 'Payment failed' })
  })

  it('creates logger with empty context by default', () => {
    const logger = createLogger()

    const context = logger.getContext()
    expect(context).toEqual({})
  })

  it('accumulates context with set()', () => {
    const logger = createLogger({ jobId: 'job-1' })

    logger.set({ batch: { size: 50 } })
    logger.set({ batch: { processed: 12 } })

    const context = logger.getContext()
    expect(context.jobId).toBe('job-1')
    expect(context.batch).toEqual({ size: 50, processed: 12 })
  })

  it('emits wide event with accumulated context', () => {
    const logger = createLogger({ jobId: 'job-1', queue: 'sync' })
    logger.set({ recordsSynced: 150 })
    logger.emit()

    expect(infoSpy).toHaveBeenCalled()
    const [[output]] = infoSpy.mock.calls
    expect(output).toContain('"jobId":"job-1"')
    expect(output).toContain('"queue":"sync"')
    expect(output).toContain('"recordsSynced":150')
    expect(output).toContain('"duration"')
  })

  it('records error and emits at error level', () => {
    const errorSpy = vi.spyOn(console, 'error')
    const logger = createLogger({ workflowId: 'wf-42' })

    logger.error(new Error('Step failed'))
    logger.emit()

    expect(errorSpy).toHaveBeenCalled()
    const output = errorSpy.mock.calls[0]?.[0]
    expect(output).toContain('"level":"error"')
    expect(output).toContain('"workflowId":"wf-42"')
  })

  it('captures info and warn messages in requestLogs', () => {
    const logger = createLogger({ pipeline: 'etl' })

    logger.info('Extracting data')
    logger.warn('Slow downstream query')

    const context = logger.getContext()
    const logs = defined(context.requestLogs, 'requestLogs') as Array<{ message: string }>
    expect(logs.map(entry => entry.message)).toEqual(['Extracting data', 'Slow downstream query'])
  })

  it('returns WideEvent on emit', () => {
    const logger = createLogger({ taskId: 'task-1' })
    logger.set({ result: 'success' })

    const result = logger.emit()

    expect(result).not.toBeNull()
    expect(result).toHaveProperty('timestamp')
    expect(result).toHaveProperty('level', 'info')
    expect(result).toHaveProperty('taskId', 'task-1')
    expect(result).toHaveProperty('result', 'success')
  })

  it('returns null when disabled', () => {
    initLogger({ enabled: false, pretty: false })

    const logger = createLogger({ jobId: 'job-1' })
    const result = logger.emit()

    expect(result).toBeNull()
    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('returns null when sampled out', () => {
    initLogger({ pretty: false, sampling: { rates: { info: 0 } } })

    const logger = createLogger({ jobId: 'job-1' })
    const result = logger.emit()

    expect(result).toBeNull()
  })

  it('does not include undefined values from missing HTTP fields', () => {
    const logger = createLogger({ jobId: 'job-1' })
    logger.emit()

    const [[output]] = infoSpy.mock.calls
    expect(output).not.toContain('"method"')
    expect(output).not.toContain('"path"')
    expect(output).not.toContain('"requestId"')
  })

  it('works with typed fields', () => {
    interface SyncFields {
      source: string
      target: string
      recordsSynced: number
    }

    const logger = createLogger<SyncFields>({ source: 'db', target: 's3' })
    logger.set({ recordsSynced: 100 })

    const ctx = logger.getContext()
    expect(ctx.source).toBe('db')
    expect(ctx.target).toBe('s3')
    expect(ctx.recordsSynced).toBe(100)
  })

  it('calls drain on emit', async () => {
    const drain = vi.fn()
    initLogger({ pretty: false, drain })

    const logger = createLogger({ jobId: 'job-1' })
    logger.set({ processed: 42 })
    logger.emit()

    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))

    const [[ctx]] = drain.mock.calls
    expect(ctx.event.jobId).toBe('job-1')
    expect(ctx.event.processed).toBe(42)
  })
})

describe('createRequestLogger wraps createLogger', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    initLogger({ pretty: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('omits undefined options from context', () => {
    const logger = createRequestLogger({})

    const context = logger.getContext()
    expect(context).not.toHaveProperty('method')
    expect(context).not.toHaveProperty('path')
    expect(context).not.toHaveProperty('requestId')
  })
})

describe('drain callback', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    initLogger({ pretty: false })
  })

  it('calls drain with DrainContext on log.info()', async () => {
    const drain = vi.fn()
    initLogger({ pretty: false, drain })

    log.info({ action: 'test' })
    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))

    const [[ctx]] = drain.mock.calls
    expect(ctx.event).toBeDefined()
    expect(ctx.event.level).toBe('info')
    expect(ctx.event.action).toBe('test')
  })

  it('calls drain on requestLogger.emit()', async () => {
    const drain = vi.fn()
    initLogger({ pretty: false, drain })

    const logger = createRequestLogger({ method: 'POST', path: '/checkout' })
    logger.set({ userId: '123' })
    logger.emit()

    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))

    const [[ctx]] = drain.mock.calls
    expect(ctx.event.method).toBe('POST')
    expect(ctx.event.path).toBe('/checkout')
    expect(ctx.event.userId).toBe('123')
  })

  it('registers emit drain promise with waitUntil when provided', async () => {
    const drain = vi.fn().mockResolvedValue(undefined)
    const waitUntil = vi.fn()
    initLogger({ pretty: false, drain })

    const logger = createRequestLogger({
      method: 'GET',
      path: '/workers',
      waitUntil,
    })
    logger.emit()

    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))
    expect(waitUntil).toHaveBeenCalledTimes(1)
    const [[scheduled]] = waitUntil.mock.calls
    expect(scheduled).toBeInstanceOf(Promise)
    await scheduled
  })

  it('does not call waitUntil when emit is sampled out', () => {
    const drain = vi.fn()
    const waitUntil = vi.fn()
    initLogger({
      pretty: false,
      drain,
      sampling: { rates: { info: 0 } },
    })

    const logger = createRequestLogger({
      method: 'GET',
      path: '/x',
      waitUntil,
    })
    logger.emit()

    expect(drain).not.toHaveBeenCalled()
    expect(waitUntil).not.toHaveBeenCalled()
  })

  it('does not call drain when event is sampled out', () => {
    const drain = vi.fn()
    initLogger({
      pretty: false,
      drain,
      sampling: { rates: { info: 0 } },
    })

    log.info({ action: 'sampled-out' })
    expect(drain).not.toHaveBeenCalled()
  })

  it('catches drain errors without throwing', async () => {
    const errorSpy = vi.spyOn(console, 'error')
    const drain = vi.fn().mockRejectedValue(new Error('drain error'))
    initLogger({ pretty: false, drain })

    log.info({ action: 'test' })

    await vi.waitFor(() =>
      expect(errorSpy).toHaveBeenCalledWith('[evlog] drain failed:', expect.any(Error)),
    )
  })

  it('works with async drain functions', async () => {
    const events: unknown[] = []
    const drain = vi.fn((ctx: { event: unknown }) => {
      events.push(ctx.event)
    })
    initLogger({ pretty: false, drain })

    log.info({ action: 'async-test' })
    await vi.waitFor(() => expect(events).toHaveLength(1))
  })

  it('does not call drain when no drain is configured', () => {
    initLogger({ pretty: false })
    // Should not throw
    log.info({ action: 'no-drain' })
  })
})

describe('sampling', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs everything when no sampling configured', () => {
    initLogger({ pretty: false })

    log.info('test', 'info message')
    log.warn('test', 'warn message')
    log.error('test', 'error message')

    expect(infoSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it('logs everything when sampling rates are 100%', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 100, warn: 100, debug: 100, error: 100 },
      },
    })

    log.info('test', 'info message')
    log.warn('test', 'warn message')
    log.error('test', 'error message')

    expect(infoSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it('skips all logs when sampling rate is 0%', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0, warn: 0, debug: 0, error: 0 },
      },
    })

    log.info('test', 'info message')
    log.warn('test', 'warn message')
    log.debug('test', 'debug message')
    log.error('test', 'error message')

    expect(infoSpy).toHaveBeenCalledTimes(0)
    expect(warnSpy).toHaveBeenCalledTimes(0)
    expect(errorSpy).toHaveBeenCalledTimes(0)
  })

  it('always logs errors by default even when other levels are sampled', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0, warn: 0, debug: 0 }, // error not specified, should default to 100%
      },
    })

    log.info('test', 'info message')
    log.warn('test', 'warn message')
    log.error('test', 'error message')

    expect(infoSpy).toHaveBeenCalledTimes(0)
    expect(warnSpy).toHaveBeenCalledTimes(0)
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it('drops trace by default even when sampling is not configured', () => {
    initLogger({ pretty: false })
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    log.trace('test', 'trace message')

    expect(logSpy).toHaveBeenCalledTimes(0)
  })

  it('keeps trace when sampling.rates.trace is set', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { trace: 100 },
      },
    })
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    log.trace('test', 'trace message')

    expect(logSpy).toHaveBeenCalledTimes(1)
  })

  it('always logs fatal even when every other level is sampled out', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0, warn: 0, debug: 0, error: 0, trace: 100 },
      },
    })

    log.fatal('test', 'fatal message')

    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it('applies sampling to request logger emit', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.emit()

    expect(infoSpy).toHaveBeenCalledTimes(0)
  })

  it('respects error rate for request logger with errors', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { error: 0 }, // Explicitly set error to 0%
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.error(new Error('test error'))
    logger.emit()

    expect(errorSpy).toHaveBeenCalledTimes(0)
  })

  it('samples probabilistically for rates between 0 and 100', () => {
    // Mock Math.random to control the sampling outcome
    const randomSpy = vi.spyOn(Math, 'random')

    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 50 },
      },
    })

    // Simulate random returning 0.3 (30%) - should log (30 < 50)
    randomSpy.mockReturnValueOnce(0.3)
    log.info('test', 'should log')
    expect(infoSpy).toHaveBeenCalledTimes(1)

    // Simulate random returning 0.7 (70%) - should not log (70 >= 50)
    randomSpy.mockReturnValueOnce(0.7)
    log.info('test', 'should not log')
    expect(infoSpy).toHaveBeenCalledTimes(1) // Still 1, not logged

    randomSpy.mockRestore()
  })

  it('applies sampling to tagged logs in pretty mode', () => {
    // Pretty mode uses console.log for formatted output
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({
      pretty: true,
      sampling: {
        rates: { info: 0 },
      },
    })

    log.info('test', 'should not log')
    expect(logSpy).toHaveBeenCalledTimes(0)
  })

  it('logs tagged messages in pretty mode when sampling rate is 100%', () => {
    // Pretty mode uses console.log for formatted output
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({
      pretty: true,
      sampling: {
        rates: { info: 100 },
      },
    })

    log.info('test', 'should log')
    expect(logSpy).toHaveBeenCalledTimes(1)
  })
})

describe('tail sampling', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not match a status rule for an event with no status', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [{ status: 400 }],
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/job' })
    logger.emit()

    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('keeps logs when status meets threshold', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 }, // Would normally drop all info logs
        keep: [{ status: 400 }], // But keep if status >= 400
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ status: 500 }) // Error status
    logger.emit()

    expect(infoSpy).toHaveBeenCalledTimes(1)
  })

  it('does not keep logs when status is below threshold', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [{ status: 400 }],
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ status: 200 }) // Success status
    logger.emit()

    expect(infoSpy).toHaveBeenCalledTimes(0)
  })

  it('keeps logs when duration meets threshold', async () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [{ duration: 50 }],
      },
    })

    await withFakeTimers(() => {
      const logger = createRequestLogger({ method: 'GET', path: '/test' })
      vi.advanceTimersByTime(60)
      logger.emit()

      expect(infoSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('does not keep logs when duration is below threshold', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [{ duration: 1000 }], // Keep if duration >= 1000ms
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    // Emit immediately (duration < 1000ms)
    logger.emit()

    expect(infoSpy).toHaveBeenCalledTimes(0)
  })

  it('keeps logs when path matches pattern', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [{ path: '/api/critical/**' }],
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/api/critical/checkout' })
    logger.emit()

    expect(infoSpy).toHaveBeenCalledTimes(1)
  })

  it('does not keep logs when path does not match pattern', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [{ path: '/api/critical/**' }],
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/api/normal/users' })
    logger.emit()

    expect(infoSpy).toHaveBeenCalledTimes(0)
  })

  it('uses OR logic for multiple conditions', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        keep: [
          { status: 500 }, // Keep if status >= 500
          { path: '/api/critical/**' }, // OR path matches
        ],
      },
    })

    // Only path matches, status is 200
    const logger1 = createRequestLogger({ method: 'GET', path: '/api/critical/test' })
    logger1.set({ status: 200 })
    logger1.emit()
    expect(infoSpy).toHaveBeenCalledTimes(1)

    // Only status matches, path doesn't
    infoSpy.mockClear()
    const logger2 = createRequestLogger({ method: 'GET', path: '/api/normal' })
    logger2.set({ status: 500 })
    logger2.emit()
    expect(infoSpy).toHaveBeenCalledTimes(1)
  })

  it('force keeps logs via _forceKeep override', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
        // No keep conditions
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.emit({ _forceKeep: true })

    expect(infoSpy).toHaveBeenCalledTimes(1)
  })

  it('keeps the audit record and its keep flag off a force-kept request event', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 0 },
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.audit({
      action: 'invoice.refund',
      actor: { type: 'user', id: 'u1' },
      target: { type: 'invoice', id: 'inv_1' },
    })
    const event = logger.emit({ _forceKeep: true })

    expect(event).toMatchObject({ path: '/test' })
    expect(event).not.toHaveProperty('audit')
    expect(event).not.toHaveProperty('_auditForceKeep')
  })

  it('head sampling still works when no tail conditions match', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 100 }, // Keep all info logs
        keep: [{ status: 500 }], // Tail condition won't match
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ status: 200 })
    logger.emit()

    // Should be logged because head sampling rate is 100%
    expect(infoSpy).toHaveBeenCalledTimes(1)
  })

  it('combines head and tail sampling correctly', () => {
    // Mock Math.random to control head sampling
    const randomSpy = vi.spyOn(Math, 'random')

    initLogger({
      pretty: false,
      sampling: {
        rates: { info: 50 }, // 50% head sampling
        keep: [{ status: 400 }], // Always keep errors
      },
    })

    // Random returns 0.9 (would fail 50% head sampling), but status is 400
    randomSpy.mockReturnValue(0.9)
    const logger1 = createRequestLogger({ method: 'GET', path: '/test' })
    logger1.set({ status: 400 })
    logger1.emit()
    expect(infoSpy).toHaveBeenCalledTimes(1) // Kept by tail sampling

    // Random returns 0.9 (would fail 50% head sampling), status is 200
    infoSpy.mockClear()
    const logger2 = createRequestLogger({ method: 'GET', path: '/test' })
    logger2.set({ status: 200 })
    logger2.emit()
    expect(infoSpy).toHaveBeenCalledTimes(0) // Dropped by head sampling

    randomSpy.mockRestore()
  })

  it('tail sampling keeps error-level logs that would be dropped by head sampling', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { error: 0 }, // Explicitly drop all error logs via head sampling
        keep: [{ status: 500 }], // But keep via tail sampling if status >= 500
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.error(new Error('test error')) // Sets hasError = true, level = error
    logger.set({ status: 500 })
    logger.emit()

    // Should be logged because tail sampling rescues it (status >= 500)
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it('error-level logs respect head sampling when no tail conditions match', () => {
    initLogger({
      pretty: false,
      sampling: {
        rates: { error: 0 }, // Drop all error logs
        keep: [{ status: 500 }], // Only keep if status >= 500
      },
    })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.error(new Error('test error'))
    logger.set({ status: 400 }) // Status < 500, won't match tail condition
    logger.emit()

    // Should NOT be logged because head sampling drops it and tail condition doesn't match
    expect(errorSpy).toHaveBeenCalledTimes(0)
  })
})

describe('typed fields', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    initLogger({ pretty: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('accepts typed fields via set()', () => {
    interface MyFields {
      user: { id: string; plan: string }
      action: string
    }

    const logger = createRequestLogger<MyFields>({ method: 'GET', path: '/test' })
    logger.set({ user: { id: '123', plan: 'pro' } })
    logger.set({ action: 'checkout' })

    const ctx = logger.getContext()
    expect(ctx.user).toEqual({ id: '123', plan: 'pro' })
    expect(ctx.action).toBe('checkout')
  })

  it('accepts internal fields (status, service) alongside typed fields', () => {
    interface MyFields {
      user: { id: string }
    }

    const logger = createRequestLogger<MyFields>({})
    logger.set({ user: { id: '123' } })
    logger.set({ status: 200 })
    logger.set({ service: 'checkout' })

    const ctx = logger.getContext()
    expect(ctx.user).toEqual({ id: '123' })
    expect(ctx.status).toBe(200)
    expect(ctx.service).toBe('checkout')
  })

  it('getContext returns typed fields', () => {
    interface MyFields {
      action: string
      count: number
    }

    const logger = createRequestLogger<MyFields>({})
    logger.set({ action: 'test', count: 42 })

    const ctx = logger.getContext()
    expect(ctx.action).toBe('test')
    expect(ctx.count).toBe(42)
  })

  it('error() accepts typed context', () => {
    interface MyFields {
      order: { id: string }
    }

    const logger = createRequestLogger<MyFields>({})
    logger.error(new Error('fail'), { order: { id: 'ord-1' } })

    const ctx = logger.getContext()
    expect(ctx.order).toEqual({ id: 'ord-1' })
    expect(ctx.error).toBeDefined()
  })

  it('emit() accepts typed overrides', () => {
    const infoSpy = vi.spyOn(console, 'info')
    interface MyFields {
      result: string
    }

    const logger = createRequestLogger<MyFields>({})
    logger.emit({ result: 'success' })

    expect(infoSpy).toHaveBeenCalled()
    const [[output]] = infoSpy.mock.calls
    expect(output).toContain('"result":"success"')
  })

  it('untyped createRequestLogger still accepts any fields', () => {
    const logger = createRequestLogger({})
    logger.set({ anything: true, nested: { deep: 'value' } })

    const ctx = logger.getContext()
    expect(ctx.anything).toBe(true)
    expect(ctx.nested).toEqual({ deep: 'value' })
  })
})

describe('enabled option', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    initLogger({ pretty: false })
  })

  it('defaults to enabled', () => {
    initLogger()
    expect(isEnabled()).toBe(true)
  })

  it('can be explicitly enabled', () => {
    initLogger({ enabled: true })
    expect(isEnabled()).toBe(true)
  })

  it('silences log.info/error/warn/debug when disabled', () => {
    initLogger({ enabled: false, pretty: false })

    log.info('test', 'should not log')
    log.error('test', 'should not log')
    log.warn('test', 'should not log')
    log.debug('test', 'should not log')

    expect(infoSpy).not.toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('silences wide event objects when disabled', () => {
    initLogger({ enabled: false, pretty: false })

    log.info({ action: 'test' })
    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('makes createRequestLogger().emit() return null when disabled', () => {
    initLogger({ enabled: false, pretty: false })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    const result = logger.emit()

    expect(result).toBeNull()
    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('makes createRequestLogger().set/error no-op and getContext returns {}', () => {
    initLogger({ enabled: false, pretty: false })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ user: { id: '123' } })
    logger.error(new Error('fail'))

    expect(logger.getContext()).toEqual({})
  })

  it('does not call drain when disabled', () => {
    const drain = vi.fn()
    initLogger({ enabled: false, pretty: false, drain })

    log.info({ action: 'test' })
    const logger = createRequestLogger({})
    logger.emit()

    expect(drain).not.toHaveBeenCalled()
  })

  it('works normally when enabled (default)', () => {
    initLogger({ pretty: false })

    log.info('test', 'should log')
    expect(infoSpy).toHaveBeenCalledTimes(1)

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ user: { id: '123' } })
    const result = logger.emit()

    expect(result).not.toBeNull()
    expect(result).toHaveProperty('level', 'info')
  })
})

describe('silent option', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>
  let logSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    initLogger({ pretty: false })
  })

  it('suppresses console output for wide events', () => {
    initLogger({ silent: true, pretty: false })

    log.info({ action: 'test' })

    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('suppresses console output for tagged logs (non-pretty)', () => {
    initLogger({ silent: true, pretty: false })

    log.info('auth', 'User logged in')

    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('suppresses console output for tagged logs (pretty)', () => {
    initLogger({ silent: true, pretty: true })

    log.info('auth', 'User logged in')

    expect(logSpy).not.toHaveBeenCalled()
  })

  it('suppresses console output for request logger emit', () => {
    initLogger({ silent: true, pretty: false })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ user: { id: '123' } })
    const result = logger.emit()

    expect(result).not.toBeNull()
    expect(infoSpy).not.toHaveBeenCalled()
  })

  it('still returns WideEvent from emit', () => {
    initLogger({ silent: true, pretty: false })

    const logger = createRequestLogger({ method: 'GET', path: '/test' })
    logger.set({ action: 'checkout' })
    const result = logger.emit()

    expect(result).not.toBeNull()
    expect(result).toHaveProperty('level', 'info')
    expect(result).toHaveProperty('action', 'checkout')
  })

  it('still calls drain when silent', async () => {
    const drain = vi.fn()
    initLogger({ silent: true, pretty: false, drain })

    log.info({ action: 'test' })

    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))
    const [[ctx]] = drain.mock.calls
    expect(ctx.event.action).toBe('test')
  })

  it('still calls drain for request logger when silent', async () => {
    const drain = vi.fn()
    initLogger({ silent: true, pretty: false, drain })

    const logger = createRequestLogger({ method: 'POST', path: '/checkout' })
    logger.set({ cart: { items: 3 } })
    logger.emit()

    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))
    const [[ctx]] = drain.mock.calls
    expect(ctx.event.path).toBe('/checkout')
  })

  it('still applies sampling when silent', () => {
    const drain = vi.fn()
    initLogger({
      silent: true,
      pretty: false,
      drain,
      sampling: { rates: { info: 0 } },
    })

    log.info({ action: 'sampled-out' })
    expect(drain).not.toHaveBeenCalled()
  })

  it('tagged logs in silent+pretty mode go through drain as structured events', async () => {
    const drain = vi.fn()
    initLogger({ silent: true, pretty: true, drain })

    log.info('auth', 'User logged in')

    expect(logSpy).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(1))
    const [[ctx]] = drain.mock.calls
    expect(ctx.event.tag).toBe('auth')
    expect(ctx.event.message).toBe('User logged in')
  })
})

describe('pretty dev timestamp consistency', () => {
  const timestampPattern = /\d{2}:\d{2}:\d{2}\.\d{3}/

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({ pretty: true })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('includes timestamp in dev pretty wide event and tagged log headers', () => {
    const logSpy = vi.mocked(console.log)

    log.info({ message: 'Test' })
    log.warn('server', 'test')

    expect(logSpy).toHaveBeenCalledTimes(2)

    const wideOutput = String(logSpy.mock.calls[0]![0])
    const taggedOutput = String(logSpy.mock.calls[1]![0])

    expect(wideOutput).toMatch(timestampPattern)
    expect(taggedOutput).toMatch(timestampPattern)
  })
})

describe('pretty-print tool input serialization', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({ pretty: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not throw on BigInt or circular tool inputs', () => {
    const circular: Record<string, unknown> = { a: 1 }
    circular.self = circular
    const logger = createRequestLogger({ method: 'GET', path: '/ai', requestId: 'r1' })
    logger.set({
      gen_ai: {
        tool_calls: [
          { name: 'big', input: { n: 1n } },
          { name: 'circ', input: circular },
        ],
      },
    })
    expect(() => logger.emit()).not.toThrow()
  })
})

describe('pretty-print captured prompt and output', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({ pretty: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders captured prompt and output as tree lines', () => {
    const logger = createRequestLogger({ method: 'POST', path: '/chat', requestId: 'r1' })
    logger.set({
      gen_ai: {
        calls: 1,
        input: { text: '[system] You are helpful\n\n[user] Hi there' },
        output: { text: 'Hello! How can I help?' },
      },
    })
    logger.emit()

    const logSpy = vi.mocked(console.log)
    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')

    expect(output).toContain('gen_ai.input:')
    expect(output).toContain('[system] You are helpful')
    expect(output).toContain('[user] Hi there')
    expect(output).toContain('gen_ai.output:')
    expect(output).toContain('Hello! How can I help?')
  })

  it('names the agent and the conversation on the gen_ai line', () => {
    const logger = createRequestLogger({ method: 'EVE', path: '/sessions/wrun_A/turns/turn_1', requestId: 'r3' })
    logger.set({ gen_ai: { calls: 2, request: { model: 'anthropic/claude-opus-5.5' }, agent: { name: 'support' }, conversation: { id: 'wrun_A' } } })
    logger.emit()

    const output = vi.mocked(console.log).mock.calls.map(call => String(call[0])).join('\n')
    expect(output).toMatch(/gen_ai:.*anthropic\/claude-opus-5\.5.*2 calls.*agent support.*conversation wrun_A/)
  })

  it('truncates long captured text in the console', () => {
    const logger = createRequestLogger({ method: 'POST', path: '/chat', requestId: 'r2' })
    const longLine = 'x'.repeat(300)
    logger.set({
      gen_ai: {
        output: { text: longLine },
      },
    })
    logger.emit()

    const logSpy = vi.mocked(console.log)
    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')

    expect(output).toContain('gen_ai.output:')
    expect(output).toContain(`${'x'.repeat(160)}…`)
    expect(output).not.toContain('x'.repeat(200))
  })

  it('marks additional lines beyond the console cap', () => {
    const logger = createRequestLogger({ method: 'POST', path: '/chat', requestId: 'r3' })
    const manyLines = Array.from({ length: 12 }, (_, i) => `line ${i}`)
    logger.set({
      gen_ai: {
        input: { text: manyLines.join('\n') },
      },
    })
    logger.emit()

    const logSpy = vi.mocked(console.log)
    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')

    expect(output).toContain('+4 more lines (full text in the event)')
  })

  it('omits entries when nothing was captured', () => {
    const logger = createRequestLogger({ method: 'POST', path: '/chat', requestId: 'r4' })
    logger.set({
      gen_ai: { calls: 1 },
    })
    logger.emit()

    const logSpy = vi.mocked(console.log)
    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')

    expect(output).not.toContain('gen_ai.input:')
    expect(output).not.toContain('gen_ai.output:')
  })
})

describe('pretty-print array field values', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({ pretty: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('serializes top-level array of objects as JSON instead of [object Object]', () => {
    log.info({ action: 'demo', issues: [{ code: 'invalid_union', path: [], message: 'Invalid input' }] })

    const logSpy = vi.mocked(console.log)
    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')

    expect(output).not.toContain('[object Object]')
    expect(output).toContain('[{"code":"invalid_union","path":[],"message":"Invalid input"}]')
  })

  it('serializes array of strings', () => {
    log.info({ action: 'test', tags: ['a', 'b', 'c'] })

    const logSpy = vi.mocked(console.log)
    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')

    expect(output).not.toContain('[object Object]')
    expect(output).toContain('["a","b","c"]')
  })
})

describe('pretty-print control characters', () => {
  // The only escape sequences evlog writes itself are SGR colour codes.
  const ownColors = /\x1B\[[0-9;]*m/g
  const controlChar = /[\x00-\x08\x0B-\x1F\x7F-\x9F]/

  function printed(): string {
    return vi.mocked(console.log).mock.calls.map(call => String(call[0])).join('\n')
  }

  function visible(output: string): string {
    return output.replace(ownColors, '')
  }

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({ pretty: true, env: { service: 'demo' } })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('escapes control characters in the request line, field keys and field values', () => {
    const logger = createRequestLogger({ method: 'GET', path: '/x\r\x1B[2K', requestId: 'r1' })
    logger.set({
      'userAgent': 'curl\r\x1B[2K\x1B[32mINFO [demo] GET /admin 200',
      'title\x1B]0;pwned\x07': 'x',
      'nested': { value: 'a\x9Bb\x7F' },
      'multiline': 'first\nsecond',
    })
    logger.emit()

    const output = visible(printed())
    expect(output).not.toMatch(controlChar)
    expect(output).toContain('GET /x\\r\\u001b[2K')
    expect(output).toContain('curl\\r\\u001b[2K\\u001b[32mINFO [demo] GET /admin 200')
    expect(output).toContain('title\\u001b]0;pwned\\u0007:')
    expect(output).toContain('value=a\\u009bb\\u007f')
    expect(output).toContain('first\\nsecond')
  })

  it('escapes control characters in error message and guidance', () => {
    const logger = createRequestLogger({ method: 'POST', path: '/x', requestId: 'r2' })
    logger.error(createError({ message: 'bad\r\x1B[2Kinput', why: 'why\x1B[1A', fix: 'fix\x1B]52;c;cHduZWQ=\x07', status: 400 }))
    logger.emit()

    const output = visible(printed())
    expect(output).not.toMatch(controlChar)
    expect(output).toContain('bad\\r\\u001b[2Kinput')
    expect(output).toContain('why\\u001b[1A')
    expect(output).toContain('fix\\u001b]52;c;cHduZWQ=\\u0007')
  })

  it('escapes control characters in AI fields', () => {
    const logger = createRequestLogger({ method: 'POST', path: '/chat', requestId: 'r3' })
    logger.set({
      gen_ai: {
        request: { model: 'gpt\x1B[2K' },
        tool_calls: [{ name: 'search\r', input: { q: 'x' } }],
        input: { text: '[user] hi\x1B[2K\rthere' },
      },
    })
    logger.emit()

    const output = visible(printed())
    expect(output).not.toMatch(controlChar)
    expect(output).toContain('gpt\\u001b[2K')
    expect(output).toContain('search\\r(')
    expect(output).toContain('[user] hi\\u001b[2K\\rthere')
  })

  it('escapes control characters in tagged logs', () => {
    log.info('auth\x1B[2K', 'login\r\x1B[32mok')

    const output = visible(printed())
    expect(output).not.toMatch(controlChar)
    expect(output).toContain('[auth\\u001b[2K] login\\r\\u001b[32mok')
  })

  it('keeps tabs and its own colours', () => {
    log.info({ action: 'a\tb' })

    const output = printed()
    expect(output).toContain('a\tb')
    expect(output).toMatch(ownColors)
  })
})

describe('printf interpolation', () => {
  function loggedEvent(level: LogLevel, emit: () => void): WideEvent {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain })
    emit()
    return defined(findEventViaDrain(drain, e => e.level === level))
  }

  it('interpolates extra args into a tagged message', () => {
    const event = loggedEvent('info', () => log.info('auth', 'user %s plan %s', 'alice', 'pro'))

    expect(event.tag).toBe('auth')
    expect(event.message).toBe('user alice plan pro')
  })

  it('treats a first string with a specifier as a pino-style format string', () => {
    const event = loggedEvent('info', () => log.info('user %s logged in', 'alice'))

    expect(event.tag).toBe('log')
    expect(event.message).toBe('user alice logged in')
  })

  it('interpolates %d and %j specifiers', () => {
    const event = loggedEvent('warn', () => log.warn('api', 'quota %d used for %j', 42, { plan: 'pro' }))

    expect(event.tag).toBe('api')
    expect(event.message).toBe('quota 42 used for {"plan":"pro"}')
  })

  it('appends surplus arguments to the message', () => {
    const event = loggedEvent('debug', () => log.debug('cache', 'importing', { key: 'user_123' }))

    expect(event.tag).toBe('cache')
    expect(event.message).toBe('importing {"key":"user_123"}')
  })

  it('leaves a message without arguments untouched, including literal percents', () => {
    const event = loggedEvent('info', () => log.info('auth', '100% done'))

    expect(event.message).toBe('100% done')
  })

  it('leaves specifiers literal when no argument is provided', () => {
    const event = loggedEvent('info', () => log.info('auth', 'plan %s'))

    expect(event.message).toBe('plan %s')
  })

  it('keeps tagged messages working without extra args', () => {
    const event = loggedEvent('error', () => log.error('payment', 'Payment failed'))

    expect(event.tag).toBe('payment')
    expect(event.message).toBe('Payment failed')
  })

  it('prints the interpolated message in pretty output', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger({ pretty: true })
    log.info('auth', 'user %s plan %s', 'alice', 'pro')

    const output = logSpy.mock.calls.map(call => String(call[0])).join('\n')
    expect(output).toContain('user alice plan pro')
    expect(output).not.toContain('%s')
  })
})

describe('fatal and trace levels', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('emits fatal as an error-level console call', () => {
    initLogger({ pretty: false })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    log.fatal('payments', 'Charge failed')

    expect(errorSpy).toHaveBeenCalledTimes(1)
    const [[output]] = errorSpy.mock.calls
    expect(output).toContain('"level":"fatal"')
    expect(output).toContain('"message":"Charge failed"')
  })

  it('emits fatal wide events through the drain and force-keeps them', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, drain, sampling: { rates: { error: 0 } } })

    log.fatal({ action: 'checkout.crash' })

    const event = defined(findEventViaDrain(drain, event => event.level === 'fatal'))
    expect(event.action).toBe('checkout.crash')
  })

  it('emits trace wide events when opted in via sampling.rates.trace', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, drain, sampling: { rates: { trace: 100 } } })

    log.trace({ action: 'cache.miss' })

    const event = defined(findEventViaDrain(drain, event => event.level === 'trace'))
    expect(event.action).toBe('cache.miss')
  })

  it('drops trace wide events by default', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, drain })

    log.trace({ action: 'cache.miss' })

    expect(drain).not.toHaveBeenCalled()
  })
})

describe('per-instance logger configuration', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('isolates per-instance drain without mutating global initLogger', async () => {
    const globalEvents: WideEvent[] = []
    const workerEvents: WideEvent[] = []
    const billingEvents: WideEvent[] = []

    initLogger({
      silent: true,
      env: { service: 'global-app', environment: 'test' },
      drain: ({ event }) => {
        globalEvents.push(event)
      },
    })

    const workerLog = createLogger(
      { jobId: 42 },
      {
        drain: ({ event }) => {
          workerEvents.push(event)
        },
        service: 'worker',
        environment: 'production',
        silent: true,
      },
    )
    const billingLog = createRequestLogger({
      method: 'POST',
      path: '/pay',
      drain: ({ event }) => {
        billingEvents.push(event)
      },
      service: 'billing',
      silent: true,
    })

    workerLog.emit()
    billingLog.emit()
    createLogger({ op: 'global' }).emit()
    await Promise.resolve()

    expect(workerEvents).toHaveLength(1)
    expect(workerEvents[0]?.service).toBe('worker')
    expect(workerEvents[0]?.environment).toBe('production')
    expect(workerEvents[0]?.jobId).toBe(42)

    expect(billingEvents).toHaveLength(1)
    expect(billingEvents[0]?.service).toBe('billing')
    expect(billingEvents[0]?.path).toBe('/pay')

    expect(globalEvents).toHaveLength(1)
    expect(globalEvents[0]?.op).toBe('global')
    expect(globalEvents[0]?.service).toBe('global-app')
  })

  it('applies the instance options to audit events', async () => {
    const globalEvents: WideEvent[] = []
    const ownEvents: WideEvent[] = []
    initLogger({
      pretty: false,
      env: { service: 'global-app', environment: 'test' },
      drain: ({ event }) => {
        globalEvents.push(event)
      },
      plugins: [
        { name: 'global', drain: ({ event }) => {
          globalEvents.push(event)
        } }
      ],
    })
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const log = createLogger({}, {
      drain: ({ event }) => {
        ownEvents.push(event)
      },
      service: 'worker',
      clock: () => 1_700_000_000_000,
      silent: true,
    })

    await log.audit({ action: 'invoice.refund', actor: { type: 'user', id: 'u1' } })

    expect(ownEvents).toHaveLength(1)
    expect(ownEvents[0]?.service).toBe('worker')
    expect(ownEvents[0]?.environment).toBe('test')
    expect(ownEvents[0]?.timestamp).toBe('2023-11-14T22:13:20.000Z')
    expect(globalEvents).toHaveLength(0)
    expect(info).not.toHaveBeenCalled()
  })

  it('keeps an audit in the global audit log when the logger clock is older than its retention', async () => {
    const auditLog = createAuditLog({ store: memoryAuditStore(), retention: '30d' })
    initLogger({ silent: true, drain: auditLog.drain })
    const log = createLogger({}, { clock: () => 1_700_000_000_000 })

    await log.audit({ action: 'invoice.refund', actor: { type: 'user', id: 'u1' }, tenantId: 't1' })
    await auditLog.prune()

    expect((await auditLog.list({ tenantId: 't1' })).records).toHaveLength(1)
  })

  it('does not generate a request id when logging is disabled', () => {
    initLogger({ enabled: false })
    const idGenerator = vi.fn(() => 'req-1')
    createRequestLogger({ idGenerator })
    createLogger({}, { idGenerator })
    expect(idGenerator).not.toHaveBeenCalled()
  })

  it.each(['warn', 'error', 'fatal', 'WARN'])('keeps error and fatal events when the instance minLevel is %s', (floor) => {
    initLogger({ silent: true })
    const options = { minLevel: floor as 'warn', drain: () => {} }

    const failed = createLogger({}, options)
    failed.error(new Error('boom'))
    expect(defined(failed.emit()).level).toBe('error')

    const crashed = createLogger({}, options)
    crashed.setLevel('fatal')
    expect(defined(crashed.emit()).level).toBe('fatal')
  })

  it('stamps every timestamp of the event from the instance clock', () => {
    initLogger({ silent: true })
    let nowMs = 1_700_000_000_000
    const logger = createLogger({}, { clock: () => nowMs, drain: () => {} })
    logger.info('started')
    nowMs += 250
    logger.warn('slow')
    nowMs += 250

    const event = defined(logger.emit())
    expect(event.requestLogs).toEqual([
      { level: 'info', message: 'started', timestamp: '2023-11-14T22:13:20.000Z' },
      { level: 'warn', message: 'slow', timestamp: '2023-11-14T22:13:20.250Z' },
    ])
    expect(event.timestamp).toBe('2023-11-14T22:13:20.500Z')
    expect(event.durationMs).toBe(500)
  })

  it('supports injectable clock, idGenerator, minLevel, sampling, and child()', () => {
    const captured: WideEvent[] = []
    const envEvents: WideEvent[] = []
    initLogger({
      silent: true,
      env: { service: 'global-svc', environment: 'production' },
      minLevel: 'trace',
      sampling: { rates: { info: 100, warn: 100 } },
    })

    const undefEnvLogger = createLogger(
      {},
      {
        env: { service: undefined },
        drain: ({ event: ev }) => {
          envEvents.push(ev)
        },
        silent: true,
      },
    )
    const envEvent = defined(undefEnvLogger.emit())
    expect(envEvent.service).toBe('global-svc')
    expect(envEvent.environment).toBe('production')
    expect(envEvents).toHaveLength(1)

    let nowMs = 1_700_000_000_000
    let seq = 0
    const logger = createRequestLogger({
      method: 'GET',
      path: '/items',
      drain: ({ event }) => {
        captured.push(event)
      },
      minLevel: 'warn',
      clock: () => nowMs,
      idGenerator: () => `req-${++seq}`,
      silent: true,
    })

    // Dropped because per-instance minLevel is 'warn' while default emit level is 'info'
    expect(logger.emit()).toBeNull()

    const keptLogger = createRequestLogger({
      method: 'GET',
      path: '/items',
      drain: ({ event }) => {
        captured.push(event)
      },
      minLevel: 'warn',
      clock: () => nowMs,
      idGenerator: () => `req-${++seq}`,
      silent: true,
    })
    nowMs += 250
    keptLogger.warn('degraded upstream')
    const event = defined(keptLogger.emit({ status: 500 }))
    expect(event).toBeDefined()
    expect(event.durationMs).toBe(250)

    const warnLogger = createLogger(
      { action: 'retry' },
      {
        drain: ({ event: ev }) => {
          captured.push(ev)
        },
        minLevel: 'warn',
        sampling: { rates: { warn: 0 } },
        clock: () => nowMs,
        idGenerator: () => `id-${++seq}`,
        silent: true,
      },
    )
    warnLogger.warn('slow query')
    expect(warnLogger.emit()).toBeNull()

    const keptWarnLogger = createLogger(
      { action: 'retry' },
      {
        drain: ({ event: ev }) => {
          captured.push(ev)
        },
        minLevel: 'warn',
        sampling: { rates: { warn: 100 } },
        clock: () => nowMs,
        idGenerator: () => `id-${++seq}`,
        silent: true,
      },
    )
    keptWarnLogger.warn('slow query')
    const warnEvent = defined(keptWarnLogger.emit())
    expect(warnEvent.requestId).toBe('id-4')
    expect(warnEvent.timestamp).toBe(new Date(1_700_000_000_250).toISOString())
    expect(warnEvent.durationMs).toBe(0)

    const timedLogger = createRequestLogger({
      method: 'POST',
      path: '/sync',
      clock: () => nowMs,
      idGenerator: () => `req-${++seq}`,
      silent: true,
    })
    nowMs += 125
    const timedEvent = defined(timedLogger.emit())
    expect(timedEvent.requestId).toBe('req-5')
    expect(timedEvent.durationMs).toBe(125)
    expect(timedEvent.duration).toBe('125ms')

    const reqExplicit = createRequestLogger({
      requestId: 'explicit-id',
      idGenerator: () => 'unused',
      silent: true,
    })
    expect(defined(reqExplicit.emit()).requestId).toBe('explicit-id')

    const childEvents: WideEvent[] = []
    const childLog = child(
      { module: 'billing' },
      {
        drain: ({ event: ev }) => {
          childEvents.push(ev)
        },
        silent: true,
      },
    )
    expect(defined(childLog.emit()).module).toBe('billing')
    expect(childEvents).toHaveLength(1)
  })
})
