import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as toolkit from '../../src/shared/index'
import * as toolkitStorage from '../../src/shared/storage'

describe('evlog/toolkit barrel exports', () => {
  it('exports createMiddlewareLogger', () => {
    expect(toolkit.createMiddlewareLogger).toBeTypeOf('function')
  })

  it('exports extractSafeHeaders', () => {
    expect(toolkit.extractSafeHeaders).toBeTypeOf('function')
  })

  it('exports extractSafeNodeHeaders', () => {
    expect(toolkit.extractSafeNodeHeaders).toBeTypeOf('function')
  })

  it('exports createLoggerStorage (also available from evlog/toolkit/storage)', () => {
    expect(toolkit.createLoggerStorage).toBeTypeOf('function')
  })

  it('exports extractErrorStatus', () => {
    expect(toolkit.extractErrorStatus).toBeTypeOf('function')
  })

  it('exports shouldLog', () => {
    expect(toolkit.shouldLog).toBeTypeOf('function')
  })

  it('exports getServiceForPath', () => {
    expect(toolkit.getServiceForPath).toBeTypeOf('function')
  })

  it('exports fork helpers and runEnrichAndDrain', () => {
    expect(toolkit.attachForkToLogger).toBeTypeOf('function')
    expect(toolkit.forkBackgroundLogger).toBeTypeOf('function')
    expect(toolkit.runEnrichAndDrain).toBeTypeOf('function')
  })

  it('exports flushPendingDrains, bindNodeResponseLifecycle, chunking, and trace-context helpers', () => {
    expect(toolkit.flushPendingDrains).toBeTypeOf('function')
    expect(toolkit.bindNodeResponseLifecycle).toBeTypeOf('function')
    expect(toolkit.chunkSerialized).toBeTypeOf('function')
    expect(toolkit.utf8ByteLength).toBeTypeOf('function')
    expect(toolkit.toTraceContextId).toBeTypeOf('function')
    expect(toolkit.TRACE_ID_PATTERN).toBeInstanceOf(RegExp)
    expect(toolkit.SPAN_ID_PATTERN).toBeInstanceOf(RegExp)
  })
})

describe('evlog/toolkit/storage', () => {
  it('exports createLoggerStorage and enterWith scope helpers', () => {
    expect(toolkitStorage.createLoggerStorage).toBeTypeOf('function')
    expect(toolkitStorage.createSharedEnterWithStorage).toBeTypeOf('function')
    expect(toolkitStorage.bindAsyncLocalStorage).toBeTypeOf('function')
    expect(toolkitStorage.clearAsyncLocalStorage).toBeTypeOf('function')
    expect(toolkitStorage.patchAsyncLocalStorageEnterWith).toBeTypeOf('function')
    expect(toolkitStorage.supportsAsyncLocalStorageEnterWith).toBeTypeOf('function')
  })

  it('shares its storage with the deprecated toolkit barrel re-export', () => {
    expect(toolkit.createLoggerStorage('barrel test').storage).toBe(toolkitStorage.createLoggerStorage('barrel test').storage)
  })
})

describe('toTraceContextId', () => {
  it('normalizes valid trace and span ids to lowercase hex', () => {
    expect(toolkit.toTraceContextId('4BF92F3577B34DA6A3CE929D0E0E4736', toolkit.TRACE_ID_PATTERN)).toBe('4bf92f3577b34da6a3ce929d0e0e4736')
    expect(toolkit.toTraceContextId('00F067AA0BA902B7', toolkit.SPAN_ID_PATTERN)).toBe('00f067aa0ba902b7')
  })

  it('rejects malformed, non-string, and all-zero ids', () => {
    expect(toolkit.toTraceContextId('0'.repeat(32), toolkit.TRACE_ID_PATTERN)).toBeUndefined()
    expect(toolkit.toTraceContextId('0'.repeat(16), toolkit.SPAN_ID_PATTERN)).toBeUndefined()
    expect(toolkit.toTraceContextId('not-a-trace-id', toolkit.TRACE_ID_PATTERN)).toBeUndefined()
    expect(toolkit.toTraceContextId(12345, toolkit.SPAN_ID_PATTERN)).toBeUndefined()
    expect(toolkit.toTraceContextId(undefined, toolkit.TRACE_ID_PATTERN)).toBeUndefined()
  })
})

describe('extractErrorStatus', () => {
  it('extracts status field', () => {
    expect(toolkit.extractErrorStatus({ status: 404 })).toBe(404)
  })

  it('extracts statusCode field', () => {
    expect(toolkit.extractErrorStatus({ statusCode: 502 })).toBe(502)
  })

  it('prefers status over statusCode', () => {
    expect(toolkit.extractErrorStatus({ status: 400, statusCode: 502 })).toBe(400)
  })

  it('defaults to 500 for unknown errors', () => {
    expect(toolkit.extractErrorStatus(new Error('fail'))).toBe(500)
    expect(toolkit.extractErrorStatus(null)).toBe(500)
    expect(toolkit.extractErrorStatus(undefined)).toBe(500)
  })

  it('defaults to 500 for non-numeric status', () => {
    expect(toolkit.extractErrorStatus({ status: 'bad' })).toBe(500)
    expect(toolkit.extractErrorStatus({ status: NaN })).toBe(500)
    expect(toolkit.extractErrorStatus({ statusCode: Infinity })).toBe(500)
    expect(toolkit.extractErrorStatus({ status: Symbol('bad') })).toBe(500)
    expect(toolkit.extractErrorStatus({ status: Object.create(null) })).toBe(500)
  })

  it('coerces string numbers', () => {
    expect(toolkit.extractErrorStatus({ status: '404' })).toBe(404)
  })
})

const distDir = join(dirname(fileURLToPath(import.meta.url)), '../../dist')

describe.skipIf(!existsSync(join(distDir, 'toolkit/storage.mjs')))(
  'toolkit/storage dist entry',
  () => {
    it('ships createLoggerStorage with node:async_hooks on the dedicated entry', () => {
      const source = readFileSync(join(distDir, 'toolkit/storage.mjs'), 'utf8')
      expect(source).toMatch(/node:async_hooks/)
      expect(source).toMatch(/createLoggerStorage/)
    })
  },
)
