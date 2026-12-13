import { hash } from 'node:crypto'
import type { IconifyJSON } from '@iconify-json/lucide'

type Collections = Record<string, () => IconifyJSON | Promise<IconifyJSON>>

// Each camera in panel.blend projects the display's X and negative Z axes, then its center.
const views = [
  { scene: 'panel', matrix: '95.101 -34.354 13.550 96.154 300.077 337.273' },
  { scene: 'panel-violet', matrix: '92.530 6.826 -22.574 103.869 300.951 333.877' },
  { scene: 'panel-cyan', matrix: '99.092 24.920 -11.014 101.582 244.279 332.908' },
] as const

export function panelView(contentPath: string) {
  return views[hash('sha256', contentPath, 'buffer').readUInt16BE() % views.length]!
}

async function findIcon(name: string, collections: Collections) {
  const [, prefix, key] = /^i-(lucide|simple-icons|custom)[:-]([\w-]+)$/.exec(name) ?? []
  if (!prefix || !key) return
  const set = await collections[prefix]?.()
  if (!set) return
  const icon = set.icons[set.aliases?.[key]?.parent ?? key]
  if (!icon) return
  return {
    body: icon.body,
    left: icon.left ?? set.left ?? 0,
    top: icon.top ?? set.top ?? 0,
    width: icon.width ?? set.width ?? 16,
    height: icon.height ?? set.height ?? 16,
  }
}

export async function panelDisplay(view: typeof views[number], name: string | undefined, collections: Collections) {
  const icon = await findIcon(name ?? '', collections) ?? await findIcon('i-lucide-book-open', collections)
  if (!icon) throw new Error('Missing Lucide book icon in the Nuxt server bundle')

  const scale = 1.52 / Math.max(icon.width, icon.height)
  return `<g transform="translate(700 0) matrix(${view.matrix})">
    <defs>
      <pattern id="pixels" patternUnits="userSpaceOnUse" width=".055" height=".055">
        <circle cx=".0275" cy=".0275" r=".009" fill="#9db8d4" opacity=".24"/>
      </pattern>
    </defs>
    <rect x="-1.1" y="-1.1" width="2.2" height="2.2" rx=".18" fill="url(#pixels)"/>
    <g color="#e4efff" transform="scale(${scale}) translate(${-icon.left - icon.width / 2} ${-icon.top - icon.height / 2})">${icon.body}</g>
  </g>`
}
