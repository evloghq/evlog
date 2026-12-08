import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    /** Workspace package specifier → the source file that builds it. */
    sourcePaths: Record<string, string>
  }
}

/*
 * Runs once, before the workers start, so every test file and every CLI a test
 * spawns inherits it. Without it a test that runs a command records the run in
 * the contributor's own outbox, and their next real `evlog` sends it.
 *
 * A CLI spawned through `--import tsx` cannot see the Vitest aliases, so it
 * gets the same source paths through a tsconfig that tsx reads from
 * TSX_TSCONFIG_PATH.
 */
export default function setup(project: TestProject): () => void {
  const configHome = mkdtempSync(join(tmpdir(), 'evlog-cli-test-'))
  const tsconfig = join(configHome, 'tsconfig.json')
  const { sourcePaths } = project.getProvidedContext()
  writeFileSync(tsconfig, JSON.stringify({
    extends: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
    compilerOptions: { paths: Object.fromEntries(Object.entries(sourcePaths).map(([specifier, source]) => [specifier, [source]])) },
  }))
  process.env.XDG_CONFIG_HOME = configHome
  process.env.EVLOG_TELEMETRY = '0'
  process.env.TSX_TSCONFIG_PATH = tsconfig
  return () => rmSync(configHome, { recursive: true, force: true })
}
