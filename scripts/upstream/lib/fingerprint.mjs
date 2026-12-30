import { createHash } from 'node:crypto'
import ts from 'typescript'
import YAML from 'yaml'

/**
 * The part of an upstream file a marker follows, and a hash of it.
 *
 * A declaration is hashed from its tokens, so reformatting and comment edits
 * upstream do not count as a change. A JSON pointer is hashed from the parsed
 * value. A marker with neither follows the whole file, byte for byte.
 * `found` is false when the declaration or pointer no longer exists.
 */
export function fingerprint(source, path, { symbol = null, pointer = null } = {}) {
  let text = source
  if (symbol) {
    const nodes = findDeclarations(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true), symbol)
    if (nodes.length === 0) return { found: false, hash: null, text: null }
    // The text keeps leading comments, where a quoted limit or rule often lives; the hash ignores them.
    text = nodes.map(node => ownText(node, source)).join('\n')
    return { found: true, hash: hash(nodes.flatMap(tokens).join(' ')), text }
  }
  if (pointer) {
    const value = resolvePointer(YAML.parse(source, { maxAliasCount: -1 }), pointer)
    if (value === undefined) return { found: false, hash: null, text: null }
    text = JSON.stringify(value)
  }
  return { found: true, hash: hash(text), text }
}

const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 12)

/** A declaration with its leading comments, minus a comment that trails the previous token on its line. */
function ownText(node, source) {
  const from = node.getFullStart()
  const trailing = from > 0 ? ts.getTrailingCommentRanges(source, from) ?? [] : []
  return source.slice(trailing.at(-1)?.end ?? from, node.getEnd()).trim()
}

/**
 * Tokens from the parsed tree, each node opened by its kind, so a regex literal
 * stays one token and a newline that ends a statement changes the hash.
 */
function tokens(node) {
  const children = node.getChildren().filter(child => !ts.isJSDoc(child))
  if (children.length === 0) return [node.kind === ts.SyntaxKind.OmittedExpression ? '<hole>' : node.getText()]
  return [`<${node.kind}`, ...children.flatMap((child, i) => {
    // A formatter adds or drops trailing commas without changing what the code does.
    const trailingComma = child.kind === ts.SyntaxKind.CommaToken && node.kind === ts.SyntaxKind.SyntaxList && i === children.length - 1
    return trailingComma ? [] : tokens(child)
  }), '>']
}

/**
 * `name` is a top-level declaration; `Class.member` is a member of a top-level
 * class. Overloads and merged declarations all count, in source order.
 */
function findDeclarations(file, symbol) {
  const [outer, member] = symbol.split('.')
  return file.statements.flatMap((statement) => {
    if (ts.isVariableStatement(statement)) {
      return !member && statement.declarationList.declarations.some(d => d.name.getText() === outer) ? [statement] : []
    }
    if (statement.name?.getText() !== outer) return []
    if (!member) return [statement]
    return ts.isClassDeclaration(statement) ? statement.members.filter(m => m.name?.getText() === member) : []
  })
}

export function resolvePointer(document, pointer) {
  return pointer.split('/').slice(1)
    .map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((value, key) => value?.[key], document)
}
