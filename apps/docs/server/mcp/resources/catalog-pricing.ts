import { defineMcpResource } from 'nitro-mcp-toolkit'
import {
  EVLOG_EVENT_BYTES,
  LOG_COST_PROVIDERS,
  PINO_LINE_BYTES,
  PRICES_READ_ON,
} from '../../../app/utils/log-cost'

export default defineMcpResource({
  name: 'catalog-pricing',
  title: 'evlog Log Cost Model & Provider Rates',
  description: 'Measured pino vs evlog serialized byte counts and published log provider list rates.',
  uri: 'evlog://catalog/pricing',
  mimeType: 'application/json',
  cache: {
    ttlMs: 86_400_000,
    cacheScope: 'public',
  },
  handler: () => JSON.stringify({
    pricesReadOn: PRICES_READ_ON,
    pinoLineBytes: PINO_LINE_BYTES,
    evlogEventBytes: EVLOG_EVENT_BYTES,
    providers: LOG_COST_PROVIDERS.map(({ id, name, perGb, perMillionIndexed, note }) => ({
      id,
      name,
      perGb,
      perMillionIndexed,
      note,
    })),
  }, null, 2),
})
