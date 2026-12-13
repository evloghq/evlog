import { describe, expect, it } from 'vitest'
import { checkoutResponse, eventChanges, eventScenarios, eventValueTone, jsonLines, parseAnsi, prettyLines, type EventStep } from '../app/utils/events'
import { evlogMajor } from './content-version'

const ESC = '\u001B'

it.runIf(evlogMajor >= 3)('shows only the fields the checkout route sends to the customer', async () => {
  const { app } = await import('../scripts/scenarios/checkout/error')
  const response = await app.request('/api/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cartId: 'cart_42' }),
  })
  expect(response.status).toBe(402)
  expect(await response.json()).toEqual(checkoutResponse)
  expect(Object.keys(checkoutResponse)).toEqual(['message', 'why', 'fix'])
})

function step(pretty: string[], event: Record<string, unknown> = {}): EventStep {
  return { id: 'step', label: 'step', pretty, event }
}

function added(steps: EventStep[], index: number) {
  return prettyLines(steps, index).filter(line => line.added).map(line => line.spans.map(span => span.text).join(''))
}

describe('parseAnsi', () => {
  it('splits a line into spans that carry the colour in force', () => {
    expect(parseAnsi(`${ESC}[2m10:23:45${ESC}[0m ${ESC}[31mERROR${ESC}[0m done`)).toEqual([
      { text: '10:23:45', tone: 'dim', bold: false },
      { text: ' ', tone: 'plain', bold: false },
      { text: 'ERROR', tone: 'error', bold: false },
      { text: ' done', tone: 'plain', bold: false },
    ])
  })

  it('keeps bold across a colour change and drops it on reset', () => {
    expect(parseAnsi(`${ESC}[1m${ESC}[36muser${ESC}[0m: id`)).toEqual([
      { text: 'user', tone: 'key', bold: true },
      { text: ': id', tone: 'plain', bold: false },
    ])
  })

  it('leaves a colour it has no meaning for as the one before it', () => {
    expect(parseAnsi(`${ESC}[36ma${ESC}[35mb`).map(span => span.tone)).toEqual(['key', 'key'])
  })
})

