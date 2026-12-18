import { describe, expect, it } from 'vitest'
import { fingerprint } from './fingerprint.mjs'

const source = `
const DEFAULT = 60 * 1000;

export function updateRateLimits(limits, { statusCode, headers }) {
  const updated = { ...limits };
  if (statusCode === 429) updated.all = DEFAULT;
  return updated;
}

export class LogsApiRequestFactory {
  public async submitLog(body, contentType) { return send(body, contentType) }
  public async listLogs() { return [] }
}
`

describe('fingerprint', () => {
  it('keeps a declaration hash when upstream only reformats it or edits its comments', () => {
    const reformatted = source.replace(
      'export function updateRateLimits(limits, { statusCode, headers }) {',
      '/** Updates limits. */\nexport function updateRateLimits(\n  limits,\n  { statusCode, headers },\n) {\n  // copied\n',
    )
    expect(fingerprint(reformatted, 'a.ts', { symbol: 'updateRateLimits' }).hash)
      .toBe(fingerprint(source, 'a.ts', { symbol: 'updateRateLimits' }).hash)
  })

  it('changes a declaration hash when its code changes, and ignores changes elsewhere in the file', () => {
    const before = fingerprint(source, 'a.ts', { symbol: 'updateRateLimits' }).hash
    expect(fingerprint(source.replace('=== 429', '>= 429'), 'a.ts', { symbol: 'updateRateLimits' }).hash).not.toBe(before)
    expect(fingerprint(source.replace('return []', 'return [1]'), 'a.ts', { symbol: 'updateRateLimits' }).hash).toBe(before)
  })

  it('changes the hash for edits a token stream hides: regex bodies, statement-ending newlines, array holes', () => {
    const changed = (a, b) => fingerprint(a, 'a.ts', { symbol: 'f' }).hash !== fingerprint(b, 'a.ts', { symbol: 'f' }).hash
    expect(changed('export function f() { return /a b/.test(x) }', 'export function f() { return /a  b/.test(x) }')).toBe(true)
    expect(changed('export function f() { return 1 }', 'export function f() { return\n1 }')).toBe(true)
    expect(changed('export const f = [,]', 'export const f = []')).toBe(true)
    expect(changed('export const f = [a,]', 'export const f = [a]')).toBe(false)
  })

  it('hashes every overload and the implementation together', () => {
    const overloaded = 'export function f(x: number): number\nexport function f(x) { return x + 1 }'
    const before = fingerprint(overloaded, 'a.ts', { symbol: 'f' }).hash
    expect(fingerprint(overloaded.replace('x + 1', 'x + 2'), 'a.ts', { symbol: 'f' }).hash).not.toBe(before)
    expect(fingerprint('export declare function f(x: number): number\nexport declare function f(x: string): string', 'a.d.ts', { symbol: 'f' }).found).toBe(true)
  })

  it('keeps a declaration\'s own leading comments in its text, not the comment trailing the previous member', () => {
    const cls = 'export class C {\n  a = 1 // at most 100\n  /** at most 200 */\n  b = 2\n}'
    expect(fingerprint(cls, 'a.ts', { symbol: 'C.b' }).text).toBe('/** at most 200 */\n  b = 2')
    expect(fingerprint('/** first */\nexport const f = 1', 'a.ts', { symbol: 'f' }).text).toBe('/** first */\nexport const f = 1')
  })

  it('finds class members and top-level constants', () => {
    const member = fingerprint(source, 'a.ts', { symbol: 'LogsApiRequestFactory.submitLog' })
    expect(member.text).toBe('public async submitLog(body, contentType) { return send(body, contentType) }')
    expect(fingerprint(source, 'a.ts', { symbol: 'DEFAULT' }).text).toBe('const DEFAULT = 60 * 1000;')
  })

  it('reports a declaration or pointer that does not exist as not found', () => {
    expect(fingerprint(source, 'a.ts', { symbol: 'removed' }).found).toBe(false)
    expect(fingerprint(source, 'a.ts', { symbol: 'LogsApiRequestFactory.removed' }).found).toBe(false)
    expect(fingerprint('paths: {}\n', 'a.yaml', { pointer: '/paths/~1api~1v2~1logs' }).found).toBe(false)
  })

  it('narrows a YAML spec to one JSON pointer, resolving aliases and escaped slashes', () => {
    const spec = `
limits: &limits
  maxEntries: 1000
paths:
  /api/v2/logs:
    post: { limits: *limits }
  /api/v2/other:
    get: { changed: 1 }
`
    const pointer = '/paths/~1api~1v2~1logs/post'
    const result = fingerprint(spec, 'a.yaml', { pointer })
    expect(result.text).toBe('{"limits":{"maxEntries":1000}}')
    expect(fingerprint(spec.replace('changed: 1', 'changed: 2'), 'a.yaml', { pointer }).hash).toBe(result.hash)
  })
})
