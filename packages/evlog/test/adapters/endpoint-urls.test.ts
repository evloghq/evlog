import { describe, it } from 'vitest'
import { resolveClickHouseUrl } from '../../src/adapters/clickhouse'
import { resolveDatadogIntakeUrl } from '../../src/adapters/datadog'
import { resolveLokiPushUrl } from '../../src/adapters/loki'
import { resolvePolylaneUrl } from '../../src/adapters/polylane'
import { toSazabiOTLPEndpoint } from '../../src/adapters/sazabi'
import { expectLinearTime } from '../helpers/timers'

describe('drain endpoint URLs', () => {
  it('trim trailing slashes in linear time', () => {
    const endpoint = (n: number) => `https://in.example.com${'/'.repeat(4_096 * n)}x`
    const resolvers: Array<[string, (url: string) => string]> = [
      ['clickhouse', url => resolveClickHouseUrl({ endpoint: url })],
      ['datadog intakeUrl', url => resolveDatadogIntakeUrl({ intakeUrl: url })],
      ['datadog site', url => resolveDatadogIntakeUrl({ site: url })],
      ['loki', resolveLokiPushUrl],
      ['polylane', url => resolvePolylaneUrl({ endpoint: url })],
      ['sazabi', toSazabiOTLPEndpoint],
    ]
    for (const [name, resolve] of resolvers) {
      expectLinearTime(resolve, endpoint, name)
    }
  })
})
