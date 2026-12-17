import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeProgramStatus, errorStatus, isErrorWideEvent, programStatusEnabled } from '../../src/shared/program-status'

const decode = (value: string): string => Buffer.from(value, 'base64').toString('utf8')

function pairs(sequence: string): Record<string, string> {
  expect(sequence.startsWith('\x1B]7501;')).toBe(true)
  expect(sequence.endsWith('\x1B\\')).toBe(true)
  return Object.fromEntries(sequence.slice(7, -2).split(':').map(pair => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]))
}

describe('encodeProgramStatus', () => {
  it('names the app on every report and base64-encodes the text', () => {
    expect(pairs(encodeProgramStatus({ state: 'working', msg: 'Scanning entry points' })))
      .toEqual({ state: 'working', app: 'evlog', msg: Buffer.from('Scanning entry points').toString('base64') })
  })

  it('keeps kind for blocked only and progress for working and blocked only, clamped to 0..100', () => {
    expect(pairs(encodeProgramStatus({ state: 'blocked', kind: 'question', progress: 140 }))).toMatchObject({ kind: 'question', progress: '100' })
    const done = pairs(encodeProgramStatus({ state: 'done', kind: 'question', progress: 50 }))
    expect(done.kind).toBeUndefined()
    expect(done.progress).toBeUndefined()
  })

  it('sends a clear with its id and nothing else', () => {
    expect(encodeProgramStatus({ state: 'clear', id: 'errors', msg: 'ignored' })).toBe('\x1B]7501;state=clear:id=errors\x1B\\')
  })

  it('drops styling and replaces control characters, since the terminal discards a report whose text holds one', () => {
    const { msg } = pairs(encodeProgramStatus({ state: 'error', msg: '\x1B[31mline one\x1B[39m\nline\t\ttwo\x07 \x1B]8;;https://evlog.dev\x07link\x1B]8;;\x07' }))
    expect(decode(msg!)).toBe('line one line two link')
  })

  it('cuts the message at 2048 bytes and the title at 192 without splitting a code point', () => {
    const { msg, title } = pairs(encodeProgramStatus({ state: 'done', title: 'é'.repeat(100), msg: 'é'.repeat(1500) }))
    expect(decode(msg!)).toBe('é'.repeat(1024))
    expect(decode(title!)).toBe('é'.repeat(96))
  })
})

describe('programStatusEnabled', () => {
  it('reports to any TTY, never to a pipe, CI or TERM=dumb', () => {
    expect(programStatusEnabled({}, { isTTY: true })).toBe(true)
    expect(programStatusEnabled({ CI: 'false' }, { isTTY: true })).toBe(true)
    expect(programStatusEnabled({}, { isTTY: false })).toBe(false)
    expect(programStatusEnabled({ REX_BLOCK: 'block:01' }, undefined)).toBe(false)
    expect(programStatusEnabled({ CI: 'true' }, { isTTY: true })).toBe(false)
    expect(programStatusEnabled({ TERM: 'dumb' }, { isTTY: true })).toBe(false)
  })
})

describe('errorStatus', () => {
  it('treats error and fatal levels and 5xx statuses as errors, whether the status is a number or a string', () => {
    expect(isErrorWideEvent({ level: 'error' })).toBe(true)
    expect(isErrorWideEvent({ level: 'fatal' })).toBe(true)
    expect(isErrorWideEvent({ level: 'info', status: 502 })).toBe(true)
    expect(isErrorWideEvent({ level: 'info', status: '500' })).toBe(true)
    expect(isErrorWideEvent({ level: 'warn', status: 404 })).toBe(false)
  })

  it('stops at 599, so a status outside HTTP is not an error', () => {
    expect(isErrorWideEvent({ level: 'info', status: 599 })).toBe(true)
    expect(isErrorWideEvent({ level: 'info', status: '599' })).toBe(true)
    expect(isErrorWideEvent({ level: 'info', status: 600 })).toBe(false)
    expect(isErrorWideEvent({ level: 'info', status: '600' })).toBe(false)
  })

  it('counts the errors and describes the last one, under its own id', () => {
    const event = { level: 'error', method: 'POST', path: '/api/checkout', status: 500, error: { code: 'PAYMENT_DECLINED', message: 'Card declined' } }
    expect(errorStatus(event, 3)).toEqual({ state: 'error', id: 'errors', title: 'Errors', msg: '3 errors, last: POST /api/checkout 500 PAYMENT_DECLINED: Card declined' })
    expect(errorStatus({ level: 'error', action: 'cron.sync' }, 1).msg).toBe('1 error, last: cron.sync')
  })
})

describe('the pretty output in a terminal', () => {
  const { isTTY } = process.stdout

  afterEach(() => {
    Object.defineProperty(process.stdout, 'isTTY', { value: isTTY, configurable: true })
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  async function emitInTerminal(events: Record<string, unknown>[]): Promise<string[]> {
    const written: string[] = []
    vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
      written.push(String(chunk))
      return true
    }) as typeof process.stdout.write)
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true })
    vi.stubEnv('VITEST', 'false')
    vi.stubEnv('CI', undefined)
    vi.stubEnv('TERM', 'xterm-256color')
    // The logger binds stdout's write when it loads, so it loads after the spy.
    vi.resetModules()
    const { createRequestLogger, initLogger } = await import('../../src/logger')
    initLogger({ pretty: true, dev: { prettyError: { snippet: false } } })
    for (const fields of events) createRequestLogger({ method: 'POST', path: '/api/checkout', requestId: 'r1' }).emit(fields)
    return written.filter(chunk => chunk.startsWith('\x1B]7501;'))
  }

  it('puts the errors record on the tab after each failed event, and nothing after one that passed', async () => {
    const reports = await emitInTerminal([{ status: 200 }, { status: 502 }, { status: 503 }])
    expect(reports.map(report => decode(pairs(report).msg!))).toEqual([
      '1 error, last: POST /api/checkout 502',
      '2 errors, last: POST /api/checkout 503',
    ])
  })
})
