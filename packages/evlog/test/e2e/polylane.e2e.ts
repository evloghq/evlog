/**
 * E2E smoke test for the Polylane adapter.
 *
 * A telemetry token can only send events (reading requires a workspace API key
 * and workspace ID), so this is a one-way smoke test: we post a batch to
 * events.polylane.com and verify the ingest endpoint accepts the payload.
 *
 * Required env vars:
 *   - POLYLANE_TELEMETRY_TOKEN (or POLYLANE_API_KEY)
 * Optional:
 *   - POLYLANE_DATASET (defaults to 'evlog-e2e')
 *   - POLYLANE_ENDPOINT (defaults to 'https://events.polylane.com')
 */
import { describe, expect } from 'vitest'
import { sendBatchToPolylane } from '../../src/adapters/polylane'
import { defined } from '../helpers/defined'
import { itWithCorrelationId, makeEvent, readEnv } from './_shared'

const apiKey = readEnv('POLYLANE_TELEMETRY_TOKEN') ?? readEnv('POLYLANE_API_KEY')
const suite = apiKey ? describe : describe.skip
const suiteName = apiKey
  ? 'polylane e2e (smoke)'
  : 'polylane e2e (smoke) (skipped: missing POLYLANE_TELEMETRY_TOKEN or POLYLANE_API_KEY)'

suite(suiteName, () => {
  const dataset = readEnv('POLYLANE_DATASET') ?? 'evlog-e2e'
  const endpoint = readEnv('POLYLANE_ENDPOINT')

  itWithCorrelationId('Polylane events endpoint accepts our JSON batch', async () => {
    const events = (['info', 'warn', 'error'] as const).map(level =>
      makeEvent('polylane-e2e', {
        level,
        action: 'e2e_polylane_smoke',
      }),
    )

    await expect(
      sendBatchToPolylane(events, { apiKey: defined(apiKey, 'Polylane credential'), dataset, endpoint }),
    ).resolves.toBeUndefined()
  }, 30_000)
})
