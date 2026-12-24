// Save a transparent PNG from assets/og/<name>.blend, then run node scripts/og-art.ts <name>.png.
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import sharp from 'sharp'
import { rackDisplay } from '../server/og/render.ts'
import { studio } from './og-studio.ts'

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

// The hero's own fade, so the brighter metal of the rack does not read as a spotlight.
const rackFade = (left: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="630">
  <linearGradient id="x">
    <stop offset="${left}" stop-color="black"/><stop offset="${left + 0.14}" stop-color="#777"/><stop offset="${left + 0.3}" stop-color="white"/><stop offset=".78" stop-color="white"/><stop offset=".98" stop-color="black"/>
  </linearGradient>
  <linearGradient id="y" x2="0" y2="1">
    <stop offset=".04" stop-color="white" stop-opacity="0"/><stop offset=".3" stop-color="white"/><stop offset=".72" stop-color="white"/><stop offset=".96" stop-color="white" stop-opacity="0"/>
  </linearGradient>
  <mask id="m"><rect width="500" height="630" fill="url(#x)"/></mask>
  <rect width="500" height="630" fill="url(#y)" mask="url(#m)"/>
</svg>`)

// The hero's lit edge blooms onto the metal around it. Cycles renders the light without that glow.
async function glow(file: string) {
  const { data, info: raw } = await sharp(file).resize(500, 630).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 3) {
    const [r, b] = [data[i]!, data[i + 2]!]
    const light = b > 170 ? Math.min(1, Math.max(0, (b - r - 14) / 30)) : 0
    data.set([20 * light, 78 * light, 255 * light], i)
  }
  const input = await sharp(data, { raw }).blur(9).linear(3).png().toBuffer()
  return { input, blend: 'screen' as const }
}

const output = (name: string) => resolve(import.meta.dirname, `../server/og/${name}.webp`)
const asset = (file: string) => readFileSync(resolve(import.meta.dirname, '../public/landing', file))
const mono = asset('fonts/commit-mono-400.woff')
const mask = { input: fade, blend: 'dest-in' as const }
const files = process.argv.slice(2)
if (files.length) {
  for (const file of files) {
    const name = basename(file, '.png')
    const rack = ['scan', 'display', 'cables'].includes(name)
    // A description can reach 60 px into the artwork, so the panel starts further right than the landing's rack.
    const plate = await sharp(file).resize(500, 630).sharpen({ sigma: 0.8 })
      .composite(rack ? [await glow(file), { ...mask, input: rackFade(0.12) }] : [mask]).png().toBuffer()
    await studio(sharp(plate), name, mono, output)
  }
} else {
  const display = rackDisplay({ mono, medium: asset('fonts/geist-500.woff') })
  // The hero draws the lit edge as a second layer over the rack.
  const lit = await sharp(asset('hero/rack.webp')).composite([{ input: asset('hero/rack-edge.webp'), blend: 'screen' }]).png().toBuffer()
  const rack = sharp(lit).resize(700).extract({ left: 114, top: 0, width: 500, height: 630 })
  await rack.composite([{ input: display }, { ...mask, input: rackFade(0.08) }]).webp({ quality: 96 }).toFile(output('rack'))
}
