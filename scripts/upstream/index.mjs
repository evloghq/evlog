#!/usr/bin/env node
/**
 * upstream: which code follows a provider, and what moved upstream since its pin.
 *
 * Usage:
 *   pnpm upstream                  compare each adapter's pin with the latest release
 *   pnpm upstream --head           compare with the client's default branch instead
 *   pnpm upstream --json           machine-readable, for adapter-alignment
 *
 * Markers are `@upstream` comments in the adapters; pins are the `Aligned to`
 * column of the create-adapter upstream-alignment reference. A finding says
 * where to look. Whether it matters to evlog is for the reader to judge.
 */

import { globSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { checkMarker, unmarkedRows } from './lib/check.mjs'
import { markerTarget, parseMarkers, parsePins } from './lib/markers.mjs'
import * as io from './lib/upstream.mjs'

const { values } = parseArgs({
  options: {
    head: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
  },
})

const root = resolve(import.meta.dirname, '../..')
const read = file => readFileSync(resolve(root, file), 'utf8')
const files = globSync('packages/evlog/src/adapters/*.ts', { cwd: root })
const markers = files.flatMap(file => parseMarkers(read(file), file))
const rows = parsePins(read('.agents/skills/create-adapter/references/upstream-alignment.md'))

const results = []
for (const marker of markers) {
  try {
    results.push({ ...marker, ...await checkMarker(marker, rows, io, { head: values.head }) })
  } catch (error) {
    results.push({ ...marker, status: 'error', error: error.message })
  }
}
const unmarked = unmarkedRows(rows, markers, files.map(file => basename(file)))

if (values.json) {
  process.stdout.write(`${JSON.stringify({ markers: results, unmarked }, null, 2)}\n`)
} else {
  console.log(`upstream · ${markers.length} markers · against ${values.head ? 'default branch' : 'latest release'}`)
  for (const r of results) {
    const range = r.from ? ` ${r.from}→${r.to}` : ''
    const extra = [r.movedTo && `now ${r.movedTo}`, r.quoteFound !== undefined && `quote ${r.quoteFound ? 'found' : 'missing'}`, r.error].filter(Boolean).join(', ')
    console.log(`  ${r.file}:${r.line}  ${r.status}${range}${extra ? ` (${extra})` : ''}\n    ${markerTarget(r)}`)
  }
  if (unmarked.length > 0) {
    console.log(`\nunmarked (${unmarked.length}): pinned adapters with no @upstream marker`)
    for (const row of unmarked) console.log(`  ${row.files.join(', ')}  ${row.package}`)
  }
}
