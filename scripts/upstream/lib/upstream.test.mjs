import { describe, expect, it } from 'vitest'
import { compareVersions } from './upstream.mjs'

describe('compareVersions', () => {
  it('orders versions numerically, with a prerelease before its release', () => {
    expect(['1.10.0', '0.91.0', '1.9.2', '1.10.0-beta.1'].sort(compareVersions)).toEqual(['0.91.0', '1.9.2', '1.10.0-beta.1', '1.10.0'])
  })

  it('orders prereleases by SemVer: a longer identifier list wins, numeric identifiers sort before words', () => {
    expect(['1.0.0-rc.1', '1.0.0-rc', '1.0.0'].sort(compareVersions)).toEqual(['1.0.0-rc', '1.0.0-rc.1', '1.0.0'])
    expect(['1.0.0-beta', '1.0.0-2', '1.0.0-beta.11', '1.0.0-beta.2'].sort(compareVersions)).toEqual(['1.0.0-2', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11'])
  })
})
