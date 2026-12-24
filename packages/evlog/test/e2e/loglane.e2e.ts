/**
 * E2E smoke test for the Loglane adapter.
 *
 * An ingest token can only send events (reading takes an API key and a
 * workspace ID), so this is a one-way smoke test: we post a batch and verify
 * the events endpoint accepts it.
 *
 * Required env vars:
 *   - LOGLANE_INGEST_TOKEN
 * Optional:
 *   - LOGLANE_DATASET (defaults to 'evlog-e2e')
 *   - LOGLANE_INGEST_URL (defaults to 'https://events.loglane.dev')
 */
import { describe, expect } from 'vitest'
import { sendBatchToLoglane } from '../../src/adapters/loglane'
import { defined } from '../helpers/defined'
import { itWithCorrelationId, makeEvent, readEnv } from './_shared'

const apiKey = readEnv('LOGLANE_INGEST_TOKEN')
const suite = apiKey ? describe : describe.skip
const suiteName = apiKey
  ? 'loglane e2e (smoke)'
  : 'loglane e2e (smoke) (skipped: missing LOGLANE_INGEST_TOKEN)'

suite(suiteName, () => {
  const dataset = readEnv('LOGLANE_DATASET') ?? 'evlog-e2e'
  const endpoint = readEnv('LOGLANE_INGEST_URL')

  itWithCorrelationId('Loglane events endpoint accepts our JSON batch', async () => {
    const events = (['info', 'warn', 'error'] as const).map(level =>
      makeEvent('loglane-e2e', {
        level,
        action: 'e2e_loglane_smoke',
      }),
    )

    await expect(
      sendBatchToLoglane(events, { apiKey: defined(apiKey, 'Loglane credential'), dataset, endpoint }),
    ).resolves.toBeUndefined()
  }, 30_000)
})
