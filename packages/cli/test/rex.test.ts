import { spawnSync } from 'node:child_process'
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createContext } from '../src/core/context'
import type { CliContext } from '../src/core/context'
import { runRexPanes, runRexSetup, setupStatus, shellLine } from '../src/commands/rex'
import type { RexRun } from '../src/commands/rex'
import { evlogLua, luaString, rexConfigPath, withInitLine } from '../src/lib/rex/config'
import { followLayout } from '../src/lib/rex/panes'

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'evlog-cli-rex-'))
  tempDirs.push(dir)
  return dir
}

function fakeContext(cwd: string, overrides: Partial<CliContext> = {}): CliContext {
  return createContext({ cwd, home: join(cwd, '__home'), env: {}, nodeVersion: 'v22.0.0', tty: false, color: false, columns: 80, execPath: '/usr/bin/node', entry: '/opt/evlog/bin/evlog.mjs', ...overrides })
}

function fakeRex(result: RexRun = { ok: true, stdout: '' }): { rex: (args: string[]) => Promise<RexRun>, calls: string[][] } {
  const calls: string[][] = []
  return { calls, rex: (args) => {
    calls.push(args)
    return Promise.resolve(result)
  } }
}

describe('Rex config', () => {
  it('finds init.lua through REX_CONFIG, then XDG_CONFIG_HOME, then ~/.config', () => {
    expect(rexConfigPath({ REX_CONFIG: '/etc/rex.lua', XDG_CONFIG_HOME: '/x' }, '/home/me')).toBe('/etc/rex.lua')
    expect(rexConfigPath({ XDG_CONFIG_HOME: '/x' }, '/home/me')).toBe('/x/rex/init.lua')
    expect(rexConfigPath({}, '/home/me')).toBe('/home/me/.config/rex/init.lua')
  })

  it('writes Lua string literals, escaping quotes, backslashes and control characters', () => {
    expect(luaString('C:\\Program Files\\"node"')).toBe('"C:\\\\Program Files\\\\\\"node\\""')
    expect(luaString('a\nb')).toBe('"a\\010b"')
    expect(luaString('\u00011')).toBe('"\\0011"')
  })

  it('adds the load line to init.lua once, after what is there', () => {
    const once = withInitLine('rex.bind("cmd+d", "pane.split")\n', '/c/evlog.lua')
    expect(once).toBe('rex.bind("cmd+d", "pane.split")\n\n-- evlog: written by `evlog rex setup`\ndofile("/c/evlog.lua")\n')
    expect(withInitLine(once, '/c/evlog.lua')).toBe(once)
  })

  it('points an existing load line at the current evlog.lua, keeping what follows it', () => {
    const moved = '-- mine\n-- evlog: written by `evlog rex setup`\ndofile("/old/evlog.lua")\nrex.bind("cmd+d", "pane.split")\n'
    expect(withInitLine(moved, '/new/evlog.lua'))
      .toBe('-- mine\n-- evlog: written by `evlog rex setup`\ndofile("/new/evlog.lua")\nrex.bind("cmd+d", "pane.split")\n')
    expect(withInitLine('-- evlog: written by `evlog rex setup`\ndofile("/old/evlog.lua")', '/new/evlog.lua'))
      .toBe('-- evlog: written by `evlog rex setup`\ndofile("/new/evlog.lua")\n')
  })

  it('names this node and this CLI by absolute path, in the actions and the resume rule', () => {
    const lua = evlogLua({ node: '/usr/bin/node', entry: '/opt/evlog/bin/evlog.mjs' })
    expect(lua).toContain('local EVLOG = { "/usr/bin/node", "/opt/evlog/bin/evlog.mjs" }')
    expect(lua).toContain('command = { "/opt/evlog/bin/evlog.mjs", "logs" }')
    expect(lua).toContain('["--follow"] = "keep",')
    for (const action of ['evlog_errors', 'evlog_follow', 'evlog_ask', 'evlog_map']) expect(lua).toContain(`name = "${action}"`)
    expect(lua).toContain('["--where"] = { "keep", values = 1 }')
  })

  it('leaves out of the error picker a request id that evlog logs would read as a flag', () => {
    const lua = evlogLua({ node: '/usr/bin/node', entry: '/opt/evlog/bin/evlog.mjs' })
    expect(lua).toContain('local VIEWS = { errors = true, slow = true, stats = true, sessions = true }')
    expect(lua).toContain('return trimmed ~= "" and trimmed:sub(1, 1) ~= "-" and not VIEWS[trimmed]')
    expect(lua).toContain('if is_request_id(event.requestId) and not seen[event.requestId] then')
  })

  it('keeps one-shot output on screen and lets the follow pane close with Ctrl-C', () => {
    const lua = evlogLua({ node: '/usr/bin/node', entry: '/opt/evlog/bin/evlog.mjs' })
    expect(lua).toContain('split(dir, { "logs", "--follow" }, 0.6, false)')
    expect(lua).toContain('split(dir, { "map", "--no-write" }, 0.55, true)')
    expect(lua).toContain('if keep then options.exit = { on_completion = false } end')
  })
})

