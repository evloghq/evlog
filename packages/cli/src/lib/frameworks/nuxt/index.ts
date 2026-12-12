import type { RawRouteEntry } from '../../map/types'
import { indent } from '../../map/utils'
import { defineFramework } from '../types'
import type { InitPlanner, MapAdapter } from '../types'

/** The h3 handler Nuxt and Nitro share. */
export function eventHandlerShape(_route: RawRouteEntry, body: readonly string[]): string[] {
  return ['export default defineEventHandler(async (event) => {', ...body.map(line => indent(1, line)), '})']
}

export const nuxt = defineFramework({
  id: 'nuxt',
  label: 'Nuxt',
  docs: '/integrate/frameworks/nuxt',
  detect: { deps: ['nuxt'], configs: ['nuxt.config.{ts,js,mjs}'], specificity: 10 },
  accessor: '`useLogger(event)` (auto-imported) inside a `server/api` handler',
  requestLogger: 'ambient',
  evlogAutoImports: ['useLogger', 'log', 'createEvlogError'],
  shape: { loggerCall: 'const log = useLogger(event)', handler: eventHandlerShape },
  map: (): Promise<MapAdapter> => import('./map').then(module => module.nuxtAdapter),
  init: (): Promise<InitPlanner> => import('./init').then(module => module.default),
})
