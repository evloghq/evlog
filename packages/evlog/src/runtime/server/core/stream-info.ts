import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isLoopbackUrl } from '../../../shared/loopback'

/**
 * Reads `<cwd>/.evlog/stream.url` so a browser tab (or any other consumer that
 * reaches the user's HTTP server) can find the local stream server's port
 * without hard-coding it. `url` is `null` when the stream server isn't running.
 *
 * Cross-origin reads are allowed from loopback origins only, so a local tool
 * on another port can read the URL and an unrelated site cannot.
 */
export async function readStreamInfo(origin: string | undefined): Promise<{ headers: Record<string, string>, body: { url: string | null } }> {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store', 'Vary': 'Origin' }
  if (origin && isLoopbackUrl(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
  }

  try {
    const path = join(process.cwd(), '.evlog', 'stream.url')
    const url = (await readFile(path, 'utf-8')).trim()
    return { headers, body: { url: url || null } }
  } catch {
    return { headers, body: { url: null } }
  }
}
