import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const token = 'smoke-token'
const home = mkdtempSync(join(tmpdir(), 'evi-smoke-'))
cpSync(join(import.meta.dirname, '..', '.output'), join(home, '.output'), { recursive: true, dereference: true })

const skills = join(home, '.output', '.eve', 'compile', 'workspace-resources', '__root__', 'skills')
const missing = readdirSync(join(import.meta.dirname, '..', '..', '..', 'skills')).filter(name => !existsSync(join(skills, name, 'SKILL.md')))
console.log(`Published skills missing from the build: ${missing.join(', ') || 'none'}`)
if (missing.length) process.exitCode = 1

const probe = createServer()
const port = await new Promise(resolve => probe.listen(0, '127.0.0.1', () => resolve(probe.address().port)))
await new Promise(resolve => probe.close(resolve))

const server = spawn(process.execPath, ['.output/server/index.mjs'], {
  cwd: home,
  env: { PATH: process.env.PATH, HOME: home, HOST: '127.0.0.1', PORT: String(port), EVI_MAINTAINER_TOKEN: token },
})
const exited = new Promise(resolve => server.once('exit', resolve))
let log = ''
for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => { log += chunk })

const url = `http://127.0.0.1:${port}/eve/v1`
let status = 'the server never became healthy'
for (let attempt = 0; attempt < 60 && server.exitCode === null; attempt++) {
  await new Promise(resolve => setTimeout(resolve, 500))
  if (!(await fetch(`${url}/health`).then(response => response.ok, () => false))) continue
  status = await fetch(`${url}/session`, {
    method: 'POST',
    headers: { 'authorization': `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'hello' }),
  }).then(response => `HTTP ${response.status}`, error => `${error.cause ?? error}`)
  break
}
server.kill()
console.log(`Built agent, outside the repository, answered a message with: ${status}`)
if (status !== 'HTTP 202') {
  console.error(log)
  process.exitCode = 1
}
await exited
rmSync(home, { recursive: true, force: true })
