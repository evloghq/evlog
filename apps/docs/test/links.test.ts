import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { examples } from '../app/utils/landing/examples'

const contentDir = resolve(import.meta.dirname, '../content')
const files = readdirSync(contentDir, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.md'))

/** The URL a content file is served at: numeric prefixes dropped, an index file standing for its directory. */
function routeOf(file: string) {
  const segments = file.replace(/\.md$/, '').split('/').map(segment => segment.replace(/^\d+\./, ''))
  if (segments.at(-1) === 'index') segments.pop()
  return `/${segments.join('/')}`
}

const routes = new Set(files.map(routeOf))

describe('landing navigation', () => {
  const landing = resolve(import.meta.dirname, '../app/components/landing')
  const header = readFileSync(resolve(landing, 'LandingHeader.vue'), 'utf8')

  it('gives each section a distinct use case in page order', () => {
    const page = readFileSync(resolve(import.meta.dirname, '../app/pages/index.vue'), 'utf8')
    const sections = [...page.matchAll(/<(Landing\w+)\b/g)].flatMap(([, component]) => {
      const source = readFileSync(resolve(landing, `${component}.vue`), 'utf8')
      const topic = source.match(/<LandingTopic topic="([^"]+)"/)?.[1]
      if (!topic) return []
      expect(source).toContain(`<section id="${topic}"`)
      return [topic]
    })
    expect(Object.keys(examples)).toEqual(sections)
    const labels = Object.values(examples).map(example => example.useCase.trim())
    expect(labels).not.toContain('')
    expect(new Set(labels).size).toBe(sections.length)
  })

  it('links to existing documentation', () => {
    const paths = [...header.matchAll(/to: '([^']+)'/g)].map(([, path]) => path!)
    expect(paths.length).toBeGreaterThan(0)
    const footer = readFileSync(resolve(landing, 'LandingClose.vue'), 'utf8')
    const actions = readFileSync(resolve(landing, 'LandingActions.vue'), 'utf8')
    const setup = [...actions.matchAll(/to="([^"]+)"/g)].map(([, path]) => path!)
    expect(setup).toContain('/start/quick-start')
    paths.push(...setup)
    for (const [, path] of footer.matchAll(/to: '(\/[^']+)'/g)) {
      if (path !== '/llms.txt') paths.push(path!)
    }
    paths.push(...Object.values(examples).map(example => example.to))
    expect(paths.filter(path => !routes.has(path))).toEqual([])
  })
})

describe('docs MCP tool examples', () => {
  const tool = readFileSync(resolve(import.meta.dirname, '../server/mcp/tools/get-page.ts'), 'utf8')
  const paths = [...tool.matchAll(/e\.g\. (\/[\w/-]+)/g)].map(([, path]) => path!)
  const [, section] = tool.match(/e\.g\. \["([^"]+)"\]/) ?? []

  it('names a page that exists and a section it has', () => {
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter(path => !routes.has(path))).toEqual([])

    const file = files.find(file => routeOf(file) === paths[0])!
    expect(readFileSync(resolve(contentDir, file), 'utf8')).toMatch(new RegExp(`^## ${section}$`, 'm'))
  })
})

describe('links between pages', () => {
  it.each(files)('%s links only to pages that exist', (file) => {
    const source = readFileSync(resolve(contentDir, file), 'utf8')
    const targets = [...source.matchAll(/\]\((\/[^)\s#]*)(?:#[^)\s]*)?\)/g)].map(([, path]) => path!.replace(/(.)\/$/, '$1'))

    expect(targets.filter(path => !routes.has(path))).toEqual([])
  })
})
