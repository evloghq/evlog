import { indent } from '../../map/utils'
import { defineFramework } from '../types'
import type { InitPlanner, MapAdapter } from '../types'

export const sveltekit = defineFramework({
  id: 'sveltekit',
  label: 'SvelteKit',
  docs: '/integrate/frameworks/sveltekit',
  detect: { deps: ['@sveltejs/kit'], specificity: 10 },
  accessor: '`event.locals.log`, or `useLogger()` from `evlog/sveltekit` below the handler',
  requestLogger: 'explicit',
  requestLoggerMembers: ['log'],
  shape: {
    loggerCall: 'const log = useLogger()',
    handler(route, body) {
      const inner = body.map(line => indent(1, line))
      const remote = route.path.startsWith('remote:') ? route.path.split('#')[1] : undefined
      if (remote) return [`export const ${remote} = ${route.method === 'GET' ? 'query' : 'command'}(async () => {`, ...inner, '})']
      if (route.kind === 'server-action') {
        const action = /\?\/([^/]+)$/.exec(route.path)?.[1] ?? 'default'
        return [`${/^[A-Z_$][\w$]*$/i.test(action) ? action : JSON.stringify(action)}: async (event) => {`, ...inner, '},']
      }
      if (route.kind === 'middleware') return ['export const handle: Handle = async ({ event, resolve }) => {', ...inner, indent(1, 'return resolve(event)'), '}']
      if (/\+(?:page|layout)\.server\.[jt]s$/.test(route.file)) return ['export const load = async (event) => {', ...inner, '}']
      return [`export const ${route.method ?? 'POST'}: RequestHandler = async (event) => {`, ...inner, '}']
    },
  },
  // errors.ts reads the framework registry while loading, so it can only be imported lazily here.
  map: (): Promise<MapAdapter> => import('../../errors').then(({ cliErrors }) => Promise.reject(cliErrors.MAP_FRAMEWORK_UNSUPPORTED({ framework: 'SvelteKit' }))),
  init: (): Promise<InitPlanner> => import('./init').then(module => module.default),
})
