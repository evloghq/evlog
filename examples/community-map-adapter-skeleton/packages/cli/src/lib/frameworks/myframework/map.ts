import { glob } from '../../glob'
import { findHttpMethodExports, parseFile } from '../../map/parse'
import type { ExtractedRoute, ScanContext } from '../../map/types'
import { relativeFromRoot, segmentsToPath, stripExtension } from '../../map/utils'
import type { MapAdapter } from '../types'

/**
 * MyFramework: one route per file under `src/routes/`, one handler per HTTP
 * method the file exports.
 */
export const myframeworkAdapter: MapAdapter = {
  // eslint-disable-next-line require-await -- satisfies the async MapAdapter contract
  async extractRoutes(ctx: ScanContext): Promise<ExtractedRoute[]> {
    const parse = ctx.parse ?? parseFile
    const routes: ExtractedRoute[] = []

    for (const file of glob('src/routes/**/*.{ts,js}', ctx.projectRoot)) {
      const rel = relativeFromRoot(ctx.projectRoot, file)
      const path = segmentsToPath(stripExtension(rel.replace(/^src\/routes\//, '')).split('/')) || '/'
      const parsed = parse(file)
      const methods = parsed ? findHttpMethodExports(parsed) : []

      /* A file that does not parse, or exports no method, stays on the map as one
         failing entry point: dropping it would hide a route instead of failing it. */
      if (methods.length === 0) {
        routes.push({ framework: 'myframework', kind: 'api', method: null, path, file: rel, handler: null })
        continue
      }

      for (const { method, line, scope } of methods) {
        routes.push({ framework: 'myframework', kind: 'api', method, path, file: rel, handler: { line, column: 0 }, scope })
      }
    }

    return routes
  },
}
