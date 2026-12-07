import { describe, expect, it } from 'vitest'
import { commentFindings } from './comments.mjs'

describe('commentFindings', () => {
  it('flags JSDoc on declarations the module does not export, however they are exported', () => {
    const findings = commentFindings(`
/** Internal helper. */
function internal() {}

/**
 * Two lines
 * of text.
 */
const LIMIT = 10

/** Public. */
export function publicFn() {}

/** Exported at the bottom. */
function reexported() {}

/** Default export. */
export default class Thing {}

function undocumented() {}

export { reexported }
`, 'src/a.ts')

    expect(findings.map(f => [f.name, f.line, f.lines, f.text])).toEqual([
      ['internal', 2, 1, 'Internal helper.'],
      ['LIMIT', 5, 2, 'Two lines\nof text.'],
    ])
  })
})
