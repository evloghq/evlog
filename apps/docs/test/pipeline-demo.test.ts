import { createDrainPipeline } from 'evlog/pipeline'
import { DrainDeliveryError } from 'evlog/toolkit'
import { afterEach, expect, it, vi } from 'vitest'
import { pipelineDemo, pipelineDemoDefaults } from '../app/utils/pipelineDemo'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('shows two 503s and all eight events delivered in the initial run', () => {
  const steps = pipelineDemo(pipelineDemoDefaults.outage, pipelineDemoDefaults.maxBufferSize)
  expect(steps.filter(step => step.status === 503).map(step => step.at)).toEqual([250, 1000])
  expect(steps.find(step => step.at === 2000)).toMatchObject({
    retrying: [3, 4], waiting: [5, 6, 7, 8], delivered: [1, 2], dropped: [],
  })
  expect(pipelineDemoDefaults.maxBufferSize).toBe(4)
  expect(steps.at(-1)).toMatchObject({
    at: 2500, retry: true, status: 200, batches: [[3, 4], [5, 6], [7, 8]],
    delivered: [1, 2, 3, 4, 5, 6, 7, 8], dropped: [],
  })
})

it.each([
  { outage: false, capacity: 2, lost: [] },
  { outage: false, capacity: 3, lost: [] },
  { outage: false, capacity: 4, lost: [] },
  { outage: true, capacity: 2, lost: [5, 6] },
  { outage: true, capacity: 3, lost: [5] },
  { outage: true, capacity: 4, lost: [] },
])('matches the pipeline at each step with outage=$outage and maxBufferSize=$capacity', async ({ outage, capacity, lost }) => {
  vi.useFakeTimers({ now: 0 })
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  const attempts: { at: number, batch: number[], status: number }[] = []
  const delivered: number[] = []
  const dropped: number[] = []
  let retrying: number[] = []
  const drain = createDrainPipeline<number>({
    batch: { size: 2 },
    maxBufferSize: capacity,
    onDropped(events, _, reason) {
      expect(reason).toBe('buffer-full')
      dropped.push(...events)
    },
  })((batch) => {
    const at = Date.now()
    const unavailable = outage && at >= 250 && at < 2500
    attempts.push({ at, batch, status: unavailable ? 503 : 200 })
    if (unavailable) {
      retrying = batch
      throw new DrainDeliveryError('Unavailable', { status: 503, retryable: true })
    }
    retrying = []
    delivered.push(...batch)
  })

  const arrived: number[] = []
  for (const step of pipelineDemo(outage, capacity)) {
    await vi.advanceTimersByTimeAsync(step.at - Date.now())
    const previousDrops = dropped.length
    step.arrivals.forEach(drain)
    arrived.push(...step.arrivals)
    await vi.advanceTimersByTimeAsync(0)

    expect(attempts.splice(0)).toEqual(step.batches.map(batch => ({ at: step.at, batch, status: step.status })))
    expect(step.delivered).toEqual(delivered)
    expect(step.overflow).toEqual(dropped.slice(previousDrops))
    expect(step.dropped).toEqual(dropped)
    expect(step.retrying).toEqual(retrying)
    expect(step.waiting).toHaveLength(drain.pending)
    const outside = [...delivered, ...dropped, ...retrying]
    expect(step.waiting).toEqual(arrived.filter(id => !outside.includes(id)))
  }
  expect(arrived).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  expect(dropped).toEqual(lost)
  expect(drain.stats().delivered).toBe(8 - lost.length)
  expect(drain.stats().dropped['buffer-full']).toBe(lost.length)
})
