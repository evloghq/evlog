// Save a transparent PNG from assets/og/<name>.blend, then run node scripts/og-art.ts <name>.png.
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import sharp from 'sharp'
import { rackDisplay } from '../server/og/render.ts'
import { gradeRack, studio } from './og-studio.ts'

// Fade the alpha, not the background, so the same cutouts work over a grid.
const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="630">
  <radialGradient id="fade" cx="54%" cy="50%" r="46%">
    <stop offset="52%" stop-color="white"/>
    <stop offset="65%" stop-color="white" stop-opacity=".85"/>
    <stop offset="78%" stop-color="white" stop-opacity=".47"/>
    <stop offset="92%" stop-color="white" stop-opacity=".06"/>
    <stop offset="99%" stop-color="white" stop-opacity="0"/>
  </radialGradient>
  <rect width="500" height="630" fill="url(#fade)"/>
</svg>`)

const output = (name: string) => resolve(import.meta.dirname, `../server/og/${name}.webp`)
const asset = (file: string) => readFileSync(resolve(import.meta.dirname, '../public/landing', file))
const mono = asset('fonts/commit-mono-400.woff')
const mask = { input: fade, blend: 'dest-in' as const }
const files = process.argv.slice(2)
if (files.length) {
  for (const file of files) {
    const name = basename(file, '.png')
    if (await studio(file, name, mono, output)) continue
    await sharp(file).resize(500, 630).sharpen({ sigma: 0.8 }).composite([mask])
      .webp({ quality: 96 }).toFile(output(name))
  }
} else {
  const display = rackDisplay({ mono, medium: asset('fonts/geist-500.woff') })
  const crop = sharp(asset('hero/rack-satin.webp')).resize(700).extract({ left: 114, top: 0, width: 500, height: 630 })
  const rack = await gradeRack(crop)
  await rack.composite([{ input: display }, mask]).webp({ quality: 96 }).toFile(output('rack'))
}
