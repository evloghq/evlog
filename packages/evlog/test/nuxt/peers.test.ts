import { describe, expect, it } from 'vitest'
import pkg from '../../package.json' with { type: 'json' }

describe('Nuxt peer dependencies', () => {
  it('accepts Nuxt 5 nightlies as an optional kit peer', () => {
    expect(pkg.peerDependencies['@nuxt/kit']).toContain('^5.0.0-0')
    expect(pkg.peerDependenciesMeta['@nuxt/kit'].optional).toBe(true)
  })

  it('keeps the FetchError type dependency out of consumer installs', () => {
    expect(pkg.peerDependencies).not.toHaveProperty('ofetch')
    expect(pkg.peerDependenciesMeta).not.toHaveProperty('ofetch')
    expect(pkg.devDependencies).toHaveProperty('ofetch')
  })
})
