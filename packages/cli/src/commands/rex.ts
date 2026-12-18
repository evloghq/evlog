import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { defineCommand } from 'citty'
import type { ProgramStatusReport } from '../lib/terminal/status'
import type { CliContext } from '../core/context'
import { createStyle } from '../core/output'
import { defineEvlogCommand, failWith } from '../lib/command'
import { loadCliConfig } from '../lib/config'
import { cliErrors } from '../lib/errors'
import { prettyPath, resolveProject } from '../lib/project'
import { evlogLua, evlogLuaPath, rexConfigPath, withInitLine, writtenBySetup } from '../lib/rex/config'
import { followLayout, panesRequest } from '../lib/rex/panes'
import { resolveLogsSources } from './logs'

export interface RexRun {
  ok: boolean
  stdout: string
  /** What went wrong: the command's stderr, or why it never ran. */
  error?: string
}

/** Run the `rex` CLI. A missing binary is a failed run, not a throw. */
export function execRex(args: string[]): Promise<RexRun> {
  return new Promise((done) => {
    execFile('rex', args, { timeout: 15_000 }, (error, stdout, stderr) => {
      if (!error) return done({ ok: true, stdout })
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      done({ ok: false, stdout, error: missing ? 'rex is not on PATH' : (stderr.trim() || error.message) })
    })
  })
}

export interface RexSetupResult {
  lua: string
  luaPath: string
  initPath: string
  /** Whether `init.lua` gained the line that loads `evlog.lua`. */
  initChanged: boolean
  /** `rex config reload`, when it was run. */
  reload?: RexRun
}

/** Write `evlog.lua` beside Rex's `init.lua`, load it from there, and reload Rex. With `print`, write nothing. */
export async function runRexSetup(ctx: CliContext, options: { print?: boolean } = {}, rex: typeof execRex = execRex): Promise<RexSetupResult> {
  const initPath = rexConfigPath(ctx.env, ctx.home)
  const luaPath = evlogLuaPath(initPath)
  const lua = evlogLua({ node: ctx.execPath, entry: ctx.entry })
  if (options.print) return { lua, luaPath, initPath, initChanged: false }

  if (existsSync(luaPath) && !writtenBySetup(await readFile(luaPath, 'utf8'))) {
    throw cliErrors.REX_CONFIG_NOT_OURS({ path: prettyPath(ctx.cwd, luaPath) })
  }
  await mkdir(dirname(luaPath), { recursive: true })
  await replaceFile(luaPath, lua)
  const current = existsSync(initPath) ? await readFile(initPath, 'utf8') : ''
  const next = withInitLine(current, luaPath)
  if (next !== current) await replaceFile(initPath, next)
  return { lua, luaPath, initPath, initChanged: next !== current, reload: await rex(['config', 'reload']) }
}

/* Rex loads both files on start, so an interrupted write must leave the old
   file whole: the new text lands beside it and a rename swaps it in. The
   rename targets the link's target, so a dotfiles symlink stays a symlink. */
async function replaceFile(path: string, text: string): Promise<void> {
  const target = existsSync(path) ? await realpath(path) : path
  const temp = `${target}.${process.pid}.tmp`
  await writeFile(temp, text)
  await rename(temp, target)
}

export function setupStatus(result: RexSetupResult): ProgramStatusReport {
  return result.reload?.ok
    ? { state: 'done', msg: 'evlog actions added to the Rex command palette' }
    : { state: 'error', msg: 'Wrote evlog.lua, but Rex did not reload it: run rex config reload' }
}

function formatSetup(ctx: CliContext, result: RexSetupResult): string {
  const { paint } = createStyle(ctx)
  const lines = [
    `${paint('green', '✓')} Wrote ${prettyPath(ctx.cwd, result.luaPath)}`,
    result.initChanged
      ? `${paint('green', '✓')} ${prettyPath(ctx.cwd, result.initPath)} now loads it`
      : `${paint('dim', '·')} ${prettyPath(ctx.cwd, result.initPath)} already loads it`,
    result.reload?.ok
      ? `${paint('green', '✓')} Reloaded the Rex config`
      : `${paint('yellow', '⚠')} Could not reload Rex (${result.reload?.error}). Run ${paint('cyan', 'rex config reload')} on this machine.`,
    '',
    'In the Rex command palette:',
    `  ${paint('cyan', 'evlog: Recent errors…')}     pick an error, open its wide event in a split`,
    `  ${paint('cyan', 'evlog: Follow logs')}        tail the project's wide events below`,
    `  ${paint('cyan', 'evlog: Ask the logs…')}      ask a question about the recent errors`,
    `  ${paint('cyan', 'evlog: Observability map')}  score the project's entry points`,
    '',
    paint('dim', 'Bind one in init.lua, e.g. rex.bind("cmd+shift+e", "evlog_errors").'),
    paint('dim', 'evlog logs --follow now comes back on its own when Rex restarts.'),
  ]
  return lines.join('\n')
}

