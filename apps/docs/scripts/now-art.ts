// Save the generated image, then run node scripts/now-art.ts <name>.png. It writes public/now/<name>.webp.
import { basename, resolve } from 'node:path'
import sharp from 'sharp'

const [, , file] = process.argv
if (!file) throw new Error('Usage: node scripts/now-art.ts <name>.png')

const { data, info: { width, height } } = await sharp(file).resize(1731, 909).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const ease = (t: number) => t >= 1 ? 1 : t ** 3 * (t * (t * 6 - 15) + 10)
const edge = (position: number, size: number, fade: number) => ease(Math.min(position, size - 1 - position) / (size * fade))

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const mask = edge(x, width, 0.16) * edge(y, height, 0.09)
    for (let i = (y * width + x) * 3, end = i + 3; i < end; i++) {
      // The page blends with screen, so the generator's near-black has to become black. The curve lifts the relief back.
      const level = Math.max(0, data[i]! - 3) / 252
      data[i] = Math.round(255 * level ** 0.88 * mask)
    }
  }
}

const name = basename(file).replace(/\.\w+$/, '')
await sharp(data, { raw: { width, height, channels: 3 } })
  .webp({ quality: 92, smartSubsample: true, effort: 6 })
  .toFile(resolve(import.meta.dirname, `../public/now/${name}.webp`))
