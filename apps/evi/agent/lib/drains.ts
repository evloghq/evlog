import type { DrainContext } from 'evlog'
import type { DrainPipelineOptions } from 'evlog/pipeline'
import { createFsDrain } from 'evlog/fs'
import { createDrainPipeline } from 'evlog/pipeline'
import { createPostHogDrain } from 'evlog/posthog'

type Destination = (batch: DrainContext[]) => void | Promise<void>

/**
 * Fan one wide event out to several destinations, each with its own pipeline
 * so a rejected send is retried against that destination alone.
 *
 * Returns `undefined` when there is no destination.
 */
export function createFanOutDrain(
  destinations: readonly Destination[],
  options?: DrainPipelineOptions<DrainContext>,
): ((ctx: DrainContext) => void) | undefined {
  if (destinations.length === 0) return undefined

  const pipelines = destinations.map(destination =>
    createDrainPipeline<DrainContext>(options)(destination),
  )

  return (ctx) => {
    for (const pipeline of pipelines) pipeline(ctx)
  }
}

/**
 * Where Evi's wide events go, under the given PostHog event name. Undefined
 * when there is no destination.
 */
export function eventDrain(eventName: string) {
  return createFanOutDrain([
    // The fs drain needs a writable filesystem, which Vercel only offers under /tmp.
    ...(process.env.VERCEL ? [] : [createFsDrain()]),
    // Events, not Logs: at a few dozen turns a day the per-GB saving is
    // irrelevant and only events can be charted and alerted on.
    ...(process.env.POSTHOG_API_KEY
      ? [createPostHogDrain({ mode: 'events', eventName, distinctIdField: 'eve.caller.principalId', recordShape: 'compact' })]
      : []),
  ], { batch: { size: 5, intervalMs: 2000 } })
}
