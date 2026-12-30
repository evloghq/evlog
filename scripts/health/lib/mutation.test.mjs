import { describe, expect, it } from 'vitest'
import { mutationFindings } from './mutation.mjs'

const testFiles = {
  'test/a.test.ts': { tests: ['wide', 'narrow', 'idle', 'equal'].map(id => ({ id, name: `${id} test` })) },
  'test/b.test.ts': { tests: [{ id: 'unit', name: 'unit test' }] },
}

const mutant = (id, status, killedBy, coveredBy) => ({ id, status, killedBy, coveredBy })

describe('mutationFindings', () => {
  it('reports nothing from a bailed run, where each mutant credits only its first killer', () => {
    const report = {
      testFiles,
      files: { 'src/a.ts': { mutants: [
        mutant('1', 'Killed', ['wide'], ['wide', 'narrow', 'idle']),
        mutant('2', 'Killed', ['narrow'], ['narrow', 'idle']),
      ] } },
    }
    expect(mutationFindings(report)).toEqual({ bailed: true, findings: [] })
  })

  it('flags a covering test that kills nothing, and tests whose kills another test already covers', () => {
    const report = {
      testFiles,
      files: { 'src/a.ts': { mutants: [
        mutant('1', 'Killed', ['wide', 'narrow', 'equal'], ['wide', 'narrow', 'idle', 'equal']),
        mutant('2', 'Killed', ['wide', 'equal'], ['wide', 'idle', 'equal']),
        mutant('3', 'Survived', [], ['idle', 'narrow']),
        mutant('4', 'Killed', ['wide', 'unit'], ['wide', 'unit']),
      ] } },
    }
    const { bailed, findings } = mutationFindings(report)

    expect(bailed).toBe(false)
    expect(findings.map(f => [f.kind, f.name, f.by ?? null])).toEqual([
      ['kills-nothing', 'idle test', null],
      // `unit` kills a subset of `wide` too, but from another file, so it stays.
      ['subsumed', 'narrow test', 'wide test'],
      // Same kills as `wide`, which comes first in the report, so only one of the pair is reported.
      ['subsumed', 'equal test', 'wide test'],
    ])
  })
})
