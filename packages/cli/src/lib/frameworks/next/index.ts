import { indent } from '../../map/utils'
import { defineFramework } from '../types'
import type { InitPlanner, MapAdapter } from '../types'

export const next = defineFramework({
  id: 'next',
  label: 'Next.js',
  docs: '/integrate/frameworks/nextjs',
  detect: { deps: ['next'], configs: ['next.config.{ts,js,mjs}'], specificity: 10 },
  accessor: '`useLogger()` from your `lib/evlog.ts` inside a route handler',
  requestLogger: 'explicit',
  shape: {
    loggerCall: 'const log = useLogger()',
    handler(route, body) {
      const inner = body.map(line => indent(1, line))
      if (route.kind === 'middleware') return ['export async function middleware(request: NextRequest) {', ...inner, '}']
      if (route.kind === 'server-action') {
        const name = route.path.replace(/^action:/, '')
        return [name === 'default' ? 'export default async function () {' : `export async function ${name}() {`, ...inner, '}']
      }
      /* A route file has no catch-all export: one with no method export has no handler to wrap. */
      if (route.method === null) return [...body]
      return [`export async function ${route.method}(request: Request) {`, ...inner, '}']
    },
  },
  map: (): Promise<MapAdapter> => import('./map').then(module => module.nextAdapter),
  init: (): Promise<InitPlanner> => import('./init').then(module => module.default),
})
