import { indent } from '../../map/utils'
import { defineFramework } from '../types'
import type { MapAdapter } from '../types'

export const myframework = defineFramework({
  id: 'myframework',
  label: 'MyFramework',
  docs: '/integrate/frameworks/myframework',
  detect: { deps: ['myframework'], specificity: 10 },
  accessor: '`useLogger()` from `evlog/myframework` inside a route handler',
  requestLogger: 'explicit',
  shape: {
    loggerCall: 'const log = useLogger()',
    handler(route, body) {
      /* MyFramework has no catch-all export: a route file with no method export has no handler to wrap. */
      if (route.method === null) return [...body]
      return [`export async function ${route.method}(request: Request) {`, ...body.map(line => indent(1, line)), '}']
    },
  },
  map: (): Promise<MapAdapter> => import('./map').then(module => module.myframeworkAdapter),
})
