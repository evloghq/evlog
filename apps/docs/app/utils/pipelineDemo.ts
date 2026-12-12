export const pipelineDemoDefaults = { outage: true, maxBufferSize: 4 }

// Empty arrivals mark the two retries, with the same jitter draw (0.5) on each run.
const timeline = [
  { at: 0, arrivals: [1, 2] },
  { at: 250, arrivals: [3, 4] },
  { at: 750, arrivals: [5, 6] },
  { at: 1000, arrivals: [] },
  { at: 1500, arrivals: [7] },
  { at: 2000, arrivals: [8] },
  { at: 2500, arrivals: [] },
]

export function pipelineDemo(outage: boolean, maxBufferSize: number) {
  const waiting: number[] = []
  const delivered: number[] = []
  const dropped: number[] = []
  let retrying: number[] = []

  return timeline.map(({ at, arrivals }) => {
    waiting.push(...arrivals)
    const overflow = waiting.splice(0, Math.max(0, waiting.length - maxBufferSize))
    dropped.push(...overflow)

    const batches: number[][] = []
    const retry = !arrivals.length && retrying.length > 0
    if (retry || (!retrying.length && waiting.length >= 2)) {
      const batch = retry ? retrying : waiting.splice(0, 2)
      batches.push(batch)
      if (outage && at >= 250 && at < 2500) {
        retrying = batch
      } else {
        retrying = []
        // A successful flush takes the whole backlog, including a partial last batch.
        while (waiting.length) batches.push(waiting.splice(0, 2))
        delivered.push(...batches.flat())
      }
    }

    return {
      at, arrivals, batches, retry, overflow,
      status: batches.length ? (retrying.length ? 503 : 200) : undefined,
      retrying, waiting: [...waiting], delivered: [...delivered], dropped: [...dropped],
    }
  })
}
