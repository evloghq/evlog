// node scripts/og.ts writes the landing and the other apps' cards. For an article: node scripts/og.ts post.png public/now/affected.webp "Title"
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { create } from 'fontkitten'
import sharp from 'sharp'
import { views } from '../server/og/panel.ts'
import { createNowRenderer } from '../server/og/now.ts'
import { createOgRenderer, text } from '../server/og/render.ts'

const asset = (file: string) => readFileSync(resolve(import.meta.dirname, '../public/landing', file))
const render = createOgRenderer({
  light: asset('fonts/geist-300.woff'),
  regular: asset('fonts/geist-400.woff'),
  wordmark: readFileSync(resolve(import.meta.dirname, '../app/assets/brand/evlog-dark.svg')),
})

const [, , preview, figure, title] = process.argv
if (preview && !title) {
  throw new Error('Usage: node scripts/og.ts post.png public/now/<figure>.webp "Title"')
}
const artwork = (name: string) => readFileSync(resolve(import.meta.dirname, `../server/og/${name}.webp`))

if (preview) {
  const renderNow = createNowRenderer({
    light: asset('fonts/geist-300.woff'),
    wordmark: readFileSync(resolve(import.meta.dirname, '../app/assets/brand/evlog-dark.svg')),
  })
  writeFileSync(preview, await renderNow({ title: title!, figure: readFileSync(figure!) }))
} else {
  const mono = create(asset('fonts/commit-mono-400.woff'))
  if (mono.isCollection) throw new Error('Expected a single Commit Mono font')
  const [, icon] = /<path [^>]*d="([^"]+)"/.exec(readFileSync(resolve(import.meta.dirname, '../app/assets/brand/evlog-icon-dark.svg'), 'utf8'))!
  const screen = (view: typeof views[number], content: string) => ({
    artwork: artwork(view.scene),
    display: `<g transform="translate(700 0) matrix(${view.matrix})">${content}</g>`,
  })
  const [display, scan] = views
  const runs = [38, 52, 47, 66, 60, 82, 74, 98, 91, 118, 109, 136, 128, 152]
  const cards = {
    '../public/og.png': {
      kind: 'landing',
      artwork: artwork('rack'),
      title: 'Observability for you and your agents',
      description: 'evlog captures the user, timing, and errors in one wide event per request.',
    },
    '../../just-use-evlog/public/og.jpg': {
      kind: 'app',
      ...screen(display, `<path transform="translate(-140 0) scale(1.3)" fill="#f4f4f5" fill-rule="evenodd" d="${icon}"/>`),
      title: 'Just fucking use evlog',
      description: 'Wide events and structured errors for TypeScript. One log per operation, zero scavenger hunt.',
    },
    '../../telemetry/public/og.png': {
      kind: 'app',
      label: 'Telemetry',
      ...screen(display, `${text(mono, 'runs', [-362, -110], { size: 58, fill: '#9b9ba1' })}
        ${text(mono, '98.6% ok', [80, -110], { size: 58, fill: '#bdd6fe' })}
        ${runs.map((n, i) => `<path d="M${-344 + i * 53} 160v${-n * 1.45}" stroke="${i === runs.length - 1 ? '#4087fd' : '#5b5b61'}" stroke-width="26"/>`).join('')}
        <path d="M-362 176H362" stroke="#9b9ba1" stroke-width="3"/>`),
      title: 'Self-hosted CLI telemetry',
      description: 'Run totals, success and error rates, environments, top commands, and a raw events browser.',
    },
    '../../lab/public/og.png': {
      kind: 'app',
      label: 'Labs',
      ...screen(scan, `<g fill="none" stroke="#f4f4f5" stroke-width="12">
          <path d="M-300 -70v-90h90M300 -70v-90h-90M-300 40v90h90M300 40v90h-90"/>
        </g>
        <path d="M-70 -72L74 -15L-70 42Z" fill="#bdd6fe"/>
        <path d="M-300 182H300" stroke="#2c2c30" stroke-width="12"/>
        <path d="M-300 182H60" stroke="#4087fd" stroke-width="12"/>`),
      title: 'Render labs',
      description: 'Compose and render shots in the browser. Stage it live, then tilt, focus, bloom and grade.',
    },
  } satisfies Record<string, Parameters<typeof render>[0]>
  for (const [file, card] of Object.entries(cards)) {
    const image = sharp(await render(card))
    await (file.endsWith('.jpg') ? image.jpeg({ quality: 92, chromaSubsampling: '4:4:4' }) : image).toFile(resolve(import.meta.dirname, file))
  }
}
