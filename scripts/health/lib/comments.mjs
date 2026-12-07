import ts from 'typescript'

function isExported(node) {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some(m => m.kind === ts.SyntaxKind.ExportKeyword || m.kind === ts.SyntaxKind.DefaultKeyword)
}

function declaredName(node) {
  if (ts.isVariableStatement(node)) return node.declarationList.declarations.map(d => d.name.getText()).join(', ')
  return node.name?.getText() ?? '(anonymous)'
}

const DECLARATIONS = [ts.isFunctionDeclaration, ts.isVariableStatement, ts.isClassDeclaration, ts.isInterfaceDeclaration, ts.isTypeAliasDeclaration, ts.isEnumDeclaration]

/** Names re-exported with `export { a, b }` at the bottom of a module count as exported. */
function reexportedNames(source) {
  const names = new Set()
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) names.add((element.propertyName ?? element.name).text)
    }
  }
  return names
}

/**
 * `jsdoc-internal` findings: a JSDoc block on a top-level declaration the module
 * does not export. The repository allows JSDoc on exported APIs only, unless it
 * carries a constraint the code cannot say, so each one is for a reviewer to weigh.
 */
export function commentFindings(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const reexported = reexportedNames(source)
  const findings = []
  const lineOf = pos => source.getLineAndCharacterOfPosition(pos).line + 1

  for (const statement of source.statements) {
    if (!DECLARATIONS.some(is => is(statement)) || isExported(statement)) continue
    const name = declaredName(statement)
    if (name.split(', ').some(n => reexported.has(n))) continue
    const jsdoc = ts.getJSDocCommentsAndTags(ts.isVariableStatement(statement) ? statement.declarationList.declarations[0] : statement)
      .find(ts.isJSDoc)
    if (!jsdoc) continue
    const body = jsdoc.getText(source).replace(/^\/\*\*|\*\/$/g, '').replace(/^\s*\* ?/gm, '').trim()
    findings.push({ kind: 'jsdoc-internal', file, line: lineOf(jsdoc.getStart(source)), name, lines: body.split('\n').length, text: body })
  }

  return findings
}
