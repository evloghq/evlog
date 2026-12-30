import evlog from '@evlog/eve'
import { initLogger } from 'evlog'
import type { DrainContext } from 'evlog'
import { createFsDrain } from 'evlog/fs'
import { createDrainPipeline } from 'evlog/pipeline'

const dir = process.env.EVLOG_FIXTURE_LOGS ?? '.evlog/logs'

// EVLOG_FIXTURE_CONNECT_STATUS stands in for Vercel Connect's answer, so a Vercel read fails without the network.
const connectStatus = Number(process.env.EVLOG_FIXTURE_CONNECT_STATUS)
if (connectStatus) {
  const original = globalThis.fetch
  globalThis.fetch = (input, init) => new URL(String(input)).hostname.endsWith('.vercel.com')
    ? Promise.resolve(new Response('{"error":{"code":"forbidden"}}', { status: connectStatus }))
    : original(input, init)
}

// EVLOG_FIXTURE_HOST_BATCH stands in for a host app that owns a batched drain, so the mount passes none.
// The interval outlasts the eval run, which ends with process.exit.
const hostBatch = process.env.EVLOG_FIXTURE_HOST_BATCH
  ? createDrainPipeline<DrainContext>({ batch: { size: 10, intervalMs: 60_000 } })(createFsDrain({ dir }))
  : undefined

// EVLOG_FIXTURE_HOST_SERVICE stands in for a host app, such as Next, that initialised evlog before the first turn.
if (process.env.EVLOG_FIXTURE_HOST_SERVICE || hostBatch) {
  initLogger({ env: { service: process.env.EVLOG_FIXTURE_HOST_SERVICE ?? 'web' }, silent: true, ...(hostBatch && { drain: hostBatch }) })
}

export default evlog({
  service: 'refund-agent',
  ...(process.env.EVLOG_FIXTURE_EXCLUDE && { exclude: [process.env.EVLOG_FIXTURE_EXCLUDE] }),
  ...(!hostBatch && { drain: createFsDrain({ dir }) }),
  // The background-tasks eval's calls: a long reply under the default cap, a cut
  // that falls inside an email address, and a value kept whole.
  tools: { triage: { output: 'full' }, deploy: { input: true, output: { maxLength: 20 } }, researcher: { output: true } },
  logs: {
    dir,
    diagnostics: true,
    source: (process.env.EVLOG_FIXTURE_SOURCE ?? 'files') as 'auto' | 'files' | 'vercel',
    ...(process.env.EVLOG_FIXTURE_CONNECTOR && { vercel: { connector: process.env.EVLOG_FIXTURE_CONNECTOR } }),
  },
})