describe('prettyLines', () => {
  const before = step(['INFO GET /cart 200', '  ├─ requestId: abc', '  └─ user: id=usr_1'])
  const after = step(['ERROR GET /cart 402', '  ├─ error: Declined', '  │Why: Card declined', '  ├─ requestId: abc', '  ├─ user: id=usr_1', '  └─ cart: items=3'])

  it('marks the lines a step put on the event', () => {
    expect(added([before, after], 1)).toEqual(['  ├─ error: Declined', '  │Why: Card declined', '  └─ cart: items=3'])
  })

  it('does not mark a line whose only change is its tree glyph', () => {
    expect(added([before, after], 1)).not.toContain('  ├─ user: id=usr_1')
  })

  it('never marks the request line, whose status changes on every error', () => {
    expect(prettyLines([before, after], 1)[0]!.added).toBe(false)
  })

  it('marks nothing on the first step', () => {
    expect(added([before, after], 0)).toEqual([])
  })

  it('files the lines under a field heading with that field', () => {
    expect(prettyLines([before, after], 1).map(line => line.field)).toEqual(['head', 'error', 'error', 'requestId', 'user', 'cart'])
  })

  it('connects every line of the checkout tree without replacing its selectable text', () => {
    const { steps } = eventScenarios.checkout!
    const lines = prettyLines(steps, 2)
    expect(lines.map(line => line.spans.find(span => span.branch)?.branch)).toEqual([undefined, 'fork', 'stem', 'stem', 'stem', 'fork', 'fork', 'end',])
    expect(lines.map(line => line.spans.map(span => span.text).join(''))).toEqual(
      steps[2]!.pretty.map(line => line.replace(/\u001B\[\d+m/g, '')),
    )
  })

  it('keeps two identical lines apart', () => {
    const keys = prettyLines([step(['head', '  │', '  │'])], 0).map(line => line.key)
    expect(new Set(keys).size).toBe(3)
  })
})

describe('jsonLines', () => {
  const steps = [
    step([], { path: '/cart', status: 200 }),
    step([], { path: '/cart', user: { id: 'usr_1' }, status: 402 }),
  ]

  function text(index: number) {
    return jsonLines(steps, index).map(line => line.spans.map(span => span.text).join(''))
  }

  it('prints the event as JSON a reader could paste', () => {
    expect(JSON.parse(text(1).join('\n'))).toEqual(steps[1]!.event)
  })

  it('keeps the exact JSON, including quoted keys, arrays and message punctuation', () => {
    const event = { 'user"id': { 'a: "b"': ['a,b', null, { what: '"key": true' }] }, tags: [], more: {} }
    const rows = jsonLines([step([], event)], 0)
    expect(rows.map(row => row.spans.map(span => span.text).join('')).join('\n')).toBe(JSON.stringify(event, null, 2))
  })

  it('uses the terminal colors for the same fields in JSON and Changes', () => {
    const spans = jsonLines(eventScenarios.checkout!.steps, 2).flatMap(line => line.spans)
    const tone = (value: string) => spans.find(span => span.text.trim() === value)?.tone
    expect(tone('"items"')).toBe('key')
    expect(tone('"Payment failed"')).toBe('error')
    expect(tone('"Card declined by issuer"')).toBe('plain')
    expect(tone('402')).toBe('error')
    expect(eventValueTone('status', '200')).toBe('ok')
    expect(eventValueTone('status', '402')).toBe('error')
    expect(eventValueTone('user.status', '402')).toBe('plain')
    expect(eventValueTone('error.fix', '"Try again"')).toBe('plain')
  })

  it('marks every row of a field the step added, and no field whose value changed', () => {
    const lines = jsonLines(steps, 1)
    expect(lines.filter(line => line.added).map(line => line.field)).toEqual(['user', 'user', 'user'])
  })

  it('marks nothing on the first step', () => {
    expect(jsonLines(steps, 0).some(line => line.added)).toBe(false)
  })
})

describe('eventChanges', () => {
  it('compares successive captured events without repeating the unchanged request', () => {
    const { steps } = eventScenarios.checkout!
    expect(eventChanges(steps, 1)).toEqual([
      { field: 'user.id', after: '"usr_123"' },
      { field: 'cart.items', after: '3' },
      { field: 'cart.total', after: '9999' },
    ])
    const error = eventChanges(steps, 2)
    expect(error).toContainEqual({ field: 'status', before: '200', after: '402' })
    expect(error).toContainEqual({ field: 'error.why', after: '"Card declined by issuer"' })
    expect(error.some(change => change.field.startsWith('cart.'))).toBe(false)
  })

  it('distinguishes additions, edits and removals, including null values and dotted keys', () => {
    const before = step([], { user: { id: null, plan: 'pro' }, 'user.id': 5, roles: ['owner'] })
    const after = step([], { user: { plan: 'free', trial: false }, 'user.id': 5, roles: [] })
    expect(eventChanges([before, after], 1)).toEqual([
      { field: 'user.id', before: 'null' },
      { field: 'user.plan', before: '"pro"', after: '"free"' },
      { field: 'roles', before: '["owner"]', after: '[]' },
      { field: 'user.trial', after: 'false' },
    ])
  })

  it('offers no comparison for an initial or dropped capture, or right after a drop', () => {
    const { steps } = eventScenarios.sampling!
    expect(steps.map((_, i) => eventChanges(steps, i))).toEqual([[], [], []])
  })
})

describe('a step that emitted nothing', () => {
  const dropped: EventStep = { id: 'dropped', label: 'dropped', pretty: [], event: null, dropped: 'Dropped by head sampling.' }
  const kept = step(['INFO POST /pay 200', '  └─ requestId: abc'], { path: '/pay' })

  it('has no lines in either view', () => {
    expect(prettyLines([kept, dropped], 1)).toEqual([])
    expect(jsonLines([kept, dropped], 1)).toEqual([])
  })

  it('makes every field of the event after it new', () => {
    expect(added([dropped, kept], 1)).toEqual(['  └─ requestId: abc'])
    expect(jsonLines([dropped, kept], 1).filter(line => line.added).map(line => line.field)).toEqual(['path'])
  })
})
