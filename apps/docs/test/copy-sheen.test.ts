import { describe, expect, it } from 'vitest'
import { pulseDetent, pulseMetrics } from '../app/utils/copy-sheen'

describe('pulseDetent', () => {
  it('returns 0 outside the opening detent window', () => {
    expect(pulseDetent(-0.05)).toBe(0)
    expect(pulseDetent(0.48)).toBe(0)
    expect(pulseDetent(0.9)).toBe(0)
  })

  it('peaks cleanly at the midpoint of the detent window and returns to 0', () => {
    expect(pulseDetent(0)).toBeCloseTo(0, 6)
    expect(pulseDetent(0.24)).toBeCloseTo(1, 6)
    expect(pulseDetent(0.47)).toBeLessThan(0.02)
  })
})

describe('pulseMetrics', () => {
  it('keeps single-line blocks snappy and calms tall blocks with lower detent and balanced aspect', () => {
    const single = pulseMetrics(640, 88)
    const tall = pulseMetrics(640, 420)

    expect(single.duration).toBe(430)
    expect(single.aspectY).toBe(1)
    expect(tall.duration).toBeGreaterThan(single.duration)
    expect(tall.aspectY).toBeCloseTo(0.72, 5)
    expect(single.detent).toBeLessThanOrEqual(0.0045)
  })
})
