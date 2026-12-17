import { describe, expect, it, vi } from 'vitest'
import { createRackWheel } from '../app/utils/landing/rack-wheel'

describe('rack wheel gestures', () => {
  it('ignores an empty trackpad event before the first movement', () => {
    const wheel = createRackWheel()
    const event = { preventDefault: vi.fn(), deltaMode: 0, deltaX: 0, deltaY: 0, timeStamp: 0 }
    expect(wheel(event, true)).toBe(0)
    expect(wheel({ ...event, timeStamp: 12, deltaY: 72 }, true)).toBe(1)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
  })

  it('responds to consecutive wheel notches and a reversal over the same card', () => {
    const wheel = createRackWheel()
    const preventDefault = vi.fn()
    const steps = [100, 100, 100, -100].map((deltaY, i) =>
      wheel({ preventDefault, deltaMode: 0, deltaX: 0, deltaY, timeStamp: i * 125 }, true))
    expect(steps).toEqual([1, 1, 1, -1])
    expect(preventDefault).toHaveBeenCalledTimes(4)
  })

  it('accumulates small wheel notches without carrying them across a pause', () => {
    const wheel = createRackWheel()
    const steps = [0, 400, 510, 620, 730].map(timeStamp =>
      wheel({ preventDefault: vi.fn(), deltaMode: 0, deltaX: 0, deltaY: 40, timeStamp }, true))
    expect(steps).toEqual([0, 0, 1, 0, 1])
  })

  it('keeps advancing at a readable pace during sustained wheel input', () => {
    const wheel = createRackWheel()
    const steps = Array.from({ length: 12 }, (_, i) =>
      wheel({ preventDefault: vi.fn(), deltaMode: 0, deltaX: 0, deltaY: 100, timeStamp: i * 50 }, true))
    expect(steps.filter(Boolean)).toEqual([1, 1, 1])
  })

  it('follows a slow trackpad reversal even when each delta is smaller than five pixels', () => {
    const wheel = createRackWheel()
    const deltas = [72, 38, 13, 3, ...Array.from({ length: 18 }, () => -4)]
    const steps = deltas.map((deltaY, i) =>
      wheel({ preventDefault: vi.fn(), deltaMode: 0, deltaX: 0, deltaY, timeStamp: i * 16 }, true))
    expect(steps.filter(Boolean)).toEqual([1, -1])
  })

  it('detects another swipe during the tail of a fling without stepping through its momentum', () => {
    const wheel = createRackWheel()
    const deltas = [12, 30, 56, 105, 97, 71, 54, 30, 16, 8, 4, 2, 10, 26, 48, 39, 25, 10, 6, -9, -28, -45]
    const steps = deltas.map((deltaY, i) =>
      wheel({ preventDefault: vi.fn(), deltaMode: 0, deltaX: 0, deltaY, timeStamp: i * 16 }, true))
    expect(steps.filter(Boolean)).toEqual([1, 1, -1])
  })

  it('holds the page through diagonal momentum and bounce after reaching the last example', () => {
    const wheel = createRackWheel()
    const preventDefault = vi.fn()
    const event = { preventDefault, deltaMode: 0, deltaX: 0, deltaY: 55, timeStamp: 0 }
    expect(wheel(event, true)).toBe(0)
    expect(wheel({ ...event, timeStamp: 20 }, true)).toBe(1)
    expect(wheel({ ...event, timeStamp: 40, deltaX: 17, deltaY: 9 }, false)).toBe(0)
    expect(wheel({ ...event, timeStamp: 55, deltaY: -1 }, true)).toBe(0)
    expect(wheel({ ...event, timeStamp: 75, deltaY: 90 }, false)).toBe(0)
    expect(preventDefault).toHaveBeenCalledTimes(5)

    expect(wheel({ ...event, timeStamp: 500 }, false)).toBe(0)
    expect(preventDefault).toHaveBeenCalledTimes(5)
    expect(wheel({ ...event, timeStamp: 900, deltaMode: 1, deltaY: -3 }, true)).toBe(-1)
  })

  it('leaves a page gesture alone when the screen moves under the pointer', () => {
    const wheel = createRackWheel()
    const preventDefault = vi.fn()
    const event = { preventDefault, deltaMode: 0, deltaX: 0, deltaY: 120, timeStamp: 0 }
    expect(wheel(event, false)).toBe(0)
    expect(wheel({ ...event, timeStamp: 16 }, true)).toBe(0)
    expect(preventDefault).not.toHaveBeenCalled()
  })
})
