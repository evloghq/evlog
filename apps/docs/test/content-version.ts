import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { rootVersion } from '../app/utils/versions'
import { versions } from '../versions'

// The app is the same on every branch; `content/` and the evlog it documents are the branch's own.
// Tests written for the v3 pages and their captured output run where those live.

/** Whether `content/` holds the pages laid out by the sidebar in `app.config.ts`. */
export const guidedContent = rootVersion(versions)?.guided === true

/** The major version of the workspace evlog. */
export const evlogMajor = Number(JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../packages/evlog/package.json'), 'utf8')).version.split('.')[0])
