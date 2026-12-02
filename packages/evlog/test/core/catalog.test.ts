import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import {
  defineAuditCatalog,
  defineError,
  defineErrorCatalog,
  findErrorDefinition,
  formatError,
  listErrorDefinitions,
  toErrorReference,
} from '../../src/catalog'
import { EvlogError, createError } from '../../src/error'
import { parseError } from '../../src/runtime/utils/parseError'
import { createErrorSerializer } from '../../src/shared/serialize-error'

describe('defineError', () => {
  it('produces a factory that builds an EvlogError with all defaults applied', () => {
    const paymentDeclined = defineError('billing.PAYMENT_DECLINED', {
      status: 402,
      message: 'Card declined',
      why: 'Issuer declined the charge',
      fix: 'Try another card',
      link: 'https://docs.example.com/payments',
    })

    const err = paymentDeclined()

    expect(err).toBeInstanceOf(EvlogError)
    expect(err.code).toBe('billing.PAYMENT_DECLINED')
    expect(err.status).toBe(402)
    expect(err.message).toBe('Card declined')
    expect(err.why).toBe('Issuer declined the charge')
    expect(err.fix).toBe('Try another card')
    expect(err.link).toBe('https://docs.example.com/payments')
  })

  it('exposes static metadata on the factory itself', () => {
    const notFound = defineError('user.NOT_FOUND', {
      status: 404,
      message: 'User not found',
      tags: ['user', 'not-found'] as const,
    })

    expect(notFound.code).toBe('user.NOT_FOUND')
    expect(notFound.status).toBe(404)
    expect(notFound.message).toBe('User not found')
    expect(notFound.tags).toEqual(['user', 'not-found'])
  })

  it('leaves status unset when not provided', () => {
    const whatever = defineError('app.WHATEVER', { message: 'Boom' })
    expect(whatever().status).toBeUndefined()
    expect(whatever.status).toBeUndefined()
    expect(whatever().toJSON()).not.toHaveProperty('status')
  })

  it('accepts call-site overrides for every overridable field', () => {
    const base = defineError('app.BASE', {
      status: 400,
      message: 'Base',
      why: 'default why',
      fix: 'default fix',
      link: 'default-link',
    })

    const cause = new Error('underlying')
    const err = base({
      message: 'Overridden message',
      status: 422,
      why: 'overridden why',
      fix: 'overridden fix',
      link: 'overridden-link',
      cause,
      internal: { ref: 'x' },
    })

    expect(err.code).toBe('app.BASE')
    expect(err.message).toBe('Overridden message')
    expect(err.status).toBe(422)
    expect(err.why).toBe('overridden why')
    expect(err.fix).toBe('overridden fix')
    expect(err.link).toBe('overridden-link')
    expect(err.cause).toBe(cause)
    expect(err.internal).toEqual({ ref: 'x' })
  })

  it('shallow-merges call-site `internal` over catalog defaults (call-site wins)', () => {
    const withDefaults = defineError('app.X', {
      message: 'x',
      internal: { category: 'gateway', shared: 'default' },
    })

    const err = withDefaults({ internal: { ref: 'r-1', shared: 'overridden' } })

    expect(err.internal).toEqual({
      category: 'gateway',
      ref: 'r-1',
      shared: 'overridden',
    })
  })

  it('templated message: invokes the function with required typed params', () => {
    const insufficientFunds = defineError('billing.INSUFFICIENT_FUNDS', {
      status: 402,
      message: ({ available, required }: { available: number, required: number }) =>
        `Insufficient funds: $${available}/$${required}`,
    })

    const err = insufficientFunds({ available: 5, required: 100 })

    expect(err.message).toBe('Insufficient funds: $5/$100')
    expect(err.status).toBe(402)
  })

  it('templated message: respects message override even when params provided', () => {
    const tpl = defineError('app.TPL', {
      message: ({ name }: { name: string }) => `Hello ${name}`,
    })

    const err = tpl({ name: 'world', message: 'Forced message' })
    expect(err.message).toBe('Forced message')
  })

  it('preserves the literal `code` type on the factory metadata', () => {
    const foo = defineError('app.FOO', { message: 'foo' })
    expectTypeOf(foo.code).toEqualTypeOf<'app.FOO'>()
  })
})

