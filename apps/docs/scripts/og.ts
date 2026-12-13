// node scripts/og.ts writes the landing. For a post: node scripts/og.ts post.png traces "Title" "Description"
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createOgRenderer } from '../server/og/render.ts'

const asset = (file: string) => readFileSync(resolve(import.meta.dirname, '../public/landing', file))
const render = createOgRenderer({
  light: asset('fonts/geist-300.woff'),
  regular: asset('fonts/geist-400.woff'),
  medium: asset('fonts/geist-500.woff'),
})

const [, , preview, scene, title, description] = process.argv
if (scene && (!title || !description)) {
  throw new Error('Usage: node scripts/og.ts post.png <scene> "Title" "Description"')
}
const artwork = (name: string) => readFileSync(resolve(import.meta.dirname, `../server/og/${name}.webp`))
const card = preview
  ? await render({
    kind: 'blog',
    artwork: artwork(scene ?? 'checkout'),
    title: title ?? 'Why checkout failed with a 200 OK',
    description: description ?? 'The payment stayed pending. One wide event showed why the order never appeared.',
  })
  : await render({
    kind: 'landing',
    artwork: artwork('rack'),
    title: 'Observability for you and your agents',
    description: 'evlog captures the user, timing, and errors in one wide event per request.',
  })
writeFileSync(preview ?? resolve(import.meta.dirname, '../public/og.png'), card)
