import { createHash } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCommand } from 'citty'
import type { WideEvent } from 'evlog'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProgramStatusReport } from '../src/lib/terminal/status'
import logs from '../src/commands/logs'
import map, { mapStatus } from '../src/commands/map'
import { initStatus } from '../src/commands/init'
import { failWith } from '../src/lib/command'
import { createNoopCliDebug } from '../src/lib/debug'
import { cliErrors } from '../src/lib/errors'
import { askWorkspaceTargets } from '../src/lib/init/prompts'
import type { InitResult } from '../src/lib/init/run'
import { askEvents } from '../src/lib/logs/ask'
import { followResumeArgv } from '../src/lib/logs/resume'
import { createProgramResume, encodeResume } from '../src/lib/terminal/resume'
import { createUi } from '../src/lib/ui'

const prompts = vi.hoisted(() => ({ multiselect: vi.fn(), cancelled: Symbol('cancelled') }))

vi.mock('@clack/prompts', async importOriginal => ({
  ...await importOriginal<typeof import('@clack/prompts')>(),
  multiselect: prompts.multiselect,
  isCancel: (value: unknown) => value === prompts.cancelled,
}))

const decode = (value: string): string => Buffer.from(value, 'base64').toString('utf8')

function pairs(sequence: string, code: string): Record<string, string> {
  expect(sequence.startsWith(`\x1B]${code};`)).toBe(true)
  expect(sequence.endsWith('\x1B\\')).toBe(true)
  const body = sequence.slice(code.length + 3, -2)
  return Object.fromEntries(body.split(':').map(pair => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]))
}

const tempDirs: string[] = []
const stderrTTY = process.stderr.isTTY
const NUXT_FIXTURE = join(import.meta.dirname, 'map/fixtures/nuxt-basic')

afterEach(async () => {
  Object.defineProperty(process.stderr, 'isTTY', { value: stderrTTY, configurable: true })
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  prompts.multiselect.mockReset()
  process.exitCode = undefined
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

/** Put stderr on a terminal that sets a resume token, and read back the OSC reports written to it. */
function inTerminal(): { status: () => Record<string, string>[], resume: () => Record<string, string>[] } {
  const written: string[] = []
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    written.push(String(chunk))
    return true
  }) as typeof process.stderr.write)
  Object.defineProperty(process.stderr, 'isTTY', { value: true, configurable: true })
  vi.stubEnv('CI', undefined)
  vi.stubEnv('TERM', 'xterm-256color')
  vi.stubEnv('OSC7577_TOKEN', 'token-token-token-token')
  return {
    status: () => written.filter(chunk => chunk.startsWith('\x1B]7501;')).map(chunk => pairs(chunk, '7501')),
    resume: () => written.filter(chunk => chunk.startsWith('\x1B]7577;')).map(chunk => pairs(chunk, '7577')),
  }
}

async function logDir(): Promise<{ cwd: string, file: string }> {
  const cwd = await mkdtemp(join(tmpdir(), 'evlog-cli-terminal-'))
  tempDirs.push(cwd)
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
  await mkdir(join(cwd, '.evlog', 'logs'), { recursive: true })
  const file = join(cwd, '.evlog', 'logs', `${new Date().toISOString().slice(0, 10)}.jsonl`)
  await writeFile(file, '')
  return { cwd, file }
}

