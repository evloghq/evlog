import { describe, expect, it } from 'vitest'
import { collectTests, testFindings } from './tests.mjs'

const findingsOf = (text, file = 'a.test.ts') => testFindings(collectTests(text, file))
const kinds = findings => findings.map(f => `${f.kind}:${f.name ?? f.tests.map(t => t.name).join('|')}`)

describe('no-assertion', () => {
  it('flags a test that only calls code, and nothing that asserts in any supported way', () => {
    const findings = findingsOf(`
      it('only runs', () => { log.info({ a: 1 }) })
      it('expects', () => { expect(run()).toBe(1) })
      it('rejects', async () => { await expect(run()).rejects.toThrow('x') })
      it('uses a helper', () => { assertEnrichBeforeDrain(a, b) })
      it('uses a timing helper', () => { expectLinearTime(n => run(n)) })
      it('uses supertest', async () => { await request(app).get('/').expect(200) })
      it('checks types', () => { expectTypeOf(run).toBeFunction() })
      it.skip('skipped', () => { run() })
    `)
    expect(kinds(findings)).toEqual(['no-assertion:only runs'])
  })

  it('reads a test whose name and body carry braces inside strings', () => {
    const findings = findingsOf(`
      it('handles "{" in names', () => { const s = '}}}'; run(\`\${s}{\`) })
      it('after it', () => { expect(1).toBe(1) })
    `)
    expect(kinds(findings)).toEqual(['no-assertion:handles "{" in names'])
  })
})

describe('weak-assertions', () => {
  it('flags only tests whose every assertion would pass for nearly any value', () => {
    const findings = findingsOf(`
      it('weak', () => { expect(a).toBeDefined(); expect(b).not.toBeUndefined(); expect(c).toBeTruthy() })
      it('mixed', () => { expect(a).toBeDefined(); expect(a.id).toBe('x') })
      it('negated strong', () => { expect(a).not.toBe(b) })
      it('falsy check', () => { expect(a).toBeFalsy() })
    `)
    expect(kinds(findings)).toEqual(['weak-assertions:weak'])
  })
})

describe('duplicate-shape', () => {
  const body = (host, expected) => `{
    const event = createTestEvent()
    await sendToPostHog(event, { apiKey: 'phc_test', host: '${host}' })
    const [url] = fetchSpy.mock.calls[0]
    expect(url).toBe('${expected}')
  }`

  it('groups tests in one file that differ only in literals', () => {
    const findings = findingsOf(`
      it('custom host', async () => ${body('https://eu.i.posthog.com', 'https://eu.i.posthog.com/i/v1/logs')})
      it('self-hosted', async () => ${body('https://posthog.mycompany.com', 'https://posthog.mycompany.com/i/v1/logs')})
      it('other call', async () => ${body('a', 'b').replace('sendToPostHog', 'sendToAxiom')})
    `)
    expect(kinds(findings)).toEqual(['duplicate-shape:custom host|self-hosted'])
    expect(findings[0].tests.map(t => t.line)).toEqual([2, 8])
  })

  it('leaves it.each tables and tests in different files alone', () => {
    const each = `it.each([['a'], ['b']])('case %s', async (host) => ${body('x', 'y')})`
    expect(findingsOf(`${each}\n${each}`)).toEqual([])
    const tests = [
      ...collectTests(`it('one', async () => ${body('a', 'b')})`, 'a.test.ts'),
      ...collectTests(`it('two', async () => ${body('c', 'd')})`, 'b.test.ts'),
    ]
    expect(testFindings(tests)).toEqual([])
  })
})
