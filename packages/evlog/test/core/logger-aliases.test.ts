import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { child, createLogger, initLogger, log, withTag } from '../../src/logger'
import { defined } from '../helpers/defined'
import { createPipelineSpies, findEventViaDrain } from '../helpers/framework'

describe('child', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts a wide event from the bindings, like createLogger', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain })

    const log = child({ module: 'billing' })
    log.set({ invoiceId: 'inv_42' })
    log.emit()

    const event = defined(findEventViaDrain(drain, event => event.module === 'billing'))
    expect(event).toMatchObject({ module: 'billing', invoiceId: 'inv_42', level: 'info' })
  })

  it('accumulates until emit instead of printing each call', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain })

    const log = child({ module: 'billing' })
    log.info('invoice', 'created')
    log.set({ step: 'charge' })

    expect(drain).not.toHaveBeenCalled()
    log.emit()
    expect(drain).toHaveBeenCalledTimes(1)
  })

  it('returns the noop logger when logging is disabled, as createLogger does', () => {
    initLogger({ enabled: false })

    expect(child({ module: 'billing' })).toBe(createLogger())
  })
})

describe('withTag', () => {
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

  it('logs under the bound tag', () => {
    withTag('auth').info('User logged in')

    const [[output]] = infoSpy.mock.calls
    expect(output).toContain('"level":"info"')
    expect(output).toContain('"tag":"auth"')
    expect(output).toContain('"message":"User logged in"')
  })

  it('matches log.<level>(tag, message) output', () => {
    log.info('auth', 'user %s', 'ada')
    withTag('auth').info('user %s', 'ada')

    const [[fromLog], [fromTag]] = infoSpy.mock.calls
    expect(JSON.parse(String(fromTag))).toMatchObject({ tag: 'auth', message: 'user ada' })
    const { timestamp: _a, ...expected } = JSON.parse(String(fromLog))
    const { timestamp: _b, ...actual } = JSON.parse(String(fromTag))
    expect(actual).toEqual(expected)
  })

  it('keeps the tag when the message alone holds a specifier', () => {
    withTag('auth').info('user %s logged in', 'ada')

    const [[output]] = infoSpy.mock.calls
    expect(output).toContain('"tag":"auth"')
    expect(output).toContain('"message":"user ada logged in"')
  })

  it('emits each level', () => {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, redact: false, drain, sampling: { rates: { trace: 100, debug: 100 } } })

    const log = withTag('db')
    log.info('info')
    log.warn('warn')
    log.error('error')
    log.debug('debug')
    log.fatal('fatal')
    log.trace('trace')

    const levels = drain.mock.calls.map(([ctx]) => ctx.event.level)
    expect(levels).toEqual(['info', 'warn', 'error', 'debug', 'fatal', 'trace'])
    expect(drain.mock.calls.every(([ctx]) => ctx.event.tag === 'db')).toBe(true)
  })
})
