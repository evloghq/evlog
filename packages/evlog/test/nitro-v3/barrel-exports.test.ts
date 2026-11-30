import { H3Event } from 'nitro/h3'
import { describe, expect, it } from 'vitest'
import { createRequestLogger } from '../../src/logger'
import {
  EvlogError,
  createError,
  createEvlogError,
  evlogErrorHandler,
  getLogger,
  parseError,
  useLogger,
} from '../../src/nitro-v3/index'

describe('evlog/nitro/v3 barrel', () => {
  it('exports structured error helpers alongside Nitro integration', () => {
    expect(typeof createError).toBe('function')
    expect(createEvlogError).toBe(createError)
    expect(typeof parseError).toBe('function')
    expect(EvlogError).toBeDefined()
    expect(typeof useLogger).toBe('function')
    expect(typeof evlogErrorHandler).toBe('function')
  })

  it('getLogger reads the request context without throwing', () => {
    const log = createRequestLogger({ method: 'POST', path: '/mcp' })

    expect(getLogger(new H3Event(new Request('http://localhost/mcp'), { log }))).toBe(log)
    expect(getLogger(new H3Event(new Request('http://localhost/mcp')))).toBeUndefined()
  })
})
