import { create } from 'fontkitten'
import type { Sharp } from 'sharp'
import { views } from '../server/og/panel.ts'
import { text } from '../server/og/render.ts'

function readouts(font: Buffer) {
  const mono = create(font)
  if (mono.isCollection) throw new Error('Expected a single Commit Mono font')
  const ice = '#f4f4f5'
  const blue = '#bdd6fe'
  const active = '#4087fd'
  const grey = '#9b9ba1'
  const bars = (count: number, bar: (i: number) => string) => Array.from({ length: count }, (_, i) => bar(i)).join('')
  return {
    scan: {
      score: `${text(mono, 'Observability score', [79, 122], { size: 53, fill: grey })}
        ${text(mono, '74', [67, 307], { size: 174, fill: blue })}
        ${text(mono, '/ 100', [291, 296], { size: 74, fill: grey })}
        <path d="M78 382H794" stroke="#2c2c30" stroke-width="14"/>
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
      refund: `${text(mono, 'refundOrder', [70, 118], { size: 57, fill: '#6ea4fe' })}
        ${text(mono, '4.81 s', [58, 285], { size: 128, fill: ice })}
        ${text(mono, 'failed', [633, 265], { size: 45, fill: '#c98a7c' })}
        ${bars(38, i => `<rect x="${72 + i * 19}" y="355" width="12" height="53" fill="${i < 20 ? '#f6b39a' : '#3a3a40'}"/>`)}`,
    },
  }
}

export async function studio(plate: Sharp, name: string, font: Buffer, output: (name: string) => string) {
  await plate.clone().webp({ quality: 96 }).toFile(output(name))
  const view = views.find(view => view.scene === name)
  if (!view) return
  for (const [scene, content] of Object.entries(readouts(font)[view.scene])) {
    const input = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="630">
      <g transform="matrix(${view.matrix}) translate(-436 -248)">${content}</g></svg>`)
    await plate.clone().composite([{ input }]).webp({ quality: 96 }).toFile(output(scene))
  }
}
