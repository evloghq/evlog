import { describe, expect, it } from 'vitest'
import { MAINTENANCE_PASSES, maintenancePass } from './maintenance'

function tuesdays(from: string, count: number) {
  const start = new Date(`${from}T08:00:00Z`).getTime()
  return Array.from({ length: count }, (_, i) => new Date(start + i * 7 * 86_400_000))
}

describe('maintenancePass', () => {
  it('runs every pass once in any three consecutive weeks, across year ends', () => {
    // Spans the 52-week year end of 2025 and the 53-week year end of 2026.
    const runs = [...tuesdays('2025-11-25', 12), ...tuesdays('2026-11-24', 12)]
    const labels = runs.map(date => maintenancePass(date).label)
    for (let i = 0; i + 3 <= 12; i++) {
      expect(new Set(labels.slice(i, i + 3)).size, runs[i]!.toISOString()).toBe(3)
      expect(new Set(labels.slice(12 + i, 12 + i + 3)).size, runs[12 + i]!.toISOString()).toBe(3)
    }
    expect(MAINTENANCE_PASSES.map(pass => pass.label)).toEqual(['Repo health sweep', 'Content pass', 'Self review'])
  })

  it('keeps one pass from Monday to Sunday', () => {
    expect(maintenancePass(new Date('2027-01-03T23:59:59Z'))).toBe(maintenancePass(new Date('2026-12-28T00:00:00Z')))
    expect(maintenancePass(new Date('2027-01-04T00:00:00Z'))).not.toBe(maintenancePass(new Date('2027-01-03T23:59:59Z')))
  })
})
