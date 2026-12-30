/** A minimark node: `[tag, props, ...children]`, or a bare string for text. */
type MinimarkNode = string | [string, Record<string, unknown>, ...MinimarkNode[]]

function isElement(node: unknown): node is [string, Record<string, unknown>, ...MinimarkNode[]] {
  return Array.isArray(node) && typeof node[0] === 'string'
}

function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  if (!isElement(node)) return ''
  return node.slice(2).map(textOf).join('')
}

function* accordionItems(node: unknown): Generator<[string, Record<string, unknown>, ...MinimarkNode[]]> {
  if (isElement(node)) {
    if (node[0] === 'accordion-item') yield node
    for (const child of node.slice(2)) yield* accordionItems(child)
  } else if (Array.isArray(node)) {
    for (const child of node) yield* accordionItems(child)
  }
}

/** Every `::accordion-item` on a docs page as a question (its label) and a plain-text answer. */
export function faqQuestions(nodes: unknown): { question: string, answer: string }[] {
  return [...accordionItems(nodes)]
    .map(item => ({
      question: String(item[1].label ?? ''),
      answer: item.slice(2).map(textOf).join(' ').replace(/\s+/g, ' ').trim(),
    }))
    .filter(entry => entry.question && entry.answer)
}
