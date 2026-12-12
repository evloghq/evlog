import { afterEach, describe, expect, it, vi } from 'vitest'
import { createIIIDrain } from '../../src/iii/index'
import { makeContext, makeWideEvent } from '../helpers/events'

// No worker is registered in this file, so neither build of `@iii-dev/helpers` has a logger.
describe('createIIIDrain in opentelemetry mode without an OpenTelemetry logger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const drain = createIIIDrain({ call: () => Promise.reject(new Error('the opentelemetry route never calls the client')) }, { mode: 'opentelemetry' })

    await drain(makeContext(makeWideEvent()))
    await drain(makeContext(makeWideEvent()))

    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('[evlog/iii] No OpenTelemetry logger')
    expect(error).not.toHaveBeenCalled()
  })
})
