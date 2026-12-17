import { create } from 'fontkitten'
import sharp, { type Sharp } from 'sharp'
import { views } from '../server/og/panel.ts'
import { text } from '../server/og/render.ts'

// Pilot light, front edge at mid-height and slope of the faceplate in each camera crop.
const shots = {
  scan: { led: [141.9, 320.64], edge: 112.2, slope: -0.159 },
  display: { led: [140.59, 306.6], edge: 111.1, slope: -0.071 },
  cables: { led: [132.16, 324.94], edge: 102.2, slope: -0.178 },
} as const

function smooth(value: number) {
  const t = Math.min(1, Math.max(0, value))
  return t * t * (3 - 2 * t)
}

function bell(distance: number, radius: number) {
  return Math.exp(-((distance / radius) ** 2))
}

// The landing uses a flat export of the hero, so light the active row in the crop.
export async function gradeRack(rack: Sharp) {
  const { data: pixels, info: raw } = await rack.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const data = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength)
  for (let i = 0; i < data.length; i += 4) {
    const x = i / 4 % raw.width
    const row = Math.floor(i / 4 / raw.width) - 343 + 0.16 * (x - 128)
    const grey = (data[i]! + data[i + 1]! + data[i + 2]!) / 3
    const steel = bell(x - 146, 255) * bell(row, 159) * (0.24 + 0.76 * smooth((grey - 12) / 72)) * smooth((255 - grey) / 65)
    const screen = bell(x - 199, 164) * bell(row, 40)
    data[i] = data[i]! - 20 * steel
    data[i + 1] = data[i + 1]! - 3 * steel + 4 * screen
    data[i + 2] = data[i + 2]! + 36 * steel + 14 * screen
  }
  return sharp(pixels, { raw })
}

async function grade(file: string, shot: typeof shots[keyof typeof shots]) {
  const source = sharp(file).ensureAlpha()
  const { data, info: raw } = await source.clone().raw().toBuffer({ resolveWithObject: true })
  const soft = await source.blur(7.6).raw().toBuffer()
  const [lx, ly] = shot.led
  const tint = [0.974, 0.99, 1.013]
  const pilot = [134, 190, 246]
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4 % raw.width) / 2
    const y = Math.floor(i / 4 / raw.width) / 2
    const row = y - 315 - (x - 316) * shot.slope
    const blur = 0.88 * smooth((Math.abs(row) - 117) / 153)
    const light = smooth((3.55 - Math.hypot((x - lx) * 1.16, y - ly)) / 1.1)
    const focus = 0.72 + 0.46 * Math.exp(-((row / 156) ** 4))

    // Shape the reflected strip light along the brushed mounting ear.
    const d = x - shot.edge - (y - 315) * 0.02
    const strip = 0.48 + 0.54 * bell(d - 3, 14) + 0.45 * bell(d - 64, 21) + 0.36 * bell(row + 103, 24) + 0.22 * bell(row - 110, 13)
    const ear = smooth((d + 21) / 22) * smooth((104 - d) / 30) * smooth((147 - Math.abs(row)) / 37)
    const exposure = focus * (0.91 + 0.14 * bell(x - 172, 177) * bell(y - 302, 300))
    const channel = (c: number) => data[i + c]! * (1 - blur) + soft[i + c]! * blur
    const grey = (channel(0) + channel(1) + channel(2)) / 3
    // Keep the blue fill in the midtones and let bright reflections go silver.
    const saturation = 0.65 * smooth((225 - grey * exposure) / 92) * (0.25 + 0.75 * smooth(grey / 59))
    const fill = 0.07 * Math.max(0, channel(2) - channel(0))
    for (let c = 0; c < 3; c++) {
      const metal = (grey + fill + (channel(c) - grey) * saturation) * tint[c]!
      const value = 252 * (Math.max(metal - 2, 0) / 250) ** 1.1 * exposure
      const highlight = Math.min(value, 183) + 65 * (1 - Math.exp(-Math.max(0, value - 183) / 65))
      data[i + c] = Math.min(255, highlight * (1 + ear * (strip - 1)) * (1 - light) + light * pilot[c]!)
    }
    const horizontal = smooth((x - 60) / 69) * (1 - 0.36 * smooth((x - 405) / 95)) * smooth((499 - x) / 32)
    const vertical = (0.045 + 0.955 * Math.exp(-(((y - 315) / 242) ** 4))) * smooth(Math.min(y, 629 - y) / 40)
    data[i + 3] = Math.round(data[i + 3]! * horizontal * vertical)
  }
  return sharp(data, { raw }).resize(500, 630).sharpen({ sigma: 1.3, m1: 0, m2: 0.52 })
}

function readouts(font: Buffer) {
  const mono = create(font)
  if (mono.isCollection) throw new Error('Expected a single Commit Mono font')
  const ice = '#e6edf4'
  const blue = '#92c2f8'
  const active = '#569ff0'
  const grey = '#8b99a7'
  const bars = (count: number, bar: (i: number) => string) => Array.from({ length: count }, (_, i) => bar(i)).join('')
  return {
    scan: {
      score: `${text(mono, 'Observability score', [79, 122], { size: 53, fill: grey })}
        ${text(mono, '74', [67, 307], { size: 174, fill: blue })}
        ${text(mono, '/ 100', [291, 296], { size: 74, fill: grey })}
        <path d="M78 382H794" stroke="#30373f" stroke-width="14"/>
        <path d="M78 382H608" stroke="${active}" stroke-width="14"/>
        <path d="M629 355V409" stroke="${ice}" stroke-width="5"/>`,
    },
    display: {
      sampling: `${text(mono, '3 sent', [74, 154], { size: 78, fill: blue })}
        ${text(mono, '21 out', [605, 151], { size: 52, fill: grey })}
        ${bars(24, (i) => {
        const sent = [6, 15, 23].includes(i)
        return `<path d="M${87 + i * 30} 363V${sent ? 204 : 315}" stroke="${sent ? active : grey}" stroke-width="${sent ? 14 : 9}"/>`
      })}
        <path d="M69 397H800" stroke="${grey}" stroke-width="3"/>`,
      refund: `${text(mono, 'refundOrder', [70, 118], { size: 57, fill: '#63b7f8' })}
        ${text(mono, '4.81 s', [58, 285], { size: 128, fill: ice })}
        ${text(mono, 'failed', [633, 265], { size: 45, fill: '#9a746f' })}
        ${bars(38, i => `<rect x="${72 + i * 19}" y="355" width="12" height="53" fill="${i < 20 ? '#f6b39a' : '#2c3c4f'}"/>`)}`,
    },
  }
}

export async function studio(file: string, name: string, font: Buffer, output: (name: string) => string) {
  if (name !== 'scan' && name !== 'display' && name !== 'cables') return false
  const plate = await grade(file, shots[name])
  if (name === 'cables') {
    await plate.webp({ quality: 96 }).toFile(output(name))
    return true
  }
  const view = views.find(view => view.scene === name)!
  for (const [scene, content] of Object.entries({ [name]: '', ...readouts(font)[name] })) {
    const input = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="630">
      <radialGradient id="glass" cx="38%" cy="48%" r="70%"><stop stop-color="#111a30"/><stop offset="1" stop-color="#040710"/></radialGradient>
      <g transform="matrix(${view.matrix}) translate(-436 -248)">
        <rect width="872" height="496" rx="16" fill="url(#glass)" opacity=".86"/>
        ${content}
      </g></svg>`)
    await plate.clone().composite([{ input }]).webp({ quality: 96 }).toFile(output(scene))
  }
  return true
}
