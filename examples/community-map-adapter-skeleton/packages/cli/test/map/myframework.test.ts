import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getFramework } from '../../src/lib/frameworks'
import { scan } from '../../src/lib/map/scan'
import type { ScanContext } from '../../src/lib/map/types'

const context: ScanContext = {
  projectRoot: join(import.meta.dirname, 'fixtures', 'myframework-basic'),
  framework: 'myframework',
  projectName: 'myframework-basic-fixture',
  hasEvlog: true,
  verbose: false,
}

describe('myframework adapter', () => {
  it('finds every entry point in the fixture', async () => {
    const adapter = await getFramework('myframework').map()
    const routes = await adapter.extractRoutes(context)

    expect(routes.map(route => `${route.kind} ${route.method ?? '*'} ${route.path} (${route.file})`).sort()).toEqual([
      'api DELETE /orders/:id (src/routes/orders/[id].ts)',
      'api GET /health (src/routes/health.ts)',
      'api GET /orders/:id (src/routes/orders/[id].ts)',
    ])
  })

  it('judges each handler in a file on its own code', async () => {
    const result = await scan(context)
    const wideEvent = Object.fromEntries(result.map.routes.map(route => [`${route.kind} ${route.method} ${route.path}`, route.checks['wide-event']?.status]))

    expect(wideEvent).toEqual({
      'api GET /orders/:id': 'pass',
      'api DELETE /orders/:id': 'fail',
      'api GET /health': 'fail',
    })
  })
})
