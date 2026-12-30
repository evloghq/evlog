import { create, type Font } from 'fontkitten'
import sharp from 'sharp'

interface Card {
  kind: 'landing' | 'docs' | 'app'
  label?: string
  artwork: Uint8Array
  display?: string
  title: string
  description: string
}

export function readFont(bytes: Uint8Array) {
  const font = create(Buffer.from(bytes))
  if (font.isCollection) throw new Error('Expected a single landing font')
  return font
}

function width(font: Font, value: string, tracking: number) {
  return font.glyphsForString(value).reduce((sum, glyph) => sum + glyph.advanceWidth / font.unitsPerEm + tracking, -tracking)
}

// librsvg cannot load a web font. Measure and draw the same outlines regardless of host fonts.
export function text(font: Font, value: string, [x, y]: [number, number], style: { size: number, tracking?: number, fill?: string }) {
  const { size, tracking = 0, fill = '#fff' } = style
  const scale = size / font.unitsPerEm
  let pen = 0
  const paths = font.glyphsForString(value).map((glyph) => {
    const path = `<path transform="translate(${pen} 0)" d="${glyph.path.toSVG()}"/>`
    pen += glyph.advanceWidth + tracking * font.unitsPerEm
    return path
  })
  return `<g fill="${fill}" transform="translate(${x} ${y}) scale(${scale} ${-scale})">${paths.join('')}</g>`
}

const titleTracking = -0.04
const bodyTracking = -0.02
const bodyWidth = 704

export function fitText(font: Font, value: string, style: { tracking: number, maxSize: number, maxHeight: number, column: number }) {
  const { tracking, maxSize, maxHeight, column } = style
  const words = value.trim().split(/[ \n]+/)
  // The landing font has no glyph for a non-breaking space: it only guides the line breaks.
  const plain = (line: string) => line.replaceAll('\u00A0', ' ')
  const measure = (line: string) => width(font, plain(line), tracking)
  for (let size = maxSize; size > 0; size -= 2) {
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next) * size > column) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    lines.push(line)
    if (lines.length * size > maxHeight || lines.some(l => measure(l) * size > column)) continue

    // Avoid leaving a short word alone on the last line.
    const previous = lines.at(-2)
    if (previous?.includes(' ') && measure(line) < measure(previous) * 0.65) {
      const split = previous.lastIndexOf(' ')
      const last = `${previous.slice(split + 1)} ${line}`
      if (measure(last) < measure(previous)) lines.splice(-2, 2, previous.slice(0, split), last)
    }
    return { size, lines: lines.map(plain) }
  }
  throw new Error('Text does not fit the social image')
}

export function fitTitle(font: Font, title: string, hasPanel = false) {
  return fitText(font, title, { tracking: titleTracking, maxSize: 76, maxHeight: 186, column: hasPanel ? bodyWidth : 756 })
}

export function rackDisplay(fonts: { mono: Uint8Array, medium: Uint8Array }) {
  const mono = readFont(fonts.mono)
  const medium = readFont(fonts.medium)
  const rows = ['Simple logging', 'Request context', 'Wide events', 'Structured errors', 'Redaction']
  const slots = rows.map((row, i) => {
    if (i === 2) return text(medium, row, [46, -21], { size: 19, tracking: -0.02 })
    const y = (i - 2) * 55 + Math.sign(i - 2) * 49 - 10
    return `<g opacity="${i === 0 || i === 4 ? 0.35 : 0.74}">
      ${text(mono, `0${i + 1}`, [72, y], { size: 13, fill: '#b5b5b5' })}
      ${text(medium, row, [100, y], { size: 16 })}
    </g>`
  })
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="630">
  <g transform="translate(128 343) skewY(-9.09)">
    ${slots.join('')}
    ${text(mono, 'POST /api/checkout', [46, 2], { size: 15, fill: '#b8d8ff' })}
    ${text(mono, '1.20 s', [261, 2], { size: 15 })}
    ${text(mono, 'usr_c7ee', [46, 23], { size: 15, fill: '#cccac6' })}
    ${text(mono, '402 Card declined', [162, 23], { size: 15, fill: '#ffb39c' })}
  </g></svg>`)
}

export function createOgRenderer(assets: { light: Uint8Array, regular: Uint8Array, wordmark: Uint8Array }) {
  const light = readFont(assets.light)
  const regular = readFont(assets.regular)
  const labels = { landing: '', docs: 'Docs', app: '' }
  const wordmark = Buffer.from(assets.wordmark).toString().replace('<svg ', '<svg x="56" y="40" width="132" height="44" ')

  return (card: Card) => {
    const title = fitTitle(light, card.title, !!card.display)
    const description = card.description.replaceAll('`', '')
    const intro = description.split(/(?<=[.!?])\s+/)[0]!
    const summary = card.kind === 'docs' && intro.length >= 50 ? intro : description
    const body = fitText(regular, summary, { tracking: bodyTracking, maxSize: 32, maxHeight: 128, column: bodyWidth })
    const titleHeight = title.lines.length * title.size * 1.06
    const bodyHeight = summary ? body.lines.length * body.size * 1.36 + 14 : 0
    const top = 336 - (titleHeight + bodyHeight) / 2
    const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      ${card.display ?? ''}
      ${wordmark}
      ${text(regular, card.label ?? labels[card.kind], [206, 75], { size: 27, tracking: -0.02, fill: '#bbb9b5' })}
      ${title.lines.map((line, i) => text(light, line, [52, top + (1.06 * i + 0.8) * title.size], { size: title.size, tracking: titleTracking })).join('')}
      ${body.lines.map((line, i) => text(regular, line, [56, top + titleHeight + 14 + (i * 1.36 + 0.86) * body.size], { size: body.size, tracking: bodyTracking, fill: '#c8c7c4' })).join('')}
    </svg>`
    return sharp({ create: { width: 1200, height: 630, channels: 3, background: '#08080a' } })
      .composite([{ input: Buffer.from(card.artwork), left: 700, top: 0 }, { input: Buffer.from(overlay) }]).png().toBuffer()
  }
}
