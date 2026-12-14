/**
 * Matches lines of code inside an `::emits` block to the top-level event fields they produce,
 * so hovering or focusing a code line lights its field in the emitted output (and vice versa).
 */

const SKIP_FIELDS = new Set(['timestamp', 'level', 'service', 'environment', 'duration', 'durationMs'])

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function containsKey(line: string, key: string): boolean {
  const escaped = escapeRegExp(key)
  // Object literal key (`user: {`, `'user':`, `"user":`), shorthand (`{ user }`, `{ user,`),
  // property access (`event.user`, `.audit(`), or string literal for paths/rules.
  const pattern = new RegExp(`(?:^|[^\\w$])${escaped}(?:\\s*[:,})\\]]|\\s*\\(|\\.)`)
  return pattern.test(line)
}

/**
 * Given the lines of code in an `::emits` snippet and the top-level field names of the
 * emitted event, returns the field names each code line writes or configures.
 */
export function matchCodeFields(codeLines: string[], eventFields: string[]): string[][] {
  const fields = eventFields.filter(field => !SKIP_FIELDS.has(field))
  if (!fields.length) return codeLines.map(() => [])

  const hasError = fields.includes('error')
  const hasAudit = fields.includes('audit')
  const hasRequestMeta = fields.some(field => field === 'method' || field === 'path' || field === 'requestId' || field === 'status')

  const result: string[][] = []
  let inErrorBlock = false
  let errorDepth = 0
  let inAuditBlock = false
  let auditDepth = 0

  for (const raw of codeLines) {
    const line = raw.trim()
    const matched = new Set<string>()
    if (!line || line.startsWith('//') || line.startsWith('*') || line.startsWith('import ')) {
      result.push([])
      continue
    }

    const opens = (line.match(/[({]/g)?.length ?? 0) - (line.match(/[)}]/g)?.length ?? 0)

    if (hasError) {
      if (/\b(?:createError|log\.error|throw\s|errors\.)/.test(line)) {
        matched.add('error')
        if (fields.includes('status') && /\bstatus\b/.test(line)) matched.add('status')
        if (opens > 0) {
          inErrorBlock = true
          errorDepth = opens
        }
      } else if (inErrorBlock) {
        matched.add('error')
        if (fields.includes('status') && /\bstatus\s*:/.test(line)) matched.add('status')
        errorDepth += opens
        if (errorDepth <= 0) inErrorBlock = false
      }
    }

    if (hasAudit) {
      if (/\blog\.audit\b/.test(line)) {
        matched.add('audit')
        if (opens > 0) {
          inAuditBlock = true
          auditDepth = opens
        }
      } else if (inAuditBlock) {
        matched.add('audit')
        auditDepth += opens
        if (auditDepth <= 0) inAuditBlock = false
      }
    }

    for (const field of fields) {
      if (field === 'error' || field === 'audit') continue
      if (containsKey(line, field)) matched.add(field)
    }

    // Request/route handler declarations correspond to the request metadata fields.
    if (hasRequestMeta && !matched.size) {
      if (/\b(?:createRequestLogger|useLogger|defineEventHandler|defineHandler|withEvlog)\b|\bapp\.(?:get|post|put|patch|delete)\s*\(|\bHttpRouter\.add\b|@(?:Get|Post|Put|Patch|Delete)\(/.test(line)) {
        if (fields.includes('method')) matched.add('method')
        if (fields.includes('path')) matched.add('path')
        if (fields.includes('requestId')) matched.add('requestId')
      }
    }

    result.push([...matched])
  }

  return result
}

/**
 * Computes which lines in `next` differ from `prev` (normalized for indentation), so switching
 * frameworks in `FrameworkTabs` can briefly spotlight the lines that changed.
 */
export function changedLineIndices(prev: string[], next: string[]): number[] {
  if (!prev.length || !next.length) return []
  const prevCounts = new Map<string, number>()
  for (const line of prev) {
    const key = line.trim()
    if (!key) continue
    prevCounts.set(key, (prevCounts.get(key) ?? 0) + 1)
  }

  const changed: number[] = []
  const remaining = new Map(prevCounts)
  for (let i = 0; i < next.length; i++) {
    const key = next[i]!.trim()
    if (!key) continue
    const count = remaining.get(key) ?? 0
    if (count > 0) {
      remaining.set(key, count - 1)
    } else {
      changed.push(i)
    }
  }
  return changed
}

/**
 * Maps file extensions and well-known config filenames to icon names from the bundled collections
 * (`lucide` / `vscode-icons` / `simple-icons`) without tinting monochrome marks.
 */
/**
 * Ensures a `<code>` element rendered by Rangi (flat token spans + `\n` text nodes) is partitioned
 * into per-line `<span class="line">` elements, preserving exact textContent, copy output, and tokens.
 */
export function ensureCodeLines(pre: HTMLElement): HTMLElement[] {
  const existing = [...pre.querySelectorAll<HTMLElement>(':scope > code > .line, :scope > .line')]
  if (existing.length) return existing
  const code = pre.querySelector<HTMLElement>('code')
  if (!code) return []

  const groups: Node[][] = [[]]
  for (const child of [...code.childNodes]) {
    if (child.nodeType === Node.TEXT_NODE) {
      const value = child.nodeValue ?? ''
      if (!value.includes('\n')) {
        groups.at(-1)!.push(child)
      } else {
        const parts = value.split('\n')
        parts.forEach((part, idx) => {
          if (idx > 0) groups.push([])
          if (part) groups.at(-1)!.push(document.createTextNode(part))
        })
      }
    } else if (child.nodeType === Node.ELEMENT_NODE && child.textContent?.includes('\n')) {
      const el = child as HTMLElement
      const parts = (el.textContent ?? '').split('\n')
      parts.forEach((part, idx) => {
        if (idx > 0) groups.push([])
        if (part) {
          const clone = el.cloneNode(false) as HTMLElement
          clone.textContent = part
          groups.at(-1)!.push(clone)
        }
      })
    } else {
      groups.at(-1)!.push(child)
    }
  }

  // Drop a trailing empty line created solely by a final newline so we don't render an extra blank row.
  if (groups.length > 1 && groups.at(-1)!.length === 0) groups.pop()

  const frag = document.createDocumentFragment()
  const lines: HTMLElement[] = []
  groups.forEach((nodes, idx) => {
    const span = document.createElement('span')
    span.className = 'line'
    if (nodes.length) {
      nodes.forEach(n => span.appendChild(n))
    } else {
      span.textContent = ' '
    }
    frag.appendChild(span)
    // Preserve newline in textContent for copy-paste; CSS `[&_.line]:block` already puts each line on its own row,
    // so we omit literal `\n` text nodes between block spans to avoid double-spaced lines, and rely on innerText / source prop.
    lines.push(span)
    void idx
  })

  code.replaceChildren(frag)
  return lines
}

/**
 * Maps file extensions and well-known config filenames to icon names from the bundled collections
 * (`lucide` / `vscode-icons` / `simple-icons`) without tinting monochrome marks.
 */
export function filenameMeta(name: string): { dir?: string, base: string, icon: string } {
  const cleaned = name.trim()
  const slash = cleaned.lastIndexOf('/')
  const dir = slash > 0 ? cleaned.slice(0, slash + 1) : undefined
  const base = slash > 0 ? cleaned.slice(slash + 1) : cleaned
  const lower = base.toLowerCase()

  if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts') || lower.endsWith('.tsx')) {
    return { dir, base, icon: 'i-lucide-file-code-2' }
  }
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs') || lower.endsWith('.jsx')) {
    return { dir, base, icon: 'i-lucide-file-code-2' }
  }
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) {
    return { dir, base, icon: 'i-lucide-braces' }
  }
  if (lower.endsWith('.vue') || lower.endsWith('.svelte') || lower.endsWith('.astro')) {
    return { dir, base, icon: 'i-lucide-file-code' }
  }
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower === 'terminal' || lower === 'output') {
    return { dir, base, icon: 'i-lucide-terminal' }
  }
  if (lower.endsWith('.yml') || lower.endsWith('.yaml') || lower.endsWith('.toml') || lower.endsWith('.env')) {
    return { dir, base, icon: 'i-lucide-sliders-horizontal' }
  }
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) {
    return { dir, base, icon: 'i-lucide-file-text' }
  }
  return { dir, base, icon: 'i-lucide-file' }
}
