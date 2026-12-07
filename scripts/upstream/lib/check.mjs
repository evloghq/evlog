import { basename } from 'node:path'
import { fingerprint } from './fingerprint.mjs'

/**
 * Compare what one marker follows at the adapter's pin against the latest
 * release, or the client's default branch when `head` is set.
 *
 * `io` does the network: `doc(url)` returns page text or null, `npm(pkg)`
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

  const row = rows.find(r => r.package === marker.package && r.files.includes(basename(marker.file)))
  if (!row) return { status: 'unpinned' }
  const { repo, latest } = await io.npm(marker.package)
  const fragment = { symbol: marker.symbol, pointer: marker.pointer }
  if (!row.pin) {
    // Nothing to compare yet, but a marker that points nowhere is wrong today.
    const current = await io.file(repo, await io.ref(marker.package, latest), marker.path)
    const found = current !== null && fingerprint(current, marker.path, fragment).found
    return { status: found ? 'pin-unset' : 'missing', to: latest }
  }
  const from = row.pin.version
  const to = head ? 'HEAD' : latest
  const fromRef = await io.ref(marker.package, from)
  const toRef = head ? 'HEAD' : await io.ref(marker.package, latest)
  const range = { from, to }

  const before = await io.file(repo, fromRef, marker.path)
  if (before === null) return { status: 'missing-at-pin', ...range }
  const after = fromRef === toRef ? before : await io.file(repo, toRef, marker.path)
  if (after === null) {
    const movedTo = await io.rename(repo, fromRef, toRef, marker.path)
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

/** Adapter rows with a client package and no marker for it in any of their files. */
export function unmarkedRows(rows, markers, scannedFiles) {
  return rows.filter(row => row.package
    && row.files.some(file => scannedFiles.includes(file))
    && !markers.some(m => m.package === row.package && row.files.includes(basename(m.file))))
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', '#39': '\'' }

/** Visible text of an HTML page, with whitespace collapsed, for quote lookups. */
export function pageText(html) {
  return normalize(html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#39|[a-z]+);/g, (entity, name) => ENTITIES[name] ?? entity))
}

const normalize = text => text.replace(/\s+/g, ' ').trim()
