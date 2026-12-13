import { describe, expect, it } from 'vitest'
import { changedLineIndices, filenameMeta, matchCodeFields } from '../app/utils/codeLink'

describe('matchCodeFields', () => {
  it('links log.set() fields, createError() blocks, and route declarations to event keys', () => {
    const code = [
      'import { createError } from \'evlog\'',
      'app.post(\'/api/checkout\', async (c) => {',
      '  const log = c.get(\'log\')',
      '  log.set({ user: { id: cart.userId }, cart: { items: cart.items.length, total: cart.total } })',
      '  if (!charge.success) {',
      '    throw createError({',
      '      status: 402,',
      '      message: \'Payment failed\',',
      '      why: charge.declineReason,',
      '    })',
      '  }',
      '})',
    ]
    const fields = ['method', 'path', 'requestId', 'user', 'cart', 'error', 'status', 'durationMs', 'timestamp']
    const matched = matchCodeFields(code, fields)

    expect(matched[0]).toEqual([])
    expect(matched[1]).toEqual(['method', 'path', 'requestId'])
    expect(matched[3]).toEqual(['user', 'cart'])
    expect(matched[5]).toEqual(['error'])
    expect(matched[6]).toEqual(['error', 'status'])
    expect(matched[7]).toEqual(['error'])
    expect(matched[9]).toEqual(['error'])
    expect(matched[10]).toEqual([])
  })

  it('links multi-line log.audit() calls to the audit field', () => {
    const code = [
      'log.audit({',
      '  action: \'invoice.refund\',',
      '  outcome: \'success\',',
      '})',
    ]
    const matched = matchCodeFields(code, ['audit', 'requestId'])
    expect(matched).toEqual([['audit'], ['audit'], ['audit'], ['audit']])
  })

  it('ignores comment lines and skips internal envelope fields', () => {
    const code = [
      '// timestamp: set automatically',
      'const timestamp = Date.now()',
    ]
    expect(matchCodeFields(code, ['timestamp', 'duration', 'level'])).toEqual([[], []])
  })
})

describe('changedLineIndices', () => {
  it('identifies only lines in the next snippet that do not exist in the previous snippet', () => {
    const nuxt = [
      'export default defineEventHandler(async (event) => {',
      '  const log = useLogger(event)',
      '  const cart = await db.findCart(cartId)',
      '  log.set({ user: { id: cart.userId } })',
      '  return { ok: true }',
      '})',
    ]
    const hono = [
      'app.post(\'/api/checkout\', async (c) => {',
      '  const log = c.get(\'log\')',
      '  const cart = await db.findCart(cartId)',
      '  log.set({ user: { id: cart.userId } })',
      '  return c.json({ ok: true })',
      '})',
    ]
    expect(changedLineIndices(nuxt, hono)).toEqual([0, 1, 4])
  })

  it('returns an empty list when either snippet is empty', () => {
    expect(changedLineIndices([], ['a'])).toEqual([])
    expect(changedLineIndices(['a'], [])).toEqual([])
  })
})

describe('filenameMeta', () => {
  it('splits directory from basename and maps extensions to bundled icons', () => {
    expect(filenameMeta('server/api/checkout.post.ts')).toEqual({
      dir: 'server/api/',
      base: 'checkout.post.ts',
      icon: 'i-lucide-file-code-2',
    })
    expect(filenameMeta('evlog.config.json')).toEqual({
      dir: undefined,
      base: 'evlog.config.json',
      icon: 'i-lucide-braces',
    })
    expect(filenameMeta('Output')).toEqual({
      dir: undefined,
      base: 'Output',
      icon: 'i-lucide-terminal',
    })
  })
})
