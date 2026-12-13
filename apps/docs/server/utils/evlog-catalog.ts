import evlogPkg from 'evlog/package.json' with { type: 'json' }
import { DESTINATIONS, ENRICHERS, SAMPLING_PRESETS } from '../../../../packages/cli/src/lib/init/catalog'

const OPTIONAL_ENV_VARS = new Set(['OTEL_SERVICE_NAME', 'POSTHOG_HOST', 'DATADOG_SITE'])

export interface CatalogAdapterEnv {
  name: string
  hint: string
  required: boolean
}

export interface EvlogCatalogSnapshot {
  version: string
  engines: {
    v2Node: string
    v3Node: string
  }
  peerDependencies: Record<string, string>
  exports: string[]
  destinations: Array<{
    id: string
    label: string
    hint: string
    specifier: string | null
    factory: string | null
    env: CatalogAdapterEnv[]
    docs: string
    productionSafe: boolean
  }>
  enrichers: typeof ENRICHERS
  samplingPresets: typeof SAMPLING_PRESETS
}

/** Structured evlog catalog derived directly from `evlog/package.json` and `@evlog/cli`'s init catalog. */
export function getEvlogCatalog(): EvlogCatalogSnapshot {
  return {
    version: evlogPkg.version,
    engines: {
      v2Node: evlogPkg.engines?.node ?? '>=18.0.0',
      v3Node: '>=22.0.0',
    },
    peerDependencies: evlogPkg.peerDependencies,
    exports: Object.keys(evlogPkg.exports),
    destinations: DESTINATIONS.map(destination => ({
      id: destination.id,
      label: destination.label,
      hint: destination.hint,
      specifier: destination.specifier,
      factory: destination.factory,
      env: destination.env.map(item => ({
        name: item.name,
        hint: item.hint,
        required: !OPTIONAL_ENV_VARS.has(item.name),
      })),
      docs: destination.docs,
      productionSafe: destination.productionSafe,
    })),
    enrichers: ENRICHERS,
    samplingPresets: SAMPLING_PRESETS,
  }
}
