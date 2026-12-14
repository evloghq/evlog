import { createHash } from 'node:crypto'

/**
 * Program Resume Protocol (OSC 7577): the program tells the terminal the command
 * that brings it back after a restart. The terminal decides whether to run it;
 * Rex runs it only when a `resume.trust` rule in its config names the command.
 *
 * https://www.superlogical.com/rex/docs/build/program-resume
 */

/** The size every terminal must accept; a larger report may be ignored and leave the old record in place. */
const MAX_SEQUENCE_BYTES = 2048

const CONTROL = /[\u0000-\u001F\u007F-\u009F]/

export type ResumeReport =
  | { pid: number, time: number, argv: string[], cwd?: string }
  | { pid: number, time: number, clear: true }

const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64')

/**
 * The OSC 7577 sequence for one report, signed with the terminal's token, or
 * `undefined` when an argument holds a control character the protocol cannot carry.
 */
export function encodeResume(report: ResumeReport, token: string): string | undefined {
  const pairs = [`pid=${report.pid}`, `time=${report.time}`]
  if ('clear' in report) {
    pairs.push('clear=1')
  } else {
    if (report.argv.length === 0 || [...report.argv, report.cwd ?? ''].some(part => CONTROL.test(part))) return undefined
    pairs.push(`argv=${report.argv.map(b64).join(',')}`)
    if (report.cwd) pairs.push(`cwd=${b64(report.cwd)}`)
  }
  const body = pairs.join(':')
  // A plain SHA-256 with the token last, as the protocol defines it, not an HMAC.
  const mac = createHash('sha256').update(`${body}:${token}`).digest('hex')
  return `\x1B]7577;${body}:mac=${mac}\x1B\\`
}

export interface ProgramResume {
  report: (argv: string[], cwd?: string) => void
  /** For when the user ends the program; never on SIGHUP or SIGTERM, when the terminal needs the record. */
  clear: () => void
}

/**
 * A reporter bound to this process, or a no-op when the terminal set no token or
 * reports are off. A command the protocol cannot carry, or one too long for every
 * terminal to accept, sends `clear` so the previous command is not resumed instead.
 */
export function createProgramResume(options: {
  token: string | undefined
  enabled: boolean
  pid: number
  write: (text: string) => void
  now?: () => number
}): ProgramResume {
  const { token } = options
  if (!token || !options.enabled) return { report() {}, clear() {} }
  const time = (): number => Math.floor((options.now?.() ?? Date.now()) / 1000)
  const clear = (): void => options.write(encodeResume({ pid: options.pid, time: time(), clear: true }, token)!)
  return {
    report: (argv, cwd) => {
      const sequence = encodeResume({ pid: options.pid, time: time(), argv, cwd }, token)
      if (sequence && Buffer.byteLength(sequence) <= MAX_SEQUENCE_BYTES) options.write(sequence)
      else clear()
    },
    clear,
  }
}
