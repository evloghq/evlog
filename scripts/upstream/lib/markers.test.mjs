import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { markerTarget, parseMarkers, parsePins } from './markers.mjs'

describe('parseMarkers', () => {
  it('reads package, path, declaration, pointer, URL, and quote from line and JSDoc comments', () => {
    const markers = parseMarkers(`
// @upstream npm:@sentry/core packages/core/src/utils/ratelimit.ts#updateRateLimits
/**
 * @upstream npm:@datadog/datadog-api-client .generator/openapi.yaml#/paths/~1api~1v2~1logs/post "at most 1000 entries"
 * @upstream https://example.com/docs "is hosted at"
 * @see https://example.com/not-a-marker
 */
// @upstream npm:posthog-node packages/node/src/client.ts
`, 'a.ts')
    expect(markers).toEqual([
      { file: 'a.ts', line: 2, kind: 'npm', package: '@sentry/core', path: 'packages/core/src/utils/ratelimit.ts', symbol: 'updateRateLimits', pointer: null, quote: null },
      { file: 'a.ts', line: 4, kind: 'npm', package: '@datadog/datadog-api-client', path: '.generator/openapi.yaml', symbol: null, pointer: '/paths/~1api~1v2~1logs/post', quote: 'at most 1000 entries' },
      { file: 'a.ts', line: 5, kind: 'doc', url: 'https://example.com/docs', quote: 'is hosted at' },
      { file: 'a.ts', line: 8, kind: 'npm', package: 'posthog-node', path: 'packages/node/src/client.ts', symbol: null, pointer: null, quote: null },
    ])
    expect(markers.map(markerTarget)).toEqual([
      'npm:@sentry/core packages/core/src/utils/ratelimit.ts#updateRateLimits',
      'npm:@datadog/datadog-api-client .generator/openapi.yaml#/paths/~1api~1v2~1logs/post',
      'https://example.com/docs',
      'npm:posthog-node packages/node/src/client.ts',
    ])
  })
})

describe('parsePins', () => {
  const rows = parsePins(readFileSync(resolve(import.meta.dirname, '../../../.agents/skills/create-adapter/references/upstream-alignment.md'), 'utf8'))
  const row = file => rows.find(r => r.files.includes(file))

  it('reads the client package and the pin of each adapter row in the real table', () => {
    expect(row('sentry.ts')).toMatchObject({ package: '@sentry/core', pin: { package: '@sentry/core', version: expect.stringMatching(/^\d+\.\d+\.\d+/) } })
    expect(row('otlp-protobuf.ts')).toMatchObject({ files: ['otlp.ts', 'otlp-protobuf.ts'], package: '@opentelemetry/exporter-logs-otlp-http' })
  })

  it('names no package for a client that is not on npm and no pin for an unset row', () => {
    expect(row('loki.ts').package).toBeNull()
    expect(row('sazabi.ts').package).toBeNull()
    expect(row('clickhouse.ts').pin).toBeNull()
  })

  it('ignores the per-request limits table', () => {
    expect(rows.filter(r => r.files.includes('datadog.ts'))).toHaveLength(1)
  })
})
