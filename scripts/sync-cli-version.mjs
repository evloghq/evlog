// Runs after `changeset version`: the evlog bin fetches the @evlog/cli named by `cliVersion`, so
// each evlog release pins the CLI released alongside it.
import { readFileSync, writeFileSync } from 'node:fs'

const evlog = new URL('../packages/evlog/package.json', import.meta.url)
const manifest = JSON.parse(readFileSync(evlog, 'utf8'))
manifest.cliVersion = JSON.parse(readFileSync(new URL('../packages/cli/package.json', import.meta.url), 'utf8')).version
writeFileSync(evlog, `${JSON.stringify(manifest, null, 2)}\n`)
