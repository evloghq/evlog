import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { compareToBaseline, hasRegressed } from '../../../packages/cli/src/lib/map/baseline'
import { scan } from '../../../packages/cli/src/lib/map/scan'
import { passesMinScore } from '../../../packages/cli/src/lib/map/score'
import { auditFindings, loginExample, reviewExample } from '../app/utils/mapDemo'

let projectRoot: string

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'docs-map-'))
  await mkdir(join(projectRoot, 'server/api/auth'), { recursive: true })
})

afterEach(() => rm(projectRoot, { recursive: true }))

function inspect() {
  return scan({ projectRoot, framework: 'nuxt', projectName: 'example', hasEvlog: true, verbose: false })
}

function handler(name: string, audited: boolean) {
  return writeFile(join(projectRoot, `server/api/${name}.post.ts`), `
    export default defineEventHandler(async (event) => {
      const log = useLogger(event)
      const user = await getUser(event)
      log.set({ user: { id: user.id } })
      ${audited ? `log.audit({ action: '${name}.update', actor: { type: 'user', id: user.id } })` : ''}
      return db.update(user)
    })`)
}

it('scores the code copied from each login example the way Map does', async () => {
  for (const [logger, context, audit] of [[false, false, false], [true, false, false], [true, true, false], [true, false, true], [true, true, true]] as const) {
    const example = loginExample({ 'useLogger': logger, 'log.set': context, 'log.audit': audit })
    await writeFile(join(projectRoot, 'server/api/auth/login.post.ts'), example.source)
    const { map } = await inspect()
    expect(map.routes).toHaveLength(1)
    expect(example.score).toBe(map.score)
    expect(map.routes[0]?.checks).toMatchObject({
      'wide-event': { status: logger ? 'pass' : 'fail' },
      'context': { status: context ? 'pass' : 'fail' },
      'audit': { status: audit ? 'pass' : 'fail' },
    })
  }
})

it('suggests auditing a profile write only after the first audit call elsewhere', async () => {
  for (const billing of [false, true]) {
    for (const profile of [false, true]) {
      await handler('billing', billing)
      await handler('profile', profile)
      const { map } = await inspect()
      for (const { route, finding, score } of auditFindings(billing, profile)) {
        const entry = map.routes.find(item => item.path === `/api/${route}`)
        expect(entry?.score).toBe(score)
        expect(entry?.checks.audit?.status === 'fail').toBe(finding === 'audit')
        expect(entry?.suggestions['audit-coverage']?.status === 'fail').toBe(finding === 'audit-coverage')
      }
    }
  }
})

it('matches both CI gates even when one fix hides a regression in the average', async () => {
  await handler('login', false)
  await handler('checkout', true)
  const baseline = await inspect()
  expect(baseline.map.score).toBe(88)
  for (const reports of [false, true]) {
    if (reports) await writeFile(join(projectRoot, 'server/api/reports.get.ts'), 'export default defineEventHandler(() => getReports())')
    for (const login of [false, true]) {
      for (const checkout of [false, true]) {
        await handler('login', login)
        await handler('checkout', !checkout)
        const { map, grade } = await inspect()
        const comparison = compareToBaseline(baseline.map, map, { kind: 'file', label: 'evlog.map.json' })
        const regressed = hasRegressed(comparison)
        for (const minimum of [0, map.score, Math.min(100, map.score + 1), 100]) {
          const meetsFloor = passesMinScore(grade, map.score, minimum)
          expect(reviewExample({ login, checkout, reports }, minimum)).toMatchObject({
            score: map.score, regressed, meetsFloor, exit: regressed || !meetsFloor ? 1 : 0,
          })
        }
      }
    }
  }
})