const setup = defineEvlogCommand('rex setup', {
  meta: { name: 'setup', description: 'Add evlog actions to the Rex command palette and let Rex resume evlog logs --follow' },
  args: {
    print: { type: 'boolean', description: 'Print the Lua to stdout and change nothing' },
  },
  async run({ args, cli, log, ui, status }) {
    let result: RexSetupResult
    try {
      result = await runRexSetup(cli, { print: args.print })
    } catch (error) {
      failWith(error, { args, log, ui, status })
      return
    }
    if (args.print) {
      ui.stdout(result.lua)
      return
    }
    status.report(setupStatus(result))
    ui.done({
      jsonMode: args.json,
      json: { luaPath: result.luaPath, initPath: result.initPath, initChanged: result.initChanged, reloaded: result.reload?.ok === true },
      human: formatSetup(cli, result),
    })
  },
})

export interface RexPanesResult {
  panes: { name?: string, dir: string }[]
  /** The `rex` arguments that open them. */
  command: string[]
  run?: RexRun
}

/** Open one `evlog logs --follow` pane per app below the Rex terminal this runs in. With `print`, only build the command. */
export async function runRexPanes(ctx: CliContext, options: { dir?: string, print?: boolean } = {}, rex: typeof execRex = execRex): Promise<RexPanesResult> {
  const anchor = ctx.env.REX_BLOCK
  if (!anchor) throw cliErrors.REX_NOT_IN_REX()
  const config = loadCliConfig(await resolveProject(ctx.cwd))
  const sources = await resolveLogsSources(ctx, options.dir ?? config?.logs.dir)
  const layout = followLayout(sources, { node: ctx.execPath, entry: ctx.entry, cwd: ctx.cwd })
  const command = ['api', 'call', '-s', anchor, 'session.new_split', JSON.stringify(panesRequest(anchor, layout))]
  const panes = sources.map(source => ({ name: source.name, dir: source.dir }))
  if (options.print) return { panes, command }
  const run = await rex(command)
  if (!run.ok) throw cliErrors.REX_CALL_FAILED({ reason: run.error ?? 'unknown' })
  return { panes, command, run }
}

const panes = defineEvlogCommand('rex panes', {
  meta: { name: 'panes', description: 'Open one evlog logs --follow pane per app below this Rex terminal' },
  args: {
    dir: { type: 'string', description: 'Follow this log directory only' },
    print: { type: 'boolean', description: 'Print the rex command and open nothing' },
  },
  async run({ args, cli, log, ui, status }) {
    let result: RexPanesResult
    try {
      result = await runRexPanes(cli, { dir: args.dir, print: args.print })
    } catch (error) {
      failWith(error, { args, log, ui, status })
      return
    }
    if (args.print) {
      ui.stdout(shellLine(['rex', ...result.command]))
      return
    }
    const style = createStyle(cli)
    status.report({ state: 'done', msg: `Opened ${result.panes.length === 1 ? '1 log pane' : `${result.panes.length} log panes`}` })
    ui.done({
      jsonMode: args.json,
      json: { panes: result.panes },
      human: result.panes.map(pane => `${style.paint('green', '✓')} ${pane.name ?? 'evlog'}  ${style.paint('dim', prettyPath(cli.cwd, pane.dir))}`).join('\n'),
    })
  },
})

/** A command line a POSIX shell reads back as `args`. */
export function shellLine(args: string[]): string {
  return args.map(arg => `'${arg.replaceAll('\'', `'\\''`)}'`).join(' ')
}

export default defineCommand({
  meta: { name: 'rex', description: 'Rex terminal integration' },
  subCommands: { setup, panes },
})
