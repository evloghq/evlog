const MARKER = /@upstream\s+(?:npm:(\S+)\s+([^\s#]+)(?:#(\S+))?|(https?:\/\/\S+))(?:\s+"([^"]+)")?/

/**
 * `@upstream` markers in one source file.
 *
 * ```ts
 * // @upstream npm:@sentry/core packages/core/src/utils/ratelimit.ts#updateRateLimits
 * // @upstream npm:@datadog/datadog-api-client .generator/schemas/v2/openapi.yaml#/paths/~1api~1v2~1logs/post "1000 entries"
 * // @upstream https://develop.sentry.dev/sdk/expected-features/rate-limiting/ "may appear in any response"
 * ```
 *
 * A fragment starting with `/` is a JSON pointer into a JSON or YAML file; any
 * other fragment names a declaration (`name` or `Class.member`).
 */
export function parseMarkers(text, file) {
  const markers = []
  text.split('\n').forEach((line, index) => {
    const match = line.match(MARKER)
    if (!match) return
    const [, pkg, path, fragment, url, quote] = match
    const at = { file, line: index + 1 }
    if (url) markers.push({ ...at, kind: 'doc', url, quote: quote ?? null })
    else {
      const pointer = fragment?.startsWith('/') ? fragment : null
      markers.push({ ...at, kind: 'npm', package: pkg, path, symbol: pointer ? null : fragment ?? null, pointer, quote: quote ?? null })
    }
  })
  return markers
}

/** Display form of a marker's target, as written in the code. */
export function markerTarget(marker) {
  if (marker.kind === 'doc') return marker.url
  const fragment = marker.pointer ?? marker.symbol
  return `npm:${marker.package} ${marker.path}${fragment ? `#${fragment}` : ''}`
}

const PIN = /`?(@?[\w./-]+) (\d+\.\d+\.\d+\S*) @ ([0-9a-f]+)`?/

/**
 * Rows of the pin table in `upstream-alignment.md`: the adapter files of each row,
 * the client package named in parentheses in its `Official client` cell, and its
 * `Aligned to` pin, `null` when unset.
 */
export function parsePins(markdown) {
  const rows = []
  for (const line of markdown.split('\n')) {
    // The pin table is the first table; the per-request limits table follows it.
    if (rows.length > 0 && !line.startsWith('|')) break
    if (!line.startsWith('| `')) continue
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim())
    const files = [...cells[0].matchAll(/`([^`]+\.ts)`/g)].map(m => m[1])
    if (files.length === 0) continue
    // Only a client named as `owner/repo` (`package`) is an npm package to pin.
    const client = cells[2]?.match(/^`[^`]+\/[^`]+` \(`([^`]+)`\)/)?.[1] ?? null
    const pin = cells.at(-1).match(PIN)
    rows.push({ files, package: client, pin: pin ? { package: pin[1], version: pin[2], sha: pin[3] } : null })
  }
  return rows
}
