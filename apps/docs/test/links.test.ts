import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readingAnchorIndex } from '../app/utils/landing/dom'
import { examples } from '../app/utils/landing/examples'
import { redirects } from '../config/redirects'

const contentDir = resolve(import.meta.dirname, '../content')
const files = readdirSync(contentDir, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.md'))

/** The URL a content file is served at: numeric prefixes dropped, an index file standing for its directory. */
function routeOf(file: string) {
  const segments = file.replace(/\.md$/, '').split('/').map(segment => segment.replace(/^\d+\./, ''))
  if (segments.at(-1) === 'index') segments.pop()
  return `/${segments.join('/')}`
}

const routes = new Set(files.map(routeOf))

/** The page a path reaches: itself, or where its redirects lead. The app's links follow `main`'s pages, and `v3` redirects them. */
function landsOn(path: string): string {
  let to = path
  for (let hop = 0; hop < 5 && redirects[to]; hop++) to = redirects[to]!.redirect.to.split('#')[0]!
  return to
}

describe('landing navigation', () => {
  const landing = resolve(import.meta.dirname, '../app/components/landing')
  const header = readFileSync(resolve(landing, 'LandingHeader.vue'), 'utf8')

  it('pins a visible landmark when switching detail between chapters', () => {
    // The previous demo shrinks by hundreds of pixels, but the next heading is already in view.
    expect(readingAnchorIndex([-490, -210, 278, 530], 56, 800)).toBe(2)
    expect(readingAnchorIndex([-490, 55.8, 278, 530], 56, 800)).toBe(1)
    expect(readingAnchorIndex([-490, -210, 735], 56, 800)).toBe(1)
  })

  it('gives each section a distinct use case in page order', () => {
    const page = readFileSync(resolve(import.meta.dirname, '../app/pages/index.vue'), 'utf8')
    const sections = [...page.matchAll(/<(Landing\w+)\b/g)].flatMap(([, component]) => {
      const source = readFileSync(resolve(landing, `${component}.vue`), 'utf8')
      const topic = source.match(/<LandingTopic topic="([^"]+)"/)?.[1]
      if (!topic) return []
      expect(source).toContain(`<section id="${topic}"`)
      for (const mode of ['story', 'technical']) {
        expect(source, `${topic} needs an introduction in ${mode} mode`).toContain(`class="lede ${mode}"`)
      }
      return [topic]
    })
    expect(Object.keys(examples)).toEqual(sections)
    const labels = Object.values(examples).map(example => example.useCase.trim())
    expect(labels).not.toContain('')
    expect(new Set(labels).size).toBe(sections.length)
    const names = Object.values(examples).map(example => example.name.trim())
    expect(names).not.toContain('')
    expect(new Set(names).size).toBe(sections.length)
  })

  it('links Markdown readers to the same use cases as the landing page', () => {
    const markdown = readFileSync(resolve(contentDir, 'index.md'), 'utf8')
    const links = [...markdown.matchAll(/\]\((\/[^)]+)\)/g)].map(([, path]) => path)
    expect(links.map(landsOn)).toEqual(expect.arrayContaining(Object.values(examples).map(example => landsOn(example.to))))
  })

  it('links to existing documentation', () => {
    const paths = [...header.matchAll(/to: '([^']+)'/g)].map(([, path]) => path!)
    expect(paths.length).toBeGreaterThan(0)
    const footer = readFileSync(resolve(landing, 'LandingClose.vue'), 'utf8')
    const templates = readdirSync(landing).map(file => readFileSync(resolve(landing, file), 'utf8')).join('\n')
    const inline = [...templates.matchAll(/\sto="(\/[^"]*)"/g)].map(([, path]) => path!)
    expect(inline).toEqual(expect.arrayContaining(['/start/quick-start', '/learn/wide-events', '/integrate/frameworks/nuxt', '/reference/vs-other-loggers']))
    paths.push(...inline)
    for (const [, path] of footer.matchAll(/to: '(\/[^']+)'/g)) {
      if (path !== '/llms.txt') paths.push(path!)
    }
    paths.push(...Object.values(examples).map(example => example.to))
    // The changelog is rendered from GitHub's releases, and a version without articles redirects `/now` to the released site.
    const outsideContent = routes.has('/now') ? ['/now/changelog'] : ['/now', '/now/changelog']
    expect(paths.filter(path => !routes.has(landsOn(path)) && !outsideContent.includes(path))).toEqual([])
  })
})

describe('docs MCP tool examples', () => {
  const tool = readFileSync(resolve(import.meta.dirname, '../server/mcp/tools/lookup-evlog-docs.ts'), 'utf8')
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
