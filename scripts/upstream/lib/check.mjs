import { basename } from 'node:path'
import { fingerprint } from './fingerprint.mjs'

/**
 * Compare what one marker follows at its pin against the latest release, or the
 * package's default branch when `head` is set. The pin is the adapter's row in
 * the alignment table when the marker sits in a drain adapter that names the
 * package, else the version the workspace lockfile installs.
 *
 * `io` does the lookups: `locked(pkg)` returns the installed version or null,
 * `published(pkg, version, path)` returns a file of the npm tarball or null,
 * `doc(url)` returns page text or null, `npm(pkg)`
 * returns `{ repo, latest }`, `ref(pkg, version)` returns a git ref,
 * `file(repo, ref, path)` returns file text or null, `rename(repo, from, to, path)`
 * returns the new path git recorded or null.
 */
export async function checkMarker(marker, rows, io, { head = false } = {}) {
  if (marker.kind === 'doc') {
    const page = await io.doc(marker.url)
    if (page === null) return { status: 'unreachable' }
    if (!marker.quote) return { status: 'no-quote' }
    return { status: page.includes(normalize(marker.quote)) ? 'ok' : 'quote-missing' }
  }

  const row = rows.find(r => r.package === marker.package && isAdapterFile(marker.file, r))
  const pinned = row ? row.pin?.version ?? null : io.locked(marker.package)
  const { repo, latest } = await io.npm(marker.package)
  const fragment = { symbol: marker.symbol, pointer: marker.pointer }
  // `package/<path>` is a file of the published tarball, for packages that publish no source to git.
  const published = marker.path.startsWith('package/')
  if (!published && !repo) throw new Error(`${marker.package}: no GitHub repository in its npm metadata; use a package/ path`)
  const refOf = version => version === 'HEAD' ? 'HEAD' : io.ref(marker.package, version)
  const read = async version => published
    ? io.published(marker.package, version, marker.path.slice('package/'.length))
    : io.file(repo, await refOf(version), marker.path)
  const to = head && !published ? 'HEAD' : latest
  if (!pinned) {
    // Nothing to compare yet, but a marker that points nowhere, or at text that is gone, is wrong today.
    const current = await read(to)
    const now = current === null ? { found: false } : fingerprint(current, marker.path, fragment)
    const result = { status: now.found ? (row ? 'pin-unset' : 'unpinned') : 'missing', to }
    if (now.found && marker.quote) result.quoteFound = now.text.includes(marker.quote)
    return result
  }
  const from = pinned
  const range = { from, to }

  const before = await read(from)
  if (before === null) return { status: 'missing-at-pin', ...range }
  const after = from === to ? before : await read(to)
  if (after === null) {
    const movedTo = published ? null : await io.rename(repo, await refOf(from), await refOf(to), marker.path)
    return movedTo ? { status: 'moved', movedTo, ...range } : { status: 'missing', ...range }
  }

  const a = fingerprint(before, marker.path, fragment)
  const b = fingerprint(after, marker.path, fragment)
  if (!a.found) return { status: 'missing-at-pin', ...range }
  if (!b.found) return { status: 'missing', ...range }
  const result = { status: a.hash === b.hash ? 'unchanged' : 'changed', ...range }
  if (marker.quote) result.quoteFound = b.text.includes(marker.quote)
  return result
}

const isAdapterFile = (file, row) => file.includes('/adapters/') && row.files.includes(basename(file))

/**
 * Adapter rows whose files hold no marker following them: none for the row's client
 * package, or none at all when the row names no client and only its docs apply.
 */
export function unmarkedRows(rows, markers, scannedFiles) {
  return rows.filter(row => scannedFiles.some(file => isAdapterFile(file, row))
    && !markers.some(m => isAdapterFile(m.file, row) && (!row.package || m.package === row.package)))
}

// The markup and typography entities doc sites emit; a complete decoder would need a dependency.
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', times: '×', rarr: '→', larr: '←',
  laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™',
}

/** Visible text of an HTML page, with whitespace collapsed, for quote lookups. */
export function pageText(html) {
  return normalize(html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code) => String.fromCodePoint(code[0].toLowerCase() === 'x' ? Number.parseInt(code.slice(1), 16) : Number(code)))
    .replace(/&([a-z]+);/g, (entity, name) => ENTITIES[name] ?? entity))
}

const normalize = text => text.replace(/\s+/g, ' ').trim()
