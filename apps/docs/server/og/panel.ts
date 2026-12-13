import { hash } from 'node:crypto'
import type { IconifyJSON } from '@iconify-json/lucide'

type Collections = Record<string, () => IconifyJSON | Promise<IconifyJSON>>

// The camera projects an 872 × 496 readout centered on the glass into the 500 × 630 crop.
export const views = [
  { scene: 'display', matrix: '0.29992 -0.02543 0.00014 0.32227 323.71 315' },
  { scene: 'scan', matrix: '0.28240 -0.05138 0.00026 0.34304 318.67 315' },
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

  const scale = 382 / Math.max(icon.width, icon.height)
  return `<g transform="translate(700 0) matrix(${view.matrix})">
    <g color="#e6edf4" transform="scale(${scale}) translate(${-icon.left - icon.width / 2} ${-icon.top - icon.height / 2})">${icon.body}</g>
  </g>`
}
