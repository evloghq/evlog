import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { benchmarks } from '../app/utils/benchmarks'
import { guidedContent } from './content-version'

it.runIf(guidedContent)('ranks the landing benchmarks by the medians on the Performance page', () => {
  const page = readFileSync(new URL('../content/11.reference/3.performance.md', import.meta.url), 'utf8')
  for (const { work, runs } of benchmarks) {
    for (const { node, entries } of runs) {
      const table = page.split(`### Node.js ${node}\n`)[1]!.split('\n#')[0]!
      const cells = (line: string) => line.replaceAll('**', '').split('|').slice(1, -1).map(cell => cell.trim())
      const rows = table.split('\n').filter(line => line.startsWith('|')).map(cells)
      const row = rows.find(cells => cells[0] === work)!
      expect(entries[0]![0]).toBe(row[1])
      expect(entries.map(([, time]) => time)).toEqual(row.slice(2).filter(Boolean).map(Number).sort((a, b) => a - b))
      for (const [name, time] of entries) expect(time.toFixed(2)).toBe(row[rows[0]!.indexOf(name)])
    }
  }
})
