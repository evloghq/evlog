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
    const node = findDeclaration(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true), symbol)
    if (!node) return { found: false, hash: null, text: null }
    text = node.getText()
    return { found: true, hash: hash(tokens(text).join(' ')), text }
  }
  if (pointer) {
    const value = resolvePointer(YAML.parse(source, { maxAliasCount: -1 }), pointer)
    if (value === undefined) return { found: false, hash: null, text: null }
    text = JSON.stringify(value)
  }
  return { found: true, hash: hash(text), text }
}

const CLOSERS = new Set([')', ']', '}'])
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 12)

function tokens(text) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text)
  const out = []
  while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) out.push(scanner.getTokenText())
  // A formatter adds or drops trailing commas without changing what the code does.
  return out.filter((token, i) => token !== ',' || !CLOSERS.has(out[i + 1]))
}

/** `name` is a top-level declaration; `Class.member` is a member of a top-level class. */
function findDeclaration(file, symbol) {
  const [outer, member] = symbol.split('.')
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement)) {
      if (!member && statement.declarationList.declarations.some(d => d.name.getText() === outer)) return statement
      continue
    }
    if (statement.name?.getText() !== outer) continue
    if (!member) return statement
    if (ts.isClassDeclaration(statement)) return statement.members.find(m => m.name?.getText() === member) ?? null
  }
  return null
}

export function resolvePointer(document, pointer) {
  return pointer.split('/').slice(1)
    .map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((value, key) => value?.[key], document)
}
