import type { ElementNode, Node } from 'comark'
import { pascalCase } from 'comark/utils'

// Start a single hover immediately. During a sweep, skip the rows between the first and last.
export function createPageIntent<T>(prefetch: (href: string) => T, prepare?: (page: NonNullable<Awaited<T>>) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let current = 0
  function cancel() {
    clearTimeout(timer)
    timer = undefined
    current++
  }
  function hover(href: string) {
    const first = timer === undefined
    cancel()
    const id = current
    const request = first ? prefetch(href) : undefined
    timer = setTimeout(async () => {
      timer = undefined
      const page = await (first ? request : prefetch(href))
      if (id === current && page) prepare?.(page)
    }, 80)
  }
  return { hover, cancel }
}

// Comark builds ordinary children eagerly. An explicit default slot keeps each
// fence's label available but builds its highlighted tokens only when selected.
function deferTabCode(node: Node, grouped = false): Node {
  if (!Array.isArray(node) || node[0] === null) return node
  if (node[0] === 'pre') {
    if (!grouped) return node
    const [tag, attrs, ...children] = node
    return [tag, attrs, ['template', { name: 'default' }, ...children]]
  }
  const tabs = node[0] === 'framework-tabs' || node[0] === 'code-group'
  let copy: ElementNode | undefined
  for (let i = 2; i < node.length; i++) {
    const child = node[i]
    if (!Array.isArray(child)) continue
    const next = deferTabCode(child, tabs)
    if (next === child) continue
    copy ??= [...node]
    copy[i] = next
  }
  return copy ?? node
}

// Split only between top-level blocks so lists, tables and interactive groups stay intact.
export function pageParts<T extends { nodes: Node[] }>(page: T, fromTop: boolean) {
  if (!fromTop) return { opening: page }
  const nodes = page.nodes.map(node => deferTabCode(node))
  // A demo or a snippet with its output usually fills the rest of the viewport.
  const example = nodes.slice(0, 6).findIndex(node => Array.isArray(node) && node[0]
    && ['emits', 'wide-event-collapse', 'drain-timeline', 'framework-tabs'].includes(node[0]))
  let count = example === -1 ? 6 : example + 1
  const last = nodes[count - 1]
  if (Array.isArray(last) && last[0] && /^h[2-4]$/.test(last[0])) count++
  if (nodes.length <= count) return { opening: { ...page, nodes } }
  return {
    opening: { ...page, nodes: nodes.slice(0, count) },
    rest: { ...page, nodes: nodes.slice(count) },
  }
}

// Comark resolves guide components by tag. A code fence can contain thousands of
// highlighting spans, none of which need their own component chunk.
export function pageComponents(nodes: Node[]) {
  const names = new Set<string>()
  function visit(node: Node) {
    if (!Array.isArray(node) || !node[0] || node[0] === 'pre') return
    const [tag, , ...children] = node
    names.add(pascalCase(tag))
    children.forEach(visit)
  }
  nodes.forEach(visit)
  return [...names]
}

// Keep only recent bodies in the tab, for at most the site's five-minute ISR window.
export function createPageCache<T>() {
  const pages = new Map<string, { expires: number, request: Promise<T | null> }>()

  return (key: string, load: () => Promise<T | null>) => {
    const cached = pages.get(key)
    if (cached && cached.expires > Date.now()) return cached.request

    pages.delete(key)
    if (pages.size >= 12) pages.delete(pages.keys().next().value!)
    const request = load()
    pages.set(key, { expires: Date.now() + 300_000, request })

    // A failed prefetch must not turn a later click into a 404.
    const forget = () => {
      if (pages.get(key)?.request === request) pages.delete(key)
    }
    request.then(page => {
      if (page === null) forget()
    }, forget)
    return request
  }
}
