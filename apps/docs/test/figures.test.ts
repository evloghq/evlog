import { createRequestLogger, initLogger, shouldKeep } from 'evlog'
import { createDefaultEnrichers } from 'evlog/enrichers'
import { createMiddlewareLogger, redactEvent, resolveRedactConfig } from 'evlog/toolkit'
import { describe, expect, it, vi } from 'vitest'
import { readonly, ref } from 'vue'
import { createPipelineSpies } from '../../../packages/evlog/test/helpers/framework'
import { useFigureSteps } from '../app/composables/useFigure'
import { useTimedSequence } from '../app/composables/useTimedSequence'
import { enrichHeaders, headerExamples } from '../app/utils/headersDemo'
import { redactionFields, redactionPreview } from '../app/utils/redaction'
import { floorDecision, sampleBatch, sampleRates, samplingOption, tailDecisions, tailDefaults, tailOption } from '../app/utils/sampling'
import { evlogMajor } from './content-version'

it('holds the selected checkout step until the reader replays the figure', ({ onTestFinished }) => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('readonly', readonly)
  vi.stubGlobal('onMounted', vi.fn())
  vi.stubGlobal('onBeforeUnmount', vi.fn())
  vi.stubGlobal('useTimedSequence', useTimedSequence)
  vi.stubGlobal('requestAnimationFrame', (tick: FrameRequestCallback) => setTimeout(() => tick(performance.now()), 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)

  const figure = useFigureSteps(6)
  figure.replay()
  vi.advanceTimersByTime(figure.duration / 2)
  expect(figure.current.value).toBeGreaterThan(1)
  figure.inspect(1)
  vi.advanceTimersByTime(figure.duration)
  expect(figure.current.value).toBe(1)
  expect(figure.playing.value).toBe(false)
  expect(figure.finished.value).toBe(true)

  figure.replay()
  expect(figure.current.value).toBe(0)
  expect(figure.finished.value).toBe(false)
  vi.runAllTimers()
  expect(figure.current.value).toBe(5)
  expect(figure.finished.value).toBe(true)
})

it('compares the same draws against each rate, including the exact cutoff', ({ onTestFinished }) => {
  const draws = [0, 0.099, 0.1, 0.49, 0.999]
  const random = vi.spyOn(Math, 'random')
  onTestFinished(() => random.mockRestore())
  for (const info of [0, 10, 50, 100]) {
    const rates = { ...sampleRates, info }
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, drain, sampling: { rates } })
    const batch = sampleBatch(draws, info)
    expect(batch.map(event => event.draw)).toEqual(draws)
    expect(batch.map(event => event.minimum)).toEqual([1, 10, 11, 50, 100])
    for (const event of batch) {
      random.mockReturnValue(event.draw)
      expect(event.kept).toBe(createRequestLogger({}).emit() !== null)
    }
    expect(drain).toHaveBeenCalledTimes(batch.filter(event => event.kept).length)
    expect(samplingOption(rates)).toBe(`sampling: { rates: { info: ${info}, warn: 50, debug: 0, error: 100 } },`)
  }
})

it('keeps matching requests even when the rate drops to zero', () => {
  for (const [info, kept] of [[0, 3], [10, 4], [42, 4], [43, 5], [100, 6]] as const) {
    const rows = tailDecisions({ ...tailDefaults, info })
    expect(rows.filter(row => row.kept)).toHaveLength(kept)
  }
})

it('routes a payment through the first matching rule, then the rate if neither matches', () => {
  const settings = { ...tailDefaults, duration: 234, info: 50 }
  const payment = () => tailDecisions(settings).find(row => row.path === '/api/payments/charge')
  expect(payment()).toMatchObject({ rule: 'duration', kept: true })
  settings.duration++
  expect(payment()).toMatchObject({ rule: 'path', kept: true })
  settings.path = false
  expect(payment()).toMatchObject({ rule: undefined, kept: false, minimum: 51 })
  settings.info++
  expect(payment()).toMatchObject({ rule: undefined, kept: true })
})