describe('OSC 7577 program resume', () => {
  it('signs the body with SHA-256 of the body, a colon and the token, as the spec example does', () => {
    const sequence = encodeResume({ pid: 74877, time: 1795543200, clear: true }, 'dummy-token-replace-me')!
    const expected = createHash('sha256').update('pid=74877:time=1795543200:clear=1:dummy-token-replace-me').digest('hex')
    expect(sequence).toBe(`\x1B]7577;pid=74877:time=1795543200:clear=1:mac=${expected}\x1B\\`)
  })

  it('matches the spec\'s lazygit example byte for byte', () => {
    expect(encodeResume({ pid: 74877, time: 1795543200, argv: ['lazygit'], cwd: '/home/user/src/project' }, 'dummy-token-replace-me'))
      .toBe('\x1B]7577;pid=74877:time=1795543200:argv=bGF6eWdpdA==:cwd=L2hvbWUvdXNlci9zcmMvcHJvamVjdA==:mac=35cb909805c380336efd3689a125acc774a9dec8422a1d21492ebec06ca758e1\x1B\\')
  })

  it('base64-encodes each argument and the cwd, with mac last', () => {
    const sequence = encodeResume({ pid: 1, time: 2, argv: ['/bin/evlog', 'logs', '--follow'], cwd: '/srv/app' }, 'token-token-token-token')!
    const report = pairs(sequence, '7577')
    expect(report.argv!.split(',').map(decode)).toEqual(['/bin/evlog', 'logs', '--follow'])
    expect(decode(report.cwd!)).toBe('/srv/app')
    expect(Object.keys(report).at(-1)).toBe('mac')
  })

  it('refuses an argument the protocol cannot carry', () => {
    expect(encodeResume({ pid: 1, time: 2, argv: ['evlog', 'a\nb'] }, 'token-token-token-token')).toBeUndefined()
  })

  it('reports nothing without the terminal\'s token', () => {
    const written: string[] = []
    const resume = createProgramResume({ token: undefined, enabled: true, pid: 1, write: text => written.push(text) })
    resume.report(['evlog'])
    resume.clear()
    expect(written).toEqual([])
  })

  it('clears instead of reporting a command it cannot carry or every terminal may not accept', () => {
    const written: string[] = []
    const resume = createProgramResume({ token: 'token-token-token-token', enabled: true, pid: 7, write: text => written.push(text) })
    resume.report(['evlog', 'a\nb'])
    resume.report(['evlog', 'logs', '--where', 'x'.repeat(2048)])
    expect(written.map(sequence => pairs(sequence, '7577').clear)).toEqual(['1', '1'])
  })

  it('stamps reports with this process and the current second', () => {
    const written: string[] = []
    const resume = createProgramResume({ token: 'token-token-token-token', enabled: true, pid: 42, write: text => written.push(text), now: () => 1_795_543_200_900 })
    resume.clear()
    expect(pairs(written[0]!, '7577')).toMatchObject({ pid: '42', time: '1795543200', clear: '1' })
  })
})

describe('the resumed follow', () => {
  it('is the command line as typed, since Rex refuses flags that differ from the launch', () => {
    expect(followResumeArgv('/bin/evlog', ['-f', '--level', 'error', '--where=user.id=42', '--cwd', 'app']))
      .toEqual(['/bin/evlog', 'logs', '-f', '--level', 'error', '--where=user.id=42', '--cwd', 'app'])
  })

  it('is not reported when an argument is outside the flags the trust rule keeps', () => {
    expect(followResumeArgv('/bin/evlog', ['errors', '-f'])).toBeUndefined()
    expect(followResumeArgv('/bin/evlog', ['-f', '--since', '15m'])).toBeUndefined()
    expect(followResumeArgv('/bin/evlog', ['-f', '--until=1h'])).toBeUndefined()
    expect(followResumeArgv('/bin/evlog', ['-f', '--debug'])).toBeUndefined()
    expect(followResumeArgv('/bin/evlog', ['-f', 'constructor'])).toBeUndefined()
    expect(followResumeArgv('/bin/evlog', ['-f', '__proto__'])).toBeUndefined()
  })
})