describe('evlog rex setup', () => {
  it('writes evlog.lua beside init.lua, loads it from there and reloads Rex', async () => {
    const cwd = await temp()
    const config = join(cwd, 'config')
    await mkdir(join(config, 'rex'), { recursive: true })
    await writeFile(join(config, 'rex', 'init.lua'), '-- mine\n')
    const { rex, calls } = fakeRex()

    const result = await runRexSetup(fakeContext(cwd, { env: { XDG_CONFIG_HOME: config } }), {}, rex)

    expect(await readFile(join(config, 'rex', 'evlog.lua'), 'utf8')).toBe(result.lua)
    expect(await readFile(join(config, 'rex', 'init.lua'), 'utf8')).toContain(`-- mine\n\n-- evlog: written by \`evlog rex setup\`\ndofile("${join(config, 'rex', 'evlog.lua')}")`)
    expect(result.initChanged).toBe(true)
    expect(calls).toEqual([['config', 'reload']])

    const again = await runRexSetup(fakeContext(cwd, { env: { XDG_CONFIG_HOME: config } }), {}, rex)
    expect(again.initChanged).toBe(false)
  })

  it('reports done once Rex reloaded, and an error naming the fix when it did not', () => {
    const result = { lua: '', luaPath: '', initPath: '', initChanged: true }
    expect(setupStatus({ ...result, reload: { ok: true, stdout: '' } })).toMatchObject({ state: 'done' })
    expect(setupStatus({ ...result, reload: { ok: false, stdout: '', error: 'rex is not on PATH' } }))
      .toEqual({ state: 'error', msg: 'Wrote evlog.lua, but Rex did not reload it: run rex config reload' })
  })

  it('rewrites a symlinked init.lua through the link and leaves no temporary file', async () => {
    const cwd = await temp()
    const config = join(cwd, 'config')
    await mkdir(join(config, 'rex'), { recursive: true })
    await mkdir(join(cwd, 'dotfiles'))
    await writeFile(join(cwd, 'dotfiles', 'init.lua'), '-- mine\n')
    await symlink(join(cwd, 'dotfiles', 'init.lua'), join(config, 'rex', 'init.lua'))

    await runRexSetup(fakeContext(cwd, { env: { XDG_CONFIG_HOME: config } }), {}, fakeRex().rex)

    expect((await lstat(join(config, 'rex', 'init.lua'))).isSymbolicLink()).toBe(true)
    expect(await readFile(join(cwd, 'dotfiles', 'init.lua'), 'utf8')).toContain('dofile(')
    expect([...await readdir(join(config, 'rex')), ...await readdir(join(cwd, 'dotfiles'))].filter(name => name.endsWith('.tmp'))).toEqual([])
  })

  it('refuses to overwrite an evlog.lua it did not write', async () => {
    const cwd = await temp()
    const config = join(cwd, 'config')
    await mkdir(join(config, 'rex'), { recursive: true })
    await writeFile(join(config, 'rex', 'evlog.lua'), '-- my own evlog helpers\n')
    const { rex, calls } = fakeRex()

    await expect(runRexSetup(fakeContext(cwd, { env: { XDG_CONFIG_HOME: config } }), {}, rex)).rejects.toMatchObject({ code: 'cli.REX_CONFIG_NOT_OURS' })
    expect(await readFile(join(config, 'rex', 'evlog.lua'), 'utf8')).toBe('-- my own evlog helpers\n')
    expect(calls).toEqual([])
  })

  it('refuses when REX_CONFIG itself is named evlog.lua', async () => {
    const cwd = await temp()
    const initPath = join(cwd, 'evlog.lua')
    await writeFile(initPath, 'rex.bind("cmd+d", "pane.split")\n')
    await expect(runRexSetup(fakeContext(cwd, { env: { REX_CONFIG: initPath } }), {}, fakeRex().rex)).rejects.toMatchObject({ code: 'cli.REX_CONFIG_NOT_OURS' })
    expect(await readFile(initPath, 'utf8')).toBe('rex.bind("cmd+d", "pane.split")\n')
  })

  it('changes nothing with --print', async () => {
    const cwd = await temp()
    const { rex, calls } = fakeRex()
    const result = await runRexSetup(fakeContext(cwd, { env: { XDG_CONFIG_HOME: join(cwd, 'config') } }), { print: true }, rex)
    expect(result.lua).toContain('rex.action{')
    expect(calls).toEqual([])
    await expect(readFile(join(cwd, 'config', 'rex', 'init.lua'))).rejects.toThrow()
  })
})

