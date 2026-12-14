import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * The docs figures call `useFigure` and `useFigureSteps` without importing them:
 * the docs app auto-imports its own `app/composables`. The lab stages the same
 * components under `~`, so the lab has to answer for those two names too, or
 * the figure throws `useFigure is not defined` during setup.
 */

const FIGURE_COMPOSABLES = ['useFigure', 'useFigureSteps']

const labComposables = join(__dirname, '../app/composables')
const docsComposables = join(__dirname, '../../docs/app/composables')
const docsComponents = join(__dirname, '../../docs/app/components')

function read(path: string) {
  return readFileSync(path, 'utf8')
}

function filesIn(dir: string, suffix: string) {
  return readdirSync(dir).filter(file => file.endsWith(suffix)).map(file => join(dir, file))
}

function exportsName(src: string, name: string) {
  return new RegExp(`export\\s+(?:async\\s+)?(?:function|const)\\s+${name}\\b`).test(src)
    || new RegExp(`export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(src)
}

describe('figure composables in the lab', () => {
  it('are defined by the docs app the lab stages from', () => {
    const docsSrc = filesIn(docsComposables, '.ts').map(read)
    for (const name of FIGURE_COMPOSABLES) {
      expect(docsSrc.some(src => exportsName(src, name))).toBe(true)
    }
  })

  for (const file of [...filesIn(join(docsComponents, 'content'), '.vue'), ...filesIn(join(docsComponents, 'features'), '.vue')]) {
    const src = read(file)
    const bare = FIGURE_COMPOSABLES.filter(name =>
      new RegExp(`\\b${name}\\(`).test(src) && !new RegExp(`import[^\\n]*\\b${name}\\b`).test(src),
    )
    if (bare.length === 0) continue

    it(`${file.split('/').slice(-2).join('/')} resolves ${bare.join(', ')} in the lab`, () => {
      const labSrc = filesIn(labComposables, '.ts').map(read)
      const missing = bare.filter(name => !labSrc.some(lab => exportsName(lab, name)))
      expect(missing).toEqual([])
    })
  }
})
