import { describe, expect, it } from 'vitest'
import { compareVersions } from './upstream.mjs'

describe('compareVersions', () => {
  it('orders versions numerically, with a prerelease before its release', () => {
    expect(['1.10.0', '0.91.0', '1.9.2', '1.10.0-beta.1'].sort(compareVersions)).toEqual(['0.91.0', '1.9.2', '1.10.0-beta.1', '1.10.0'])
  })
})