describe('defineErrorCatalog', () => {
  const billingErrors = defineErrorCatalog('billing', {
    PAYMENT_DECLINED: {
      status: 402,
      message: 'Card declined',
      why: 'Issuer declined the charge',
      fix: 'Try another card',
    },
    INSUFFICIENT_FUNDS: {
      status: 402,
      message: ({ available, required }: { available: number, required: number }) =>
        `Insufficient funds: $${available}/$${required}`,
    },
    CART_EMPTY: {
      status: 400,
      message: 'Cart is empty',
    },
  })

  it('derives the wire `code` as `${prefix}.${KEY}` for every entry', () => {
    expect(billingErrors.PAYMENT_DECLINED.code).toBe('billing.PAYMENT_DECLINED')
    expect(billingErrors.INSUFFICIENT_FUNDS.code).toBe('billing.INSUFFICIENT_FUNDS')
    expect(billingErrors.CART_EMPTY.code).toBe('billing.CART_EMPTY')
  })

  it('throws an EvlogError carrying the prefixed code when invoked', () => {
    const err = billingErrors.PAYMENT_DECLINED()
    expect(err).toBeInstanceOf(EvlogError)
    expect(err.code).toBe('billing.PAYMENT_DECLINED')
    expect(err.status).toBe(402)
    expect(err.why).toBe('Issuer declined the charge')
    expect(err.fix).toBe('Try another card')
  })

  it('supports templated messages with typed params on catalog entries', () => {
    const err = billingErrors.INSUFFICIENT_FUNDS({ available: 5, required: 100 })
    expect(err.message).toBe('Insufficient funds: $5/$100')
  })

  it('exposes _prefix and _codes as readonly metadata (non-enumerable)', () => {
    expect(billingErrors._prefix).toBe('billing')
    expect(billingErrors._codes).toEqual([
      'billing.PAYMENT_DECLINED',
      'billing.INSUFFICIENT_FUNDS',
      'billing.CART_EMPTY',
    ])

    const enumerable = Object.keys(billingErrors)
    expect(enumerable).toEqual(['PAYMENT_DECLINED', 'INSUFFICIENT_FUNDS', 'CART_EMPTY'])
    expect(enumerable).not.toContain('_prefix')
    expect(enumerable).not.toContain('_codes')
  })

  it('preserves literal codes in the factory type via `const` generics', () => {
    expectTypeOf(billingErrors.PAYMENT_DECLINED.code).toEqualTypeOf<'billing.PAYMENT_DECLINED'>()
    expectTypeOf(billingErrors.INSUFFICIENT_FUNDS.code).toEqualTypeOf<'billing.INSUFFICIENT_FUNDS'>()
    expectTypeOf(billingErrors._prefix).toEqualTypeOf<'billing'>()
  })

  it('supports prefixes with dots for hierarchical namespacing', () => {
    const billingPaymentErrors = defineErrorCatalog('billing.payment', {
      DECLINED: { status: 402, message: 'Card declined' },
      EXPIRED: { status: 402, message: 'Card expired' },
    })

    expect(billingPaymentErrors.DECLINED.code).toBe('billing.payment.DECLINED')
    expect(billingPaymentErrors._codes).toEqual(['billing.payment.DECLINED', 'billing.payment.EXPIRED'])
    expectTypeOf(billingPaymentErrors.DECLINED.code).toEqualTypeOf<'billing.payment.DECLINED'>()
  })
})

