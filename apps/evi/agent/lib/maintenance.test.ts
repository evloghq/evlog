import { describe, expect, it } from 'vitest'
import { MAINTENANCE_PASSES, maintenancePass } from './maintenance'

describe('maintenancePass', () => {
  it('runs a different pass each consecutive week and cycles through all of them', () => {
    const tuesdays = ['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'].map(day => new Date(`${day}T08:00:00Z`))
    const labels = tuesdays.map(date => maintenancePass(date).label)

    expect(new Set(labels.slice(0, 3)).size).toBe(3)
    expect(labels[3]).toBe(labels[0])
    expect(MAINTENANCE_PASSES.map(pass => pass.label)).toEqual(['Repo health sweep', 'Content pass', 'Self review'])
  })

  it('keeps one pass for the whole ISO week, across a year boundary', () => {
    // 2026-12-28 (Monday) to 2027-01-03 (Sunday) is ISO week 53 of 2026.
    expect(maintenancePass(new Date('2027-01-03T23:00:00Z'))).toBe(maintenancePass(new Date('2026-12-28T00:00:00Z')))
    expect(maintenancePass(new Date('2027-01-04T00:00:00Z'))).not.toBe(maintenancePass(new Date('2027-01-03T23:00:00Z')))
  })
})