it('copies only the enabled rules and routes the same requests as the copied option', ({ onTestFinished }) => {
  const random = vi.spyOn(Math, 'random')
  onTestFinished(() => random.mockRestore())
  for (const status of [true, false]) {
    for (const duration of [0, 100, 2300, 3000]) {
      for (const path of [true, false]) {
        const settings = { info: 10, status, duration, path }
        const keep = [
          ...(status ? [{ status: 400 }] : []),
          ...(duration ? [{ duration }] : []),
          ...(path ? [{ path: '/api/payments/**' }] : []),
        ]
        const option = tailOption(settings)
        expect(option.includes('status: 400')).toBe(status)
        expect(option.match(/duration: (\d+)/)?.[1]).toBe(duration ? String(duration) : undefined)
        expect(option.includes('/api/payments/**')).toBe(path)
        expect(option.includes('keep:')).toBe(keep.length > 0)
        const { drain } = createPipelineSpies()
        initLogger({ silent: true, drain, sampling: { rates: { info: settings.info }, keep } })
        const rows = tailDecisions(settings)
        for (const row of rows) {
          expect(Boolean(row.rule)).toBe(shouldKeep(row))
          random.mockReturnValue(row.draw)
          const log = createRequestLogger({ method: row.method, path: row.path })
          expect(row.kept).toBe(log.emit({ status: row.status, _durationMs: row.duration }) !== null)
        }
        expect(drain.mock.calls.map(([ctx]) => ctx.event.path)).toEqual(rows.filter(row => row.kept).map(row => row.path))
      }
    }
  }
})

it('checks the level before the keep rule for the same HTTP 500', () => {
  for (const minLevel of ['info', 'warn'] as const) {
    const { drain } = createPipelineSpies()
    initLogger({ silent: true, drain, sampling: { minLevel, keep: [{ status: 400 }] } })
    for (const call of ['none', 'warn', 'error'] as const) {
      const log = createRequestLogger({ method: 'POST', path: '/api/users' })
      if (call === 'warn') log.warn('Connection lost')
      if (call === 'error') log.error(new Error('Connection lost'))
      const event = log.emit({ status: 500 })
      const { level, kept } = floorDecision(call, minLevel)
      expect(kept).toBe(event !== null)
      if (event) expect(event.level).toBe(level)
    }
    expect(drain).toHaveBeenCalledTimes(minLevel === 'warn' ? 2 : 3)
  }
})

it('copies the fields that the four default enrichers add, including both trace IDs', async () => {
  const { event, fields } = enrichHeaders(headerExamples.Mobile)
  const expected = { timestamp: event.timestamp, level: event.level, service: event.service, environment: event.environment }
  await createDefaultEnrichers()({ event: expected, headers: headerExamples.Mobile })
  expect(event).toEqual({ ...expected, method: 'POST', path: '/api/checkout', status: 200 })
  expect(event.userAgent).toMatchObject({ browser: { name: 'Safari' }, os: { name: 'iOS' }, device: { type: 'mobile' } })
  expect(fields).toEqual({
    'x-vercel-ip-country': { key: 'geo.country', value: 'JP' },
    'user-agent': { key: 'userAgent.device.type', value: 'mobile' },
    'content-length': { key: 'requestSize.requestBytes', value: 384 },
    'traceparent': { key: 'traceContext.traceId', value: 'aeab8424d0b9f7a94b118326c756b3dd' },
  })
  expect(event.parentSpanId).toBe('55ce842089da5272')
})

it('keeps the request intact when an enricher is disabled, including the raw trace header', () => {
  const headers = { ...headerExamples.Mobile }
  const disabled = enrichHeaders(headers, new Set(['traceparent', 'x-vercel-ip-country']))
  expect(disabled.event).not.toHaveProperty('traceContext')
  expect(disabled.event).not.toHaveProperty('parentSpanId')
  expect(disabled.event).not.toHaveProperty('traceId')
  expect(disabled.event).not.toHaveProperty('geo')
  expect(disabled.fields['user-agent'].value).toBe('mobile')
  expect(headers).toEqual(headerExamples.Mobile)
  const restored = enrichHeaders(headers, new Set(['x-vercel-ip-country']))
  expect(restored.event.traceId).toBe('aeab8424d0b9f7a94b118326c756b3dd')
  expect(restored.event).not.toHaveProperty('geo')
})