describe('defineAuditCatalog', () => {
  const billingAudit = defineAuditCatalog('billing', {
    INVOICE_REFUND: {
      target: 'invoice',
      severity: 'high',
      requiresChanges: true,
      description: 'Refund an invoice to the customer',
      redactPaths: ['cardNumber'],
    },
    INVOICE_CREATE: { target: 'invoice' },
    SUBSCRIPTION_CANCEL: { target: 'subscription' },
    PASSWORD_CHANGE: {},
  })

  it('produces factories that prefix the `action` and inject the `target.type`', () => {
    const input = billingAudit.INVOICE_REFUND({
      actor: { type: 'user', id: 'u1' },
      target: { id: 'inv_889' },
    })

    expect(input.action).toBe('billing.INVOICE_REFUND')
    expect(input.actor).toEqual({ type: 'user', id: 'u1' })
    expect(input.target).toEqual({ id: 'inv_889', type: 'invoice' })
  })

  it('exposes static action and target on the factory itself', () => {
    expect(billingAudit.INVOICE_REFUND.action).toBe('billing.INVOICE_REFUND')
    expect(billingAudit.INVOICE_REFUND.target).toBe('invoice')
    expect(billingAudit.INVOICE_REFUND.severity).toBe('high')
    expect(billingAudit.INVOICE_REFUND.requiresChanges).toBe(true)
    expect(billingAudit.INVOICE_REFUND.description).toBe('Refund an invoice to the customer')
    expect(billingAudit.INVOICE_REFUND.redactPaths).toEqual(['cardNumber'])
    expect(billingAudit.PASSWORD_CHANGE.action).toBe('billing.PASSWORD_CHANGE')
    expect(billingAudit.PASSWORD_CHANGE.target).toBeUndefined()
  })

  it('exposes _prefix and _actions readonly metadata', () => {
    expect(billingAudit._prefix).toBe('billing')
    expect(billingAudit._actions).toEqual([
      'billing.INVOICE_REFUND',
      'billing.INVOICE_CREATE',
      'billing.SUBSCRIPTION_CANCEL',
      'billing.PASSWORD_CHANGE',
    ])
  })

  it('preserves literal action types in the factory metadata', () => {
    expectTypeOf(billingAudit.INVOICE_REFUND.action).toEqualTypeOf<'billing.INVOICE_REFUND'>()
    expectTypeOf(billingAudit.SUBSCRIPTION_CANCEL.action).toEqualTypeOf<'billing.SUBSCRIPTION_CANCEL'>()
    expectTypeOf(billingAudit._prefix).toEqualTypeOf<'billing'>()
  })

  it('passes through other audit fields untouched', () => {
    const input = billingAudit.INVOICE_REFUND({
      actor: { type: 'user', id: 'u1' },
      target: { id: 'inv_889' },
      outcome: 'success',
      reason: 'duplicate',
      causationId: 'corr-1',
    })

    expect(input.outcome).toBe('success')
    expect(input.reason).toBe('duplicate')
    expect(input.causationId).toBe('corr-1')
  })
})

