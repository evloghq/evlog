import checkout from '../data/events/checkout.json'

export interface EventStep {
  id: string
  /** What the reader added to get here, such as `log.set()`. */
  label: string
  /** Terminal output of this step, one entry per line, with the ANSI codes evlog wrote. */
  pretty: string[]
  /** `null` when evlog emitted nothing, with `dropped` saying why. */
  event: Record<string, unknown> | null
  dropped?: string
}

export interface EventScenario {
  scenario: string
  /** The entry point that produced the event: an integration, or `evlog` for a script. */
  via: string
  evlog: string
  steps: EventStep[]
}

/** Captured by `pnpm --filter evlog-docs capture`. Never edit the JSON by hand. */
export const eventScenarios: Record<string, EventScenario> = Object.fromEntries(
  Object.values(import.meta.glob<EventScenario>('../data/events/*.json', { eager: true, import: 'default' }))
    .map(scenario => [scenario.scenario, scenario]),
)

const { message, why, fix } = checkout.steps.find(step => step.id === 'error')!.event.error!
export const checkoutResponse = { message, why, fix }

export type EventTone = 'plain' | 'dim' | 'key' | 'ok' | 'warn' | 'error'

export const eventToneClass: Record<EventTone, string> = {
  plain: 'text-default',
  dim: 'text-dimmed',
  key: 'text-(--d-out-key)',
  ok: 'text-(--d-out-ok)',
  warn: 'text-(--d-out-warn)',
  error: 'text-(--d-out-error)',
}

export interface EventSpan {
  text: string
  tone: EventTone
  bold: boolean
  branch?: 'fork' | 'stem' | 'end'
}

export interface EventLine {
  /** Stable across steps, so a line that stays keeps its place while others move around it. */
  key: string
  /** The top-level field the line belongs to, or `head` for the request line. */
  field: string
  spans: EventSpan[]
  /** Not in the step before. */
  added: boolean
}

// The colours evlog writes to a terminal, by role.
const tones: Record<string, EventTone> = { 2: 'dim', 90: 'dim', 36: 'key', 32: 'ok', 33: 'warn', 31: 'error' }

const SGR = /\u001B\[(\d+)m/g

export function parseAnsi(line: string): EventSpan[] {
  const spans: EventSpan[] = []
  let tone: EventTone = 'plain'
  let bold = false
  let from = 0
  for (const match of line.matchAll(SGR)) {
    if (match.index > from) spans.push({ text: line.slice(from, match.index), tone, bold })
    from = match.index + match[0].length
    const code = match[1]!
    if (code === '0') {
      tone = 'plain'
      bold = false
    } else if (code === '1') {
      bold = true
    } else {
      tone = tones[code] ?? tone
    }
  }
  if (from < line.length) spans.push({ text: line.slice(from), tone, bold })
  return spans
}

/**
 * Names each line by its text without colour or tree glyphs, so `├─ user:` and `└─ user:` are the
 * same line, and by the field it sits under: a `├─ key:` line opens a field, the lines below belong to it.
 */
function keyed(lines: string[]) {
  const seen = new Map<string, number>()
  let field = 'head'
  return lines.map((line, index) => {
    const text = line.replace(SGR, '')
    const opens = text.match(/^\s*[├└]─ ([^:]+):/)
    if (opens) field = opens[1]!
    const id = index === 0 ? 'head' : text.replace(/[├└│─]/g, '').trim()
    const count = seen.get(id) ?? 0
    seen.set(id, count + 1)
    return { line, key: `${id}#${count}`, field }
  })
}

const branches: Record<string, EventSpan['branch']> = { '├─': 'fork', '│': 'stem', '└─': 'end' }

function terminalSpans(line: string) {
  const spans = parseAnsi(line)
  const [indent, mark] = spans
  if (indent?.text === '  ' && mark?.tone === 'dim') mark.branch = branches[mark.text]
  return spans
}

export function prettyLines(steps: EventStep[], index: number): EventLine[] {
  const before = new Set(index > 0 ? keyed(steps[index - 1]!.pretty).map(entry => entry.key) : [])
  return keyed(steps[index]!.pretty).map(({ line, key, field }) => ({
    key,
    field,
    spans: terminalSpans(line),
    added: index > 0 && field !== 'head' && !before.has(key),
  }))
}

export function eventValueTone(field: string, value: string): EventTone {
  if ((field === 'status' || field === 'error.status') && /^\d{3}$/.test(value)) return Number(value) >= 400 ? 'error' : 'ok'
  if (field === 'level') return value === '"error"' ? 'error' : value === '"warn"' ? 'warn' : 'key'
  if (field === 'error.message') return 'error'
  if (field === 'error.stack' || field === 'timestamp' || field === 'duration') return 'dim'
  return 'plain'
}

function jsonSpans(text: string, field: string) {
  const spans: EventSpan[] = []
  const key = text.match(/^\s*"((?:[^"\\]|\\.)*)": /)
  if (key) {
    spans.push({ text: key[0].slice(0, -2), tone: 'key', bold: false }, { text: ': ', tone: 'dim', bold: false })
    text = text.slice(key[0].length)
    if (field === 'error' && key[0].startsWith('    "')) field = `error.${key[1]}`
  }
  const value = text.replace(/,$/, '')
  const tone = /^[\s{}[\]]+$/.test(value) ? 'dim' : eventValueTone(field, value)
  spans.push({ text: value, tone, bold: false })
  if (value !== text) spans.push({ text: ',', tone: 'dim', bold: false })
  return spans
}

export function jsonLines(steps: EventStep[], index: number): EventLine[] {
  const { event } = steps[index]!
  if (!event) return []
  const previous = index > 0 ? steps[index - 1]!.event ?? {} : undefined
  const lines: EventLine[] = [{ key: '{', field: 'head', spans: [{ text: '{', tone: 'dim', bold: false }], added: false }]
  const entries = Object.entries(event)
  entries.forEach(([field, value], at) => {
    const added = previous !== undefined && !(field in previous)
    const text = JSON.stringify(value, null, 2).split('\n')
    text.forEach((part, row) => {
      const last = row === text.length - 1
      const comma = last && at < entries.length - 1 ? ',' : ''
      const prefix = row === 0 ? `${JSON.stringify(field)}: ` : ''
      const spans = jsonSpans(`  ${prefix}${part}${comma}`, field)
      lines.push({ key: `${field}#${row}`, field, spans, added })
    })
  })
  lines.push({ key: '}', field: 'head', spans: [{ text: '}', tone: 'dim', bold: false }], added: false })
  return lines
}

function eventFields(event: Record<string, unknown>) {
  const fields = new Map<string, string>()
  function visit(path: string, value: unknown) {
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) {
      for (const [key, child] of Object.entries(value)) {
        const suffix = /^\w+$/.test(key) ? `${path ? '.' : ''}${key}` : `[${JSON.stringify(key)}]`
        visit(path + suffix, child)
      }
    } else if (path) {
      fields.set(path, JSON.stringify(value))
    }
  }
  visit('', event)
  return fields
}

/** Compare captured JSON, since the terminal folds nested values onto a single line. */
export function eventChanges(steps: EventStep[], index: number) {
  const previous = steps[index - 1]?.event
  const current = steps[index]?.event
  if (!previous || !current) return []
  const before = eventFields(previous)
  const after = eventFields(current)
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter(field => before.get(field) !== after.get(field))
    .map(field => ({ field, before: before.get(field), after: after.get(field) }))
}