describe('evlog rex panes', () => {
  it('lays the panes side by side in equal widths', () => {
    const layout = followLayout(
      [{ dir: '/w/apps/web/.evlog/logs', name: 'web' }, { dir: '/w/apps/api/.evlog/logs', name: 'api' }, { dir: '/w/apps/jobs/.evlog/logs', name: 'jobs' }],
      { node: '/usr/bin/node', entry: '/opt/evlog/bin/evlog.mjs', cwd: '/w' },
    ) as any
    expect(layout.split.ratio).toBeCloseTo(1 / 3)
    expect(layout.split.before.block.label).toBe('evlog · web')
    expect(layout.split.after.split.ratio).toBe(1 / 2)
    expect(layout.split.after.split.after.block.options.command).toEqual(['/usr/bin/node', '/opt/evlog/bin/evlog.mjs', 'logs', '--follow', '--no-header', '--dir', '/w/apps/jobs/.evlog/logs'])
  })

  it('refuses to run outside a Rex terminal', async () => {
    const cwd = await temp()
    await expect(runRexPanes(fakeContext(cwd), { dir: '.evlog/logs' }, fakeRex().rex)).rejects.toMatchObject({ code: 'cli.REX_NOT_IN_REX' })
    await expect(runRexPanes(fakeContext(cwd), { dir: '.evlog/logs', print: true }, fakeRex().rex)).rejects.toMatchObject({ code: 'cli.REX_NOT_IN_REX' })
  })

  it('prints a command line the shell reads back argument for argument', () => {
    const args = ['rex', 'api', 'call', 'it\'s', '{"anchor_id":"block:01","label":"evlog · web"}', '$HOME']
    const echoed = spawnSync('sh', ['-c', `printf '%s\\n' ${shellLine(args)}`], { encoding: 'utf8' })
    expect(echoed.stdout.split('\n').slice(0, -1)).toEqual(args)
  })

  it('opens the panes under this terminal in one session.new_split call', async () => {
    const cwd = await temp()
    const { rex, calls } = fakeRex()
    const result = await runRexPanes(fakeContext(cwd, { env: { REX_BLOCK: 'block:01' } }), { dir: '.evlog/logs' }, rex)
    expect(result.panes).toEqual([{ name: undefined, dir: join(cwd, '.evlog/logs') }])
    expect(calls[0]!.slice(0, 5)).toEqual(['api', 'call', '-s', 'block:01', 'session.new_split'])
    expect(JSON.parse(calls[0]![5]!)).toMatchObject({ anchor_id: 'block:01', direction: 'vertical', side: 'after', focus: false })
  })

  it('follows the logs.dir the project config sets', async () => {
    const cwd = await temp()
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'shop' }))
    await writeFile(join(cwd, 'evlog.config.ts'), 'export default { logs: { dir: \'var/events\' } }\n')
    const result = await runRexPanes(fakeContext(cwd, { env: { REX_BLOCK: 'block:01' } }), { print: true }, fakeRex().rex)
    expect(result.panes).toEqual([{ name: undefined, dir: join(cwd, 'var/events') }])
  })

  it('surfaces a failed rex call', async () => {
    const cwd = await temp()
    const { rex } = fakeRex({ ok: false, stdout: '', error: 'rex is not on PATH' })
    await expect(runRexPanes(fakeContext(cwd, { env: { REX_BLOCK: 'block:01' } }), { dir: '.evlog/logs' }, rex)).rejects.toMatchObject({ code: 'cli.REX_CALL_FAILED' })
  })
})