describe('evlog logs --follow in a terminal', () => {
  it('reports the follow and the errors that arrive, then on Ctrl-C rests the tab and clears what it reported', async () => {
    const { cwd, file } = await logDir()
    await appendFile(file, `${JSON.stringify({ timestamp: '2020-01-01T00:00:00.000Z', level: 'error', path: '/old' })}\n`)
    const terminal = inTerminal()
    const run = runCommand(logs, { rawArgs: ['--cwd', cwd, '--no-header', '--follow'] })

    /* The tail starts at the end of the file once it has opened it, so an event
       appended before that is not news: append until one is reported. */
    await vi.waitFor(async () => {
      await appendFile(file, `${JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', method: 'POST', path: '/api/checkout', status: 502 })}\n`)
      expect(terminal.status().some(report => report.id === 'errors')).toBe(true)
    }, { timeout: 3000, interval: 100 })
    process.emit('SIGINT')
    await run

    const [reported, cleared] = terminal.resume()
    expect(reported!.argv!.split(',').map(decode).slice(1)).toEqual(['logs', '--cwd', cwd, '--no-header', '--follow'])
    expect(decode(reported!.cwd!)).toBe(process.cwd())
    expect(cleared).toMatchObject({ clear: '1' })
    const statuses = terminal.status().map(({ state, id, msg }) => ({ state, id, msg: msg && decode(msg) }))
    expect(statuses[0]).toEqual({ state: 'working', id: undefined, msg: 'Following wide events' })
    expect(statuses[1]).toEqual({ state: 'error', id: 'errors', msg: '1 error, last: POST /api/checkout 502' })
    for (const report of statuses.slice(1, -2)) expect(report).toMatchObject({ state: 'error', id: 'errors', msg: expect.stringMatching(/^\d+ errors?, last: POST \/api\/checkout 502$/) })
    expect(statuses.slice(-2)).toEqual([
      { state: 'idle', id: undefined, msg: undefined },
      { state: 'clear', id: 'errors', msg: undefined },
    ])
  })

  it('rests the tab without an error on Ctrl-C while the first read of --url is pending', async () => {
    const { cwd } = await logDir()
    let requested = false
    const server = createServer(() => {
      requested = true
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const terminal = inTerminal()
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      const run = runCommand(logs, { rawArgs: ['--cwd', cwd, '--no-header', '--follow', '--url', url] })
      await vi.waitFor(() => expect(requested).toBe(true))
      process.emit('SIGINT')
      await run
    } finally {
      server.closeAllConnections()
      await new Promise(done => server.close(done))
    }

    expect(terminal.status().map(report => report.state)).toEqual(['working', 'idle'])
    expect(terminal.resume().map(report => report.clear)).toEqual([undefined, '1'])
    expect(process.exitCode).toBeUndefined()
  })

  it('clears its resume report when the follow fails', async () => {
    const { cwd } = await logDir()
    const terminal = inTerminal()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--no-header', '--follow', '--url', 'http://127.0.0.1:9'] })
    expect(terminal.resume().map(report => report.clear)).toEqual([undefined, '1'])
    expect(terminal.status().at(-1)).toMatchObject({ state: 'error' })
    expect(process.exitCode).toBe(1)
  })

  it('writes no report with --json', async () => {
    const { cwd } = await logDir()
    const terminal = inTerminal()
    const run = runCommand(logs, { rawArgs: ['--cwd', cwd, '--no-header', '--json', '--follow'] })
    setImmediate(() => process.emit('SIGINT'))
    await run
    expect(terminal.status()).toEqual([])
    expect(terminal.resume()).toEqual([])
  })
})

describe('every command in a terminal', () => {
  it('reports a usage error, and nothing when the output is JSON', async () => {
    const { cwd } = await logDir()
    const terminal = inTerminal()
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--no-header', '--nope'] })
    expect(terminal.status().map(report => [report.state, decode(report.msg!)])).toEqual([['error', 'Unknown flag --nope']])
    await runCommand(logs, { rawArgs: ['--cwd', cwd, '--no-header', '--json', '--nope'] })
    expect(terminal.status()).toHaveLength(1)
  })

  it('reports the map score, and nothing with --format json or when stderr is not a terminal', async () => {
    const terminal = inTerminal()
    await runCommand(map, { rawArgs: ['--cwd', NUXT_FIXTURE, '--no-header', '--no-write'] })
    expect(terminal.status().map(report => report.state)).toEqual(['working', 'done'])
    await runCommand(map, { rawArgs: ['--cwd', NUXT_FIXTURE, '--no-header', '--no-write', '--format', 'json'] })
    Object.defineProperty(process.stderr, 'isTTY', { value: false, configurable: true })
    await runCommand(map, { rawArgs: ['--cwd', NUXT_FIXTURE, '--no-header', '--no-write'] })
    expect(terminal.status()).toHaveLength(2)
  })

  it('reports an error when the map entry point matches nothing', async () => {
    const terminal = inTerminal()
    await runCommand(map, { rawArgs: ['--cwd', NUXT_FIXTURE, '--no-header', '--no-write', '/no/such/route'] })
    expect(terminal.status().map(report => [report.state, report.msg && decode(report.msg)]))
      .toEqual([['working', 'Scanning entry points'], ['error', 'No entry point matches /no/such/route']])
    expect(process.exitCode).toBe(2)
  })

  it('leaves an error record before exiting, as the spec asks of a program that stops', () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const reports: ProgramStatusReport[] = []
    failWith(cliErrors.REX_NOT_IN_REX(), { args: {}, log: createNoopCliDebug(), ui: createUi({ json: false }), status: { enabled: true, report: report => reports.push(report) } })
    expect(reports).toEqual([{ state: 'error', msg: cliErrors.REX_NOT_IN_REX().message }])
    expect(process.exitCode).toBe(1)
  })
})

