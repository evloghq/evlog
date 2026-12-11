import { execFile } from 'node:child_process'
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'

const bin = fileURLToPath(new URL('../bin/evlog.mjs', import.meta.url))
const manifest = fileURLToPath(new URL('../package.json', import.meta.url))
const { version: cliVersion } = JSON.parse(await readFile(new URL('../../cli/package.json', import.meta.url), 'utf8')) as { version: string }
const run = promisify(execFile)

/* These runs reach the real CLI: with telemetry on it writes its state in the contributor's home. */
const quiet: NodeJS.ProcessEnv = { ...process.env, EVLOG_TELEMETRY: '0' }
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

/* Copied out of the workspace so neither the cwd, the shim's own location nor a
   node_modules/.bin on PATH resolves @evlog/cli; fake runners on PATH record
   the call and exit 3. */
async function isolated(): Promise<{ dir: string, log: string, shim: string, env: NodeJS.ProcessEnv, calls: () => Promise<string> }> {
  const dir = await mkdtemp(join(tmpdir(), 'evlog-bin-'))
  tempDirs.push(dir)
  const shim = join(dir, 'bin', 'evlog.mjs')
  await cp(bin, shim)
  await cp(manifest, join(dir, 'package.json'))
  const log = join(dir, 'calls.log')
  for (const name of ['npx', 'pnpm', 'bunx', 'yarn']) {
    const fake = join(dir, name)
    await writeFile(fake, `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> "${log}"\nexit 3\n`)
    await chmod(fake, 0o755)
  }
  return {
    dir,
    log,
    shim,
    env: { ...quiet, PATH: [dir, ...(quiet.PATH ?? '').split(delimiter).filter(entry => !entry.endsWith(join('node_modules', '.bin')))].join(delimiter) },
    calls: async () => (await readFile(log, 'utf8')).trim(),
  }
}

describe('evlog bin', () => {
  it('runs the installed @evlog/cli executable', async () => {
    const { stdout } = await run(process.execPath, [bin, '--version'], { env: quiet })
    expect(stdout.trim()).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('exposes the CLI commands', async () => {
    const { stdout } = await run(process.execPath, [bin, '--help'], { env: quiet })
    for (const command of ['init', 'map', 'doctor', 'agents']) expect(stdout).toContain(command)
  })

  it('runs the installed @evlog/cli from a directory whose package.json does not parse', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'evlog-bin-'))
    tempDirs.push(dir)
    await writeFile(join(dir, 'package.json'), '{ "name": "app", ')

    const { stdout } = await run(process.execPath, [bin, '--version'], { cwd: dir, env: quiet })

    expect(stdout.trim()).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('pins the @evlog/cli version released with this evlog', async () => {
    const { cliVersion: pinned } = JSON.parse(await readFile(manifest, 'utf8')) as { cliVersion: string }
    expect(pinned).toBe(cliVersion)
  })

  it.each([
    ['npm/10.0.0 node/v22.0.0', 'npx --yes'],
    ['pnpm/10.0.0 npm/? node/v22.0.0', 'pnpm dlx'],
    ['bun/1.3.0 npm/? node/v24.3.0', 'bunx'],
    ['yarn/4.9.0 npm/? node/v22.0.0', 'yarn dlx'],
  ])('fetches the pinned @evlog/cli with the package manager that launched it (%s)', async (agent, command) => {
    const { shim, env, calls } = await isolated()
    const result = await run(process.execPath, [shim, 'map', '--json'], {
      cwd: tmpdir(),
      env: { ...env, npm_config_user_agent: agent },
    }).catch((error: { code: number, stderr: string }) => error)
    expect(result.code).toBe(3)
    expect(result.stderr).toContain('@evlog/cli is not installed')
    expect(await calls()).toBe(`${command} @evlog/cli@${cliVersion} map --json`)
  })

  it('runs the @evlog/cli of the node_modules/.bin that launched it', async () => {
    const { dir, shim, env, calls } = await isolated()
    /* pnpm 11 dlx: this bin is linked from the global store, outside the dlx
       folder, and @evlog/cli sits in the dlx node_modules whose .bin is on PATH. */
    const modules = join(dir, 'dlx', 'node_modules')
    const cli = join(modules, '@evlog', 'cli')
    await mkdir(join(cli, 'bin'), { recursive: true })
    await mkdir(join(cli, 'dist'))
    await mkdir(join(modules, '.bin'))
    await writeFile(join(cli, 'package.json'), JSON.stringify({ name: '@evlog/cli', main: 'dist/index.js', bin: { evlog: './bin/evlog.mjs' } }))
    await writeFile(join(cli, 'dist', 'index.js'), '')
    await writeFile(join(cli, 'bin', 'evlog.mjs'), 'console.log(`cli ${process.argv.slice(2).join(\' \')}`)\n')
    const { stdout } = await run(process.execPath, [shim, 'map', '--json'], {
      cwd: tmpdir(),
      timeout: 20_000,
      env: { ...env, PATH: `${join(modules, '.bin')}:${env.PATH}`, npm_config_user_agent: 'pnpm/11.28.3 npm/? node/v24.21.0' },
    })
    expect(stdout.trim()).toBe('cli map --json')
    await expect(calls()).rejects.toThrow('ENOENT')
  })

  it('stops when the fetch it started runs this bin again', async () => {
    const { dir, log, shim, env, calls } = await isolated()
    /* With the evlog bin shadowing @evlog/cli, pnpm dlx lands back on this bin.
       The fake re-runs the shim the way that does, and exits after three calls
       so a regression fails instead of spinning. */
    const pnpm = join(dir, 'pnpm')
    await writeFile(pnpm, `#!/bin/sh\nprintf 'pnpm %s\\n' "$*" >> "${log}"\n[ "$(wc -l < "${log}")" -ge 3 ] && exit 3\nexec "${process.execPath}" "${shim}"\n`)
    await chmod(pnpm, 0o755)
    const result = await run(process.execPath, [shim, 'map', '--json'], {
      cwd: tmpdir(),
      timeout: 20_000,
      env: { ...env, npm_config_user_agent: 'pnpm/11.28.3 npm/? node/v24.21.0' },
    }).catch((error: { code: number, stderr: string }) => error)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain(`npx --yes @evlog/cli@${cliVersion} <command>`)
    expect(await calls()).toBe(`pnpm dlx @evlog/cli@${cliVersion} map --json`)
  })
})
