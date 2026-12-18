import { indent } from '../../map/utils'
import { defineFramework } from '../types'
import type { InitPlanner, MapAdapter } from '../types'

/** The callback each remote function flavour takes without a validator; `query.batch` has to have one. */
const REMOTE_CALLBACKS: Record<string, string> = {
  'query.batch': '\'unchecked\', async (args) =>',
  'query.live': 'async function* ()',
}

const LOGGER_CALL = 'const log = useLogger()'

export const sveltekit = defineFramework({
  id: 'sveltekit',
  label: 'SvelteKit',
  docs: '/integrate/frameworks/sveltekit',
  detect: { deps: ['@sveltejs/kit'], specificity: 10 },
  accessor: '`event.locals.log`, or `useLogger()` from `evlog/sveltekit` below the handler',
  requestLogger: 'explicit',
  requestLoggerMembers: ['log'],
  shape: {
    loggerCall: LOGGER_CALL,
    handler(route, body) {
      const remote = /^(query(?:\.batch|\.live)?|form|command|prerender):[^#]*#(.+)$/.exec(route.path)
      // A remote function takes no event, so it keeps `useLogger()`; every other handler has the event in reach.
      const inner = body.map(line => indent(1, !remote && line === LOGGER_CALL ? 'const log = event.locals.log' : line))
      if (remote) return [`export const ${remote[2]} = ${remote[1]}(${REMOTE_CALLBACKS[remote[1]!] ?? 'async () =>'} {`, ...inner, '})']
      if (route.kind === 'server-action') {
        // `[[lang]]` also writes `?/` into the path, so only a segment past the route's own directory is an action name.
        const routeSegments = route.file.replace(/^src\/routes\//, '').split('/').slice(0, -1).filter(segment => segment && !/^\(.*\)$/.test(segment)).length
        const segments = route.path.split('/').filter(Boolean)
        const action = segments.length > routeSegments ? segments.at(-1)! : 'default'
        return [`${/^[A-Z_$][\w$]*$/i.test(action) ? action : JSON.stringify(action)}: async (event) => {`, ...inner, '},']
      }
      if (route.kind === 'middleware') return ['export const handle: Handle = async ({ event, resolve }) => {', ...inner, indent(1, 'return resolve(event)'), '}']
      if (/\+(?:page|layout)\.server\.[jt]s$/.test(route.file)) return ['export const load = async (event) => {', ...inner, '}']
      return [`export const ${route.method ?? 'fallback'}: RequestHandler = async (event) => {`, ...inner, '}']
    },
  },
  map: (): Promise<MapAdapter> => import('./map').then(module => module.sveltekitAdapter),
  init: (): Promise<InitPlanner> => import('./init').then(module => module.default),
})
