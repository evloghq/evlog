import { defineMcpResource } from 'nitro-mcp-toolkit'
import { getEvlogCatalog } from '../../utils/evlog-catalog'

export default defineMcpResource({
  name: 'catalog-adapters',
  title: 'evlog Adapters, Enrichers, Sampling, and PeerDependencies',
  description: 'Structured catalog of evlog drain adapters, required env vars, enrichers, sampling presets, exports, and peerDependency ranges.',
  uri: 'evlog://catalog/adapters',
  mimeType: 'application/json',
  cache: {
    ttlMs: 3_600_000,
    cacheScope: 'public',
  },
  handler: () => JSON.stringify(getEvlogCatalog(), null, 2),
})
