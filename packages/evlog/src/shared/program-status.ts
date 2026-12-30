/**
 * Program Status Protocol (OSC 7501): a program tells the terminal what it is
 * doing, and a terminal that reads the sequence shows it on the tab. Terminals
 * that do not know it ignore it.
 *
 * https://www.superlogical.com/rex/docs/build/program-status
 */

export type ProgramState = 'idle' | 'working' | 'done' | 'blocked' | 'error' | 'clear'

export interface ProgramStatusReport {
  state: ProgramState
  /** Child record, such as `errors`. Absent addresses the program's own record. */
  id?: string
  /** What a `blocked` program waits on. */
  kind?: 'question'
  /** 0 to 100, kept with `working` and `blocked` only. Absent means indeterminate. */
  progress?: number
  title?: string
  msg?: string
}

const MSG_BYTES = 2048
const TITLE_BYTES = 192
const STYLING = /\x1B(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1B]*(?:\x07|\x1B\\))/g
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g

function encodeText(text: string, maxBytes: number): string {
  let bytes = new TextEncoder().encode(text.replace(STYLING, '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim())
  if (bytes.length > maxBytes) {
    // A cut inside a code point is invalid UTF-8, and the terminal discards the whole report.
    let end = maxBytes
    while (end > 0 && (bytes[end]! & 0xC0) === 0x80) end--
    bytes = bytes.subarray(0, end)
  }
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/**
 * The OSC 7501 sequence for one report from evlog. A report replaces its record
 * whole, so every one names the app. Text loses its styling and control
 * characters and is cut to the protocol's limits: 2048 bytes for `msg`, 192 for `title`.
 */
export function encodeProgramStatus(report: ProgramStatusReport): string {
  const pairs = [`state=${report.state}`]
  if (report.id) pairs.push(`id=${report.id}`)
  if (report.state !== 'clear') {
    pairs.push('app=evlog')
    if (report.kind && report.state === 'blocked') pairs.push(`kind=${report.kind}`)
    if (report.progress !== undefined && (report.state === 'working' || report.state === 'blocked')) {
      pairs.push(`progress=${Math.max(0, Math.min(100, Math.round(report.progress)))}`)
    }
    if (report.title) pairs.push(`title=${encodeText(report.title, TITLE_BYTES)}`)
    if (report.msg) pairs.push(`msg=${encodeText(report.msg, MSG_BYTES)}`)
  }
  return `\x1B]7501;${pairs.join(':')}\x1B\\`
}

/** Whether status reports may go to `stream`: a TTY, outside CI, and not `TERM=dumb`. */
export function programStatusEnabled(
  env: Record<string, string | undefined>,
  stream: { isTTY?: boolean } | undefined,
): boolean {
  if (stream?.isTTY !== true || env.TERM === 'dumb') return false
  return env.CI === undefined || env.CI === 'false' || env.CI === '0'
}

/** Whether a wide event failed: an `error` or `fatal` level, or a 5xx status. */
export function isErrorWideEvent(event: Record<string, unknown>): boolean {
  if (event.level === 'error' || event.level === 'fatal') return true
  const status = Number(event.status)
  return status >= 500 && status < 600
}

function describe(event: Record<string, unknown>): string {
  const parts: string[] = []
  if (typeof event.method === 'string' && typeof event.path === 'string') parts.push(`${event.method} ${event.path}`)
  else if (typeof event.action === 'string') parts.push(event.action)
  if (event.status !== undefined) parts.push(String(event.status))
  const error = (event.error && typeof event.error === 'object' ? event.error : {}) as { code?: unknown, message?: unknown }
  if (typeof error.code === 'string') parts.push(error.code)
  const message = typeof error.message === 'string' ? error.message : typeof event.message === 'string' ? event.message : undefined
  const head = parts.join(' ') || String(event.level)
  return message ? `${head}: ${message}` : head
}

/**
 * The `errors` record after the `count`th failed event, kept apart from the
 * program's own record: `3 errors, last: POST /api/checkout 402 PAYMENT_DECLINED: Card declined`.
 */
export function errorStatus(event: Record<string, unknown>, count: number): ProgramStatusReport {
  return { state: 'error', id: 'errors', title: 'Errors', msg: `${count === 1 ? '1 error' : `${count} errors`}, last: ${describe(event)}` }
}