describe('catalogs in a library', () => {
  const mcpErrors = defineErrorCatalog('mcp', {
    INSUFFICIENT_SCOPE: {
      status: 403,
      meta: { jsonrpc: -32003 },
      message: ({ missing }: { missing: string[] }) => `Requires ${missing.join(', ')}`,
      why: 'The token lacks a scope',
      fix: 'Grant the scope',
      data: { kind: 'scope' },
    },
    OUTPUT_SCHEMA_MISMATCH: {
      status: 500,
      meta: { jsonrpc: -32603 },
      message: 'Bad output',
      link: 'https://example.com/own-link',
    },
  }, { link: ({ key }) => `https://example.com/errors#${key.toLowerCase()}` })

  it('merges entry data under call-site data and sends it to the client', () => {
    const err = mcpErrors.INSUFFICIENT_SCOPE({ missing: ['admin'], data: { missingScopes: ['admin'], kind: 'override' } })

    expect(err.payload).toEqual({ kind: 'override', missingScopes: ['admin'] })
    expect(err.toJSON().data).toEqual({
      kind: 'override',
      missingScopes: ['admin'],
      code: 'mcp.INSUFFICIENT_SCOPE',
      why: 'The token lacks a scope',
      fix: 'Grant the scope',
      link: 'https://example.com/errors#insufficient_scope',
    })
    expect(parseError(err).data).toMatchObject({ missingScopes: ['admin'] })
  })

  it('keeps meta on the definition, out of the response and the logs', () => {
    const err = mcpErrors.INSUFFICIENT_SCOPE({ missing: ['admin'] })

    expect(mcpErrors.INSUFFICIENT_SCOPE.meta).toEqual({ jsonrpc: -32003 })
    expect(err.definition.meta.jsonrpc).toBe(-32003)
    expectTypeOf(err.definition.meta.jsonrpc).toEqualTypeOf<-32003>()
    expect(JSON.stringify(err)).not.toContain('32003')
    expect(JSON.stringify(createErrorSerializer().serializeError(err))).not.toContain('32003')
  })

  it('derives link from the catalog option unless the entry sets its own', () => {
    expect(mcpErrors.INSUFFICIENT_SCOPE.link).toBe('https://example.com/errors#insufficient_scope')
    expect(mcpErrors.OUTPUT_SCHEMA_MISMATCH().link).toBe('https://example.com/own-link')
    expect(defineErrorCatalog('x', { A: { message: 'a' } }, { link: 'https://example.com/x' }).A().link).toBe('https://example.com/x')
  })

  it('matches only errors its own factory built', () => {
    const err = mcpErrors.INSUFFICIENT_SCOPE({ missing: ['admin'] })
    const sameCode = createError({ code: 'mcp.INSUFFICIENT_SCOPE', message: 'hand-made' })
    const otherCatalog = defineErrorCatalog('other', { DECLINED: { message: 'declined' } }).DECLINED()

    expect(mcpErrors.INSUFFICIENT_SCOPE.is(err)).toBe(true)
    expect(mcpErrors.OUTPUT_SCHEMA_MISMATCH.is(err)).toBe(false)
    expect(mcpErrors.INSUFFICIENT_SCOPE.is(sameCode)).toBe(false)
    expect(mcpErrors.is(err)).toBe(true)
    expect(mcpErrors.is(otherCatalog)).toBe(false)
    expect(mcpErrors.is(new Error('plain'))).toBe(false)
    expect(mcpErrors.is(null)).toBe(false)
  })

  it('narrows a caught error to the union of the catalog entries', () => {
    const caught: unknown = mcpErrors.OUTPUT_SCHEMA_MISMATCH()
    if (!mcpErrors.is(caught)) throw new Error('expected a catalog error')
    expectTypeOf(caught.code).toEqualTypeOf<'mcp.INSUFFICIENT_SCOPE' | 'mcp.OUTPUT_SCHEMA_MISMATCH'>()
    expect(caught.definition.meta.jsonrpc).toBe(-32603)
  })

  it('passes call-site data to a templated message as well as the payload', () => {
    const missing = defineError('app.MISSING', {
      message: ({ data }: { data: { id: string } }) => `Missing ${data.id}`,
    })
    const err = missing({ data: { id: '42' } })

    expect(err.message).toBe('Missing 42')
    expect(err.payload).toEqual({ id: '42' })
  })

  it('refuses entry keys that would shadow the catalog metadata', () => {
    expect(() => defineErrorCatalog('reserved', { is: { message: 'x' } })).toThrow('"is" is reserved')
    expect(() => defineErrorCatalog('reserved', { _codes: { message: 'x' } })).toThrow('"_codes" is reserved')
  })

  it('does not add the definition to enumerable keys', () => {
    expect(Object.keys(mcpErrors.INSUFFICIENT_SCOPE({ missing: ['a'] }))).not.toContain('definition')
    expect(Object.keys(mcpErrors)).toEqual(['INSUFFICIENT_SCOPE', 'OUTPUT_SCHEMA_MISMATCH'])
  })
})

