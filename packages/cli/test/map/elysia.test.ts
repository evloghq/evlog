import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getFramework } from '../../src/lib/frameworks'
import { scan } from '../../src/lib/map/scan'
import type { ScanContext } from '../../src/lib/map/types'

const context: ScanContext = {
  projectRoot: join(import.meta.dirname, 'fixtures', 'elysia-basic'),
  framework: 'elysia',
  projectName: 'elysia-basic-fixture',
  hasEvlog: true,
  verbose: false,
}

describe('elysia adapter', () => {
  it('finds every entry point in the fixture', async () => {
    const adapter = await getFramework('elysia').map()
    const routes = await adapter.extractRoutes(context)

    expect(routes.map(route => `${route.kind} ${route.method ?? '*'} ${route.path} (${route.file})`).sort()).toEqual([
      'api DELETE /orders/:id (src/orders.ts)',
      'api GET /health (src/index.ts)',
      'api GET /orders/:id (src/orders.ts)',
      'api POST /checkout (src/index.ts)',
    ])
  })

  it('judges each handler in a file on its own code', async () => {
    const result = await scan(context)
    const wideEvent = Object.fromEntries(result.map.routes.map(route => [`${route.method} ${route.path}`, route.checks['wide-event']?.status]))

    expect(wideEvent).toEqual({
      'GET /orders/:id': 'pass',
      'DELETE /orders/:id': 'fail',
      'GET /health': 'fail',
      'POST /checkout': 'pass',
    })
  })

  it('suggests a handler that takes log from its context', () => {
    const { shape } = getFramework('elysia')
    const route = { framework: 'elysia', kind: 'api', method: 'PURGE', path: '/cache', file: 'src/index.ts', handler: null } as const
    expect(shape.handler(route, [shape.loggerCall, 'log.set({})'])).toEqual([
      'app.route(\'PURGE\', \'/cache\', async ({ log }) => {',
      '  log.set({})',
      '})',
    ])
  })
})
