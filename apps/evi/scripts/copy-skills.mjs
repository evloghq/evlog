import { cpSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const published = join(import.meta.dirname, '..', '..', '..', 'skills')
const carried = join(import.meta.dirname, '..', 'agent', 'skills')

for (const name of readdirSync(published)) {
  rmSync(join(carried, name), { recursive: true, force: true })
  cpSync(join(published, name), join(carried, name), { recursive: true })
}