it('omits only the country when its header is removed from an edited request', () => {
  const input = { ...headerExamples.Desktop, 'x-vercel-ip-country': 'DE', 'content-length': '42' }
  const { event: { geo, ...otherFields }, fields } = enrichHeaders(input)
  expect(geo?.country).toBe('DE')
  expect(fields['x-vercel-ip-country'].value).toBe('DE')
  const removed = enrichHeaders({ ...input, 'x-vercel-ip-country': '' })
  expect(removed.event).toStrictEqual(otherFields)
  expect(removed.fields['x-vercel-ip-country'].value).toBeUndefined()
  expect(removed.fields['content-length'].value).toBe(42)
})

it('distinguishes a zero-byte request, missing headers and an unparseable trace', () => {
  const { event, fields } = enrichHeaders({ ...headerExamples.Crawler, traceparent: 'bad' })
  expect(fields['content-length'].value).toBe(0)
  expect(event).not.toHaveProperty('geo')
  expect(event).not.toHaveProperty('traceId')
  expect(event.traceContext?.traceparent).toBe('bad')
  expect(fields.traceparent.value).toBeUndefined()
  const invalid = enrichHeaders({ ...headerExamples.Crawler, 'content-length': 'large' })
  expect(invalid.event).not.toHaveProperty('requestSize')
  expect(invalid.fields['content-length'].value).toBeUndefined()
})

describe.runIf(evlogMajor >= 3)('the Redaction figure', () => {
  it.each([
    { info: 100, late: false },
    { info: 100, late: true },
    { info: 0, late: true },
  ])('tracks the email through the request lifecycle with info=$info and late=$late', async ({ info, late }) => {
    const email = redactionFields.find(field => field.key === 'user.email')!
    const { drain, enrich } = createPipelineSpies()
    initLogger({ silent: true, drain, sampling: { rates: { info } } })
    const { logger, finish } = createMiddlewareLogger({
      method: 'POST',
      path: '/api/checkout',
      redact: true,
      enrich: enrich.mockImplementation(({ event }) => {
        if (late) event.user = { email: email.raw }
      }),
    })
    if (!late) logger.set({ user: { email: email.raw } })
    const event = await finish({ status: 200, durationMs: 234 })
    if (info === 0) {
      expect(event).toBeNull()
      expect(enrich).not.toHaveBeenCalled()
      expect(drain).not.toHaveBeenCalled()
    } else {
      expect(drain).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        event: expect.objectContaining({ user: { email: late ? email.raw : email.masked } }),
      }))
    }
  })

  it.each([
    { paths: [], option: 'redact: true,' },
    { paths: ['user.email', 'cart.total'], option: 'redact: { paths: [\'user.email\', \'cart.total\'] },' },
  ])('shows the result of $option', ({ paths, option }) => {
    const event: Record<string, Record<string, string>> = {}
    for (const field of redactionFields) {
      const [group, leaf] = field.key.split('.') as [string, string]
      event[group] = { ...event[group], [leaf]: field.raw }
    }

    const preview = redactionPreview(paths)
    expect(preview.option).toBe(option)
    const redacted = redactEvent(event, resolveRedactConfig(paths.length ? { paths } : true)!) as typeof event

    const printed = Object.fromEntries(redactionFields.map((field) => {
      const [group, leaf] = field.key.split('.') as [string, string]
      return [field.key, redacted[group]![leaf]]
    }))
    const shown = Object.fromEntries(preview.fields.map(field => [field.key, field.value]))
    expect(shown).toEqual(printed)
  })
})
