import sharp from 'sharp'
import { headline } from '../../app/utils/now.ts'
import { fitText, readFont, text } from './render.ts'

interface NowCard {
  title: string
  /** A relief on black, 1731 × 909, with its subject in the center. */
  figure?: Uint8Array
  /** A cut-out render from `server/og`, already faded. */
  artwork?: Uint8Array
}

/** Cards of `/now`: one image, one title, nothing else to read. */
export function createNowRenderer(assets: { light: Uint8Array, wordmark: Uint8Array }) {
  const light = readFont(assets.light)
  const wordmark = Buffer.from(assets.wordmark).toString().replace('<svg ', '<svg x="60" y="46" width="126" height="42" ')

  return async ({ title, figure, artwork }: NowCard) => {
    const { lines, size } = fitText(light, headline(title), { tracking: -0.04, maxSize: 72, maxHeight: 156, column: artwork ? 720 : 1000 })
    const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      ${wordmark}
      ${lines.map((line, i) => text(light, line, [56, 570 - (lines.length - 1 - i) * size * 1.06], { size, tracking: -0.04 })).join('')}
    </svg>`
    const layers: sharp.OverlayOptions[] = []
    // Screen drops the black around the relief. Its subject ends on the right margin, above the title.
    const rise = lines.length > 1 ? 18 : 0
    if (figure) layers.push({ input: await sharp(figure).resize(1040).extract({ left: 0, top: rise, width: 900, height: 546 - rise }).png().toBuffer(), left: 300, top: rise ? 0 : 42, blend: 'screen' })
    // The blue belongs to the page. On the card the ring is the only light.
    if (artwork) layers.push({ input: await sharp(artwork).resize(600).extract({ left: 0, top: 63, width: 560, height: 630 }).modulate({ saturation: 0.1 }).linear(1.12, -14).png().toBuffer(), left: 640, top: 0 })
    layers.push({ input: Buffer.from(overlay) })
    return sharp({ create: { width: 1200, height: 630, channels: 3, background: '#060607' } }).composite(layers).png().toBuffer()
  }
}
