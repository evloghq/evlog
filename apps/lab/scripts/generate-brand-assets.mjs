/**
 * Re-derives the icons in `public/`.
 *
 *   pnpm --filter render-labs brand:assets
 *
 * Render labs is branded evlog, so the icons are evlog's own — copied from the
 * docs app rather than redrawn, which is what stops the two from drifting when
 * the mark changes. They are copied instead of mounted: `nitro.publicAssets`
 * can only mount a whole directory, and doing that also served evlog's
 * `og.png` and `site.webmanifest` from this origin, overriding the ones here.
 *
 * The docs app also draws `og.png`: `pnpm --filter evlog-docs og`.
 */

import { copyFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const brand = fileURLToPath(new URL('../../docs/public/', import.meta.url))
const out = fileURLToPath(new URL('../public/', import.meta.url))

/** evlog's icon set, used as-is. */
const icons = [
  ['favicon.ico', 'favicon.ico'],
  ['favicon-16x16.png', 'favicon-16x16.png'],
  ['favicon-32x32.png', 'favicon-32x32.png'],
  ['apple-touch-icon.png', 'apple-touch-icon.png'],
  ['android-chrome-192x192.png', 'android-chrome-192x192.png'],
  ['android-chrome-512x512.png', 'android-chrome-512x512.png'],
]

for (const [from, to] of icons) {
  await copyFile(brand + from, out + to)
  console.log(`${to.padEnd(28)} copied from evlog`)
}

/**
 * A maskable variant, which evlog does not ship.
 *
 * Android may crop an icon to a circle inscribed in the middle 80%, and the
 * mark reaches that circle's edge, so it is inset onto its own background.
 */
const maskable = await sharp(brand + 'android-chrome-512x512.png')
  .resize(410, 410)
  .extend({ top: 51, bottom: 51, left: 51, right: 51, background: '#0A0A0B' })
  .png({ compressionLevel: 9 })
  .toBuffer()
await writeFile(out + 'icon-maskable-512.png', maskable)
console.log(`${'icon-maskable-512.png'.padEnd(28)} 512x512  ${(maskable.length / 1024).toFixed(1)} kB`)
