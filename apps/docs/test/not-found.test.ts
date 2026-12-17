import { describe, expect, it } from 'vitest'
import { closestPages } from '../app/utils/navigation'

const pages = ['/start/introduction', '/events', '/events/sampling', '/events/redaction', '/drains/axiom', '/drains/otlp', '/cli', '/cli/init', '/cli/doctor']
  .map(path => ({ path }))
const closest = (path: string) => closestPages(path, pages).map(page => page.path)

describe('pages offered on a 404', () => {
  it('finds a page that moved to another section by its last segment', () => {
    expect(closest('/learn/sampling')[0]).toBe('/events/sampling')
  })

  it('forgives a typo in the last segment before other pages of the section', () => {
    expect(closest('/drains/axoim')).toEqual(['/drains/axiom', '/drains/otlp'])
  })

  it('offers the section when only the section matches', () => {
    expect(closest('/cli/overview')).toEqual(['/cli', '/cli/init', '/cli/doctor'])
  })

  it('offers nothing for a path unlike any page', () => {
    expect(closest('/wp-admin.php')).toEqual([])
  })
})