describe('error registry', () => {
  it('finds catalog entries and standalone factories by code', () => {
    const ledger = defineErrorCatalog('registry-ledger', { LOCKED: { status: 423, message: 'Locked' } })
    const standalone = defineError('registry-ledger-standalone.GONE', { status: 410, message: 'Gone' })

    expect(findErrorDefinition('registry-ledger.LOCKED')).toBe(ledger.LOCKED)
    expect(findErrorDefinition('registry-ledger-standalone.GONE')).toBe(standalone)
    expect(findErrorDefinition('registry-ledger.MISSING')).toBeUndefined()
    expect(listErrorDefinitions()).toEqual(expect.arrayContaining([ledger.LOCKED, standalone]))
  })

  it('replaces a catalog evaluated again with the same keys, without a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    defineErrorCatalog('registry-reload', { A: { message: 'first' } })
    const reloaded = defineErrorCatalog('registry-reload', { A: { message: 'second' } })

    expect(findErrorDefinition('registry-reload.A')).toBe(reloaded.A)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('warns when another key set claims a registered prefix, and drops the codes it replaced', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    defineErrorCatalog('registry-clash', { A: { message: 'a' }, B: { message: 'b' } })
    const second = defineErrorCatalog('registry-clash', { A: { message: 'other a' }, C: { message: 'c' } })

    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]![0]).toContain('"registry-clash"')
    expect(findErrorDefinition('registry-clash.B')).toBeUndefined()
    expect(findErrorDefinition('registry-clash.C')).toBe(second.C)
    warn.mockRestore()
  })

  it('serializes definitions without meta, data, internal or templated messages', () => {
    const reference = defineErrorCatalog('registry-ref', {
      FIXED: { status: 400, message: 'Fixed', why: 'w', fix: 'f', tags: ['t'], meta: { exit: 2 }, data: { d: 1 }, internal: { i: 1 } },
      TEMPLATED: { message: ({ id }: { id: string }) => `No ${id}` },
    }, { link: 'https://example.com/ref' })

    expect(JSON.parse(JSON.stringify(toErrorReference([reference.FIXED, reference.TEMPLATED])))).toEqual([
      { code: 'registry-ref.FIXED', status: 400, message: 'Fixed', why: 'w', fix: 'f', link: 'https://example.com/ref', tags: ['t'] },
      { code: 'registry-ref.TEMPLATED', link: 'https://example.com/ref' },
    ])
    expect(toErrorReference().map(entry => entry.code)).toContain('registry-ref.FIXED')
  })
})

describe('formatError', () => {
  it('renders status, code, message and guidance as plain text', () => {
    const err = defineError('billing.PAYMENT_DECLINED', {
      status: 402,
      message: 'Card declined',
      why: 'The issuer declined the charge',
      fix: 'Ask for another card',
      link: 'https://example.com/payments',
      internal: { secret: 'never' },
    })({ data: { chargeId: 'ch_1' } })

    expect(formatError(err)).toBe([
      '[402] billing.PAYMENT_DECLINED: Card declined',
      'Why: The issuer declined the charge',
      'Fix: Ask for another card',
      'More info: https://example.com/payments',
    ].join('\n'))
  })

  it('reads h3-style errors and plain values', () => {
    const h3Like = Object.assign(new Error('Not found'), { statusCode: 404 })
    expect(formatError(h3Like)).toBe('[404] Not found')
    expect(formatError(new Error('plain'))).toBe('plain')
    expect(formatError('a string')).toBe('a string')
  })
})

describe('createError + catalog typing', () => {
  // With no `declare module 'evlog'` augmentation in this test scope,
  // `ErrorCode` resolves to `never` and `ErrorOptions.code` accepts any
  // string (no breaking change to existing call sites).
  it('still accepts arbitrary string codes from raw createError', async () => {
    const { createError } = await import('../../src/error')
    const err = createError({ code: 'ad.hoc.code', message: 'x' })
    expect(err.code).toBe('ad.hoc.code')
  })

  it('catalog factory codes are interchangeable with createError-style strings', () => {
    const factory = defineError('app.SAMPLE', { message: 'sample' })
    const fromFactory = factory()
    expect(fromFactory.code).toBe('app.SAMPLE')

    // The catalog's code metadata is the same wire string a parseError consumer would compare to:
    expect(fromFactory.code).toBe(factory.code)
  })
})