describe('evlog logs --ask', () => {
  it('reports progress before each model call and once at the end', async () => {
    const { answers, scriptedEvaluate } = await import('@evlog/signals/testing')
    const { evaluate } = scriptedEvaluate(() => answers.boolean(0.9))
    const events = [{ level: 'error', path: '/a' }, { level: 'error', path: '/b' }] as unknown as WideEvent[]
    const progress: [number, number][] = []
    await askEvents(events, 'Is this a payment?', { evaluate, onProgress: (calls, total) => progress.push([calls, total]) })
    expect(progress).toEqual([[0, 2], [1, 2], [2, 2]])
  })
})

describe('evlog map status', () => {
  const scan = (score: number, grade: string) => ({
    map: { score },
    grade,
    summary: { instrumented: 3, partial: 1, dark: 1, exempt: 0, suppressedChecks: 0 },
  }) as never

  it('leaves the score on the tab when the run passes', () => {
    expect(mapStatus({ scan: scan(82, 'good'), baseline: null }, undefined)).toEqual({ state: 'done', msg: 'Score 82/100 (good) across 5 entry points' })
  })

  it('reports an error when the score is under the minimum', () => {
    expect(mapStatus({ scan: scan(60, 'needs-work'), baseline: null }, 70)).toEqual({ state: 'error', msg: 'Score 60/100 (needs-work) across 5 entry points, below the minimum of 70' })
  })

  it('reports an error when the score regressed against the baseline', () => {
    expect(mapStatus({ scan: scan(82, 'good'), baseline: { regressions: [], delta: -3 } as never }, undefined))
      .toEqual({ state: 'error', msg: 'Score 82/100 (good) across 5 entry points, regressed against the baseline' })
  })

  it('says so when nothing was scored', () => {
    expect(mapStatus({ scan: scan(0, 'unscored'), baseline: null }, undefined)).toEqual({ state: 'done', msg: 'No entry points scored' })
  })
})

describe('evlog init status', () => {
  const result = (fields: Record<string, unknown>): InitResult => ({
    install: { status: 'installed', command: 'pnpm add evlog' },
    written: ['nuxt.config.ts', 'evlog.config.ts'],
    answers: { framework: 'nuxt' },
    ...fields,
  }) as unknown as InitResult

  it('names the framework and the files written', () => {
    expect(initStatus([result({})])).toEqual({ state: 'done', msg: 'evlog is set up for nuxt, wrote 2 files' })
    expect(initStatus([result({ dryRun: true, written: ['a'] })])).toEqual({ state: 'done', msg: 'evlog is set up for nuxt, would write 1 file' })
    expect(initStatus([result({}), result({})])).toEqual({ state: 'done', msg: 'evlog is set up for 2 apps, wrote 4 files' })
  })

  it('names the step that failed, and rests the tab when the run was cancelled', () => {
    expect(initStatus([result({ install: { status: 'failed', command: 'pnpm add evlog' } })])).toEqual({ state: 'error', msg: '`pnpm add evlog` failed, the files were written' })
    expect(initStatus([result({ agentGuide: { status: 'failed' } })])).toEqual({ state: 'error', msg: 'Installing the agent skills failed, the files were written' })
    expect(initStatus([result({ cancelled: true })])).toEqual({ state: 'idle' })
  })

  it('counts only the apps that were set up when others were cancelled', () => {
    expect(initStatus([result({}), result({ cancelled: true, written: [], answers: { framework: 'next' } })]))
      .toEqual({ state: 'done', msg: 'evlog is set up for nuxt, wrote 2 files' })
  })

  it('marks the tab blocked while a question waits, then working once answered, or idle once cancelled', async () => {
    const reports: ProgramStatusReport[] = []
    const status = { enabled: true, report: (report: ProgramStatusReport) => reports.push(report) }
    const apps = [{ name: 'web', dir: '/repo/apps/web', framework: 'nuxt' as const }]
    prompts.multiselect.mockResolvedValueOnce(['/repo/apps/web'])
    await expect(askWorkspaceTargets(apps, status)).resolves.toEqual(['/repo/apps/web'])
    prompts.multiselect.mockResolvedValueOnce(prompts.cancelled)
    await expect(askWorkspaceTargets(apps, status)).rejects.toThrow('cancelled')
    expect(reports.map(report => report.state)).toEqual(['blocked', 'working', 'blocked', 'idle'])
    expect(reports[0]).toMatchObject({ kind: 'question' })
  })
})
