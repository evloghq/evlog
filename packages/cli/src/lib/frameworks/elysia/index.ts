import { indent } from '../../map/utils'
import { defineFramework } from '../types'
import type { MapAdapter } from '../types'

/** Elysia route methods → HTTP verb; `all` matches every method. */
export const ELYSIA_METHODS: ReadonlyMap<string, string | null> = new Map([
  ['get', 'GET'],
  ['post', 'POST'],
  ['put', 'PUT'],
  ['patch', 'PATCH'],
  ['delete', 'DELETE'],
  ['options', 'OPTIONS'],
  ['head', 'HEAD'],
  ['all', null],
])

/** Verbs with an `app.<verb>()` shorthand; anything else registers via `app.route()`. */
const SHORTHAND_VERBS = new Set([...ELYSIA_METHODS.values()].filter((verb): verb is string => verb !== null))

const LOGGER_CALL = 'const log = useLogger()'

export const elysia = defineFramework({
  id: 'elysia',
  label: 'Elysia',
  docs: '/integrate/frameworks/elysia',
  detect: { deps: ['elysia'], specificity: 10 },
  accessor: '`log` from the route context, or `useLogger()` from `evlog/elysia` below the handler',
  requestLogger: 'explicit',
  requestLoggerMembers: ['log'],
  shape: {
    loggerCall: LOGGER_CALL,
    handler(route, body) {
      const open = route.method === null || SHORTHAND_VERBS.has(route.method)
        ? `app.${(route.method ?? 'all').toLowerCase()}('${route.path}', async ({ log }) => {`
        : `app.route('${route.method}', '${route.path}', async ({ log }) => {`
      /* The handler takes `log` from its context, so it does not also call `useLogger()`. */
      return [open, ...body.filter(line => line !== LOGGER_CALL).map(line => indent(1, line)), '})']
    },
  },
  map: (): Promise<MapAdapter> => import('./map').then(module => module.default),
})
