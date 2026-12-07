#!/usr/bin/env node
/**
 * health: deterministic candidates for the repo health sweep.
 *
 * Usage:
 *   pnpm health                                  every package, summary
 *   pnpm health packages/evlog                   one tree
 *   pnpm health --kind tests --json              one kind, machine-readable
 *   pnpm health --mutation <report> --tests test/core/utils.test.ts
 *
 * Nothing this prints is a decision. Each finding is a candidate a reviewer
 * judges against the rules in AGENTS.md: a JSDoc block on an internal function
 * may carry a constraint, and a duplicate-shape test pair becomes one `it.each`.
 */

import { globSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { commentFindings } from './lib/comments.mjs'
import { mutationFindings } from './lib/mutation.mjs'
import { collectTests, testFindings } from './lib/tests.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    kind: { type: 'string' },
    json: { type: 'boolean', default: false },
    mutation: { type: 'string' },
    tests: { type: 'string' },
    limit: { type: 'string', default: '10' },
  },
})

const root = resolve(import.meta.dirname, '../..')
const trees = positionals.length > 0 ? positionals : ['packages/*']
const ignore = ['**/node_modules/**', '**/dist/**', '**/fixtures/**', '**/.stryker-tmp/**', '**/.nuxt/**']
const files = pattern => trees.flatMap(tree => globSync(`${tree}/${pattern}`, { cwd: root, exclude: ignore }))
const read = file => readFileSync(resolve(root, file), 'utf8')

const findings = []
if (!values.kind || values.kind === 'tests') {
  findings.push(...testFindings(files('**/*.test.ts').flatMap(file => collectTests(read(file), file))))
}
if (!values.kind || values.kind === 'comments') {
  const sources = files('**/src/**/*.ts').filter(file => !file.endsWith('.d.ts'))
  findings.push(...sources.flatMap(file => commentFindings(read(file), file)))
}
let bailed = false
if (values.mutation && (!values.kind || values.kind === 'mutation')) {
  const result = mutationFindings(JSON.parse(readFileSync(values.mutation, 'utf8')))
  bailed = result.bailed
  // A run that mutated one module says nothing about tests written for other modules.
  findings.push(...result.findings.filter(f => !values.tests || f.file?.endsWith(values.tests)))
}

if (values.json) {
  process.stdout.write(`${JSON.stringify({ findings, mutationBailed: bailed }, null, 2)}\n`)
} else {
  const byKind = Map.groupBy(findings, f => f.kind)
  const limit = Number(values.limit)
  console.log(`health · ${trees.join(' ')} · ${findings.length} candidates`)
  if (bailed) console.log('mutation report recorded one killer per mutant (bail on); run Stryker with disableBail for test findings')
  for (const [kind, group] of byKind) {
    console.log(`\n${kind} (${group.length})`)
    for (const f of group.slice(0, limit)) {
      const where = f.file ? [relative(root, resolve(root, f.file)), f.line].filter(Boolean).join(':') : ''
      const what = f.tests ? f.tests.map(t => t.name).join(' | ') : f.name ?? f.text
      const by = f.by ? `  (covered by: ${f.by})` : ''
      console.log(`  ${where}  ${what}${by}`)
    }
  }
}
