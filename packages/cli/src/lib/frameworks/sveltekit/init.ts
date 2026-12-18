import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { BindingPattern, Expression, Node, Program, TSModuleDeclaration, TSPropertySignature, TSSignature, TSType, VariableDeclaration } from 'oxc-parser'
import type { ConfigFile, Splice } from '../../init/edit'
import { addImport, applySplices, importsEnd, indentUnit, readConfig } from '../../init/edit'
import type { ManualStep, WiringInput, WiringPlan } from '../../init/wiring'
import { walkAst } from '../../map/parse'
import { addVitePluginStep, evlogConfigImport, firstExisting } from '../../init/wiring'

const KIT_HOOKS = '@sveltejs/kit/hooks'

/** Names the spliced code declares or imports at the top level of the hooks file. */
const SPLICED_NAMES = ['initLogger', 'toLoggerConfig', 'toMiddlewareOptions', 'createEvlogHooks', 'config', 'evlogHooks', 'withEvlogErrors', 'appHandleError']

const SETUP = `import { initLogger, toLoggerConfig, toMiddlewareOptions } from 'evlog'
import { createEvlogHooks } from 'evlog/sveltekit'`

function hooksTemplate(configImport: string): string {
  return `${SETUP}
import config from '${configImport}'

initLogger(toLoggerConfig(config))

export const { handle, handleError } = createEvlogHooks(toMiddlewareOptions(config))
`
}

const APP_TYPES = `import type { ForkableLogger } from 'evlog'

declare global {
  namespace App {
    interface Locals {
      log: ForkableLogger
    }
  }
}

export {}
`

const LOCALS_LOG = `log: import('evlog').ForkableLogger`

function lineIndent(source: string, at: number): string {
  return source.slice(source.lastIndexOf('\n', at - 1) + 1).match(/^[\t ]*/)?.[0] ?? ''
}

/** A file with no import or export is a script, whose top-level declarations are global already. */
function isModule(program: Program): boolean {
  return program.body.some(statement => statement.type === 'ImportDeclaration' || statement.type === 'TSExportAssignment' || statement.type.startsWith('Export')
    || (statement.type === 'TSImportEqualsDeclaration' && statement.moduleReference.type === 'TSExternalModuleReference'))
}

/** Every global `namespace App`, which TypeScript merges: inside `declare global` in a module, at the top level in a script. */
function appNamespaces(program: Program): TSModuleDeclaration[] {
  const module = isModule(program)
  return program.body.flatMap(statement => statement.type === 'TSModuleDeclaration' ? statement.global ? statement.body.body : module ? [] : [statement] : [])
    .flatMap(candidate => candidate.type === 'TSModuleDeclaration' && !candidate.global && candidate.id.type === 'Identifier' && candidate.id.name === 'App' ? [candidate] : [])
}

function isLog(member: TSSignature): member is TSPropertySignature {
  if (member.type !== 'TSPropertySignature') return false
  return member.key.type === 'Identifier' ? member.key.name === 'log' : member.key.type === 'Literal' && member.key.value === 'log'
}

/** The `log` member of `App.Locals`, in an interface or an object type alias. */
function localsLog(program: Program): TSPropertySignature | undefined {
  const members = appNamespaces(program).flatMap(app => app.body?.body ?? []).flatMap((statement) => {
    if (statement.type === 'TSInterfaceDeclaration' && statement.id.name === 'Locals') return statement.body.body
    if (statement.type === 'TSTypeAliasDeclaration' && statement.id.name === 'Locals' && statement.typeAnnotation.type === 'TSTypeLiteral') return statement.typeAnnotation.members
    return []
  })
  return members.find(isLog)
}

/** `ForkableLogger`, `evlog.ForkableLogger` or `import('evlog').ForkableLogger`; an array, union or other wrapper is not a logger. */
function isLoggerType(type: TSType): boolean {
  const name = type.type === 'TSTypeReference' ? type.typeName : type.type === 'TSImportType' ? type.qualifier : null
  const last = name?.type === 'TSQualifiedName' ? name.right : name
  return last?.type === 'Identifier' && last.name === 'ForkableLogger'
}

/** Whether `App.Locals` declares a required `log` typed as a `ForkableLogger`; an optional one fails strict null checks on `event.locals.log`. */
function localsTyped(program: Program): boolean {
  const log = localsLog(program)
  return !!log?.typeAnnotation && !log.optional && isLoggerType(log.typeAnnotation.typeAnnotation)
}

/** Adds `log` to `App.Locals`; `null` when there is no `namespace App`, or `Locals` is typed in a way it cannot be added to. */
function localsPatch(source: string, program: Program): string | null {
  const apps = appNamespaces(program)
  const [app] = apps
  if (!app?.body) return null
  const semi = /;\r?\n/.test(source) ? ';' : ''
  const unit = indentUnit(source)
  const members = (indent: string) => `{\n${indent}${unit}${LOCALS_LOG}${semi}\n${indent}}`

  const declared = apps.flatMap(namespace => namespace.body?.body ?? []).filter(statement => (statement.type === 'TSInterfaceDeclaration' || statement.type === 'TSTypeAliasDeclaration') && statement.id.name === 'Locals')
  if (declared.length > 1) return null
  const [locals] = declared
  if (locals) {
    if (locals.type !== 'TSInterfaceDeclaration') return null
    const { body } = locals
    if (body.body.some(isLog)) return null
    const last = body.body.at(-1)
    if (!last) return applySplices(source, [{ at: body.start, end: body.end, text: members(lineIndent(source, locals.start)) }])
    const separator = [';', ','].find(char => source[last.end - 1] === char) ?? ''
    if (!source.slice(body.start, body.end).includes('\n')) {
      return applySplices(source, [{ at: last.end, text: `${separator ? '' : ';'} ${LOCALS_LOG}${separator}` }])
    }
    // After a trailing comment, which belongs to the member it follows.
    const rest = /^[\t ]*(?:\/\/[^\r\n]*|\/\*[^\r\n]*?\*\/[\t ]*)?(?=\r?\n)/.exec(source.slice(last.end, body.end))
    const at = last.end + (rest?.[0].length ?? 0)
    return applySplices(source, [{ at, text: `\n${lineIndent(source, last.start)}${LOCALS_LOG}${separator}` }])
  }

  // `sv create` ships every App interface commented out.
  const commented = /^([\t ]*)\/\/ *interface Locals \{\}[\t ]*$/m.exec(source.slice(app.body.start, app.body.end))
  if (commented) {
    const at = app.body.start + commented.index
    const [line, indent = ''] = commented
    return applySplices(source, [{ at, end: at + line.length, text: `${indent}interface Locals ${members(indent)}` }])
  }

  const outer = lineIndent(source, app.start)
  const inline = !source.slice(app.body.start, app.body.end).includes('\n')
  return applySplices(source, [{ at: app.body.start + 1, text: `\n${outer}${unit}interface Locals ${members(outer + unit)}${inline ? `\n${outer}` : ''}` }])
}

/** Offsets in `export const handleError = …` or `export function handle() {}`. */
interface RenamableExport {
  exportStart: number
  declarationStart: number
  nameStart: number
  /** Where the name ends in the source, which differs from its length for a name with an escape. */
  nameEnd: number
}

interface HooksShape {
  /** The value of `export const handle = …`, or `null` when the file exports no handle. */
  handle: Expression | null
  /** `export function handle() {}`, renamed in place since a declaration cannot be wrapped. */
  handleFunction: RenamableExport | null
  /** `manual` for a shape that cannot be renamed in place. */
  handleError: RenamableExport | 'manual' | null
  /** Whether `sequence` is bound to Kit's. */
  kitSequence: boolean
}

function bindingNames(pattern: BindingPattern, names: Set<string>): void {
  if (pattern.type === 'Identifier') names.add(pattern.name)
  if (pattern.type === 'AssignmentPattern') bindingNames(pattern.left, names)
  if (pattern.type === 'ArrayPattern') pattern.elements.forEach(element => element && bindingNames(element.type === 'RestElement' ? element.argument : element, names))
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      bindingNames(property.type === 'Property' ? property.value : property.argument, names)
    }
  }
}

/** Every name the module scope binds, including a `var` in a top-level block, which hoists out of it. */
function moduleBindings(program: Program): Set<string> {
  const names = new Set<string>()
  const functions: Node[] = []
  const vars: VariableDeclaration[] = []
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      statement.specifiers.forEach(specifier => names.add(specifier.local.name))
      continue
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if ((declaration?.type === 'FunctionDeclaration' || declaration?.type === 'TSDeclareFunction' || declaration?.type === 'ClassDeclaration' || declaration?.type === 'TSEnumDeclaration') && declaration.id) names.add(declaration.id.name)
    if (declaration?.type === 'TSModuleDeclaration' && declaration.id.type === 'Identifier') names.add(declaration.id.name)
    if (declaration?.type === 'VariableDeclaration') declaration.declarations.forEach(declarator => bindingNames(declarator.id, names))
    walkAst(statement, (child) => {
      if (child.type === 'FunctionDeclaration' || child.type === 'FunctionExpression' || child.type === 'ArrowFunctionExpression' || child.type === 'StaticBlock') functions.push(child)
      if (child.type === 'VariableDeclaration' && child.kind === 'var') vars.push(child)
    })
  }
  for (const declaration of vars) {
    if (functions.some(scope => scope.start < declaration.start && declaration.end <= scope.end)) continue
    declaration.declarations.forEach(declarator => bindingNames(declarator.id, names))
  }
  return names
}

/**
 * What a hooks file exports, or `null` when its `handle` is a shape a splice
 * cannot wrap: an overloaded function, an `export { handle }`, a re-export,
 * an import below other code.
 */
function readHooks(program: Program): HooksShape | null {
  const shape: HooksShape = { handle: null, handleFunction: null, handleError: null, kitSequence: false }
  let pastImports = false

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      // The setup goes after the last import, which would put it below code that uses evlogHooks.
      if (pastImports) return null
      for (const specifier of statement.specifiers) {
        if (statement.source.value === KIT_HOOKS && statement.importKind !== 'type' && specifier.type === 'ImportSpecifier' && specifier.importKind !== 'type' && specifier.local.name === 'sequence') {
          const { imported } = specifier
          shape.kitSequence = (imported.type === 'Identifier' ? imported.name : imported.value) === 'sequence'
        }
      }
      continue
    }
    pastImports = true
    if (statement.type === 'ExportAllDeclaration') return null

    const exported = statement.type === 'ExportNamedDeclaration'
    const declaration = exported ? statement.declaration : statement
    if (exported) {
      for (const specifier of statement.specifiers) {
        const name = specifier.exported.type === 'Literal' ? specifier.exported.value : specifier.exported.name
        if (name === 'handle') return null
        if (name === 'handleError') shape.handleError = 'manual'
      }
    }

    if (declaration?.type === 'FunctionDeclaration' || declaration?.type === 'TSDeclareFunction' || declaration?.type === 'ClassDeclaration') {
      const name = declaration.id?.name
      if (!name) continue
      // An overload signature or a second declaration leaves nothing single to rename.
      const single = declaration.type === 'FunctionDeclaration' && declaration.id
        ? { exportStart: statement.start, declarationStart: declaration.start, nameStart: declaration.id.start, nameEnd: declaration.id.end }
        : null
      if (exported && name === 'handle') {
        if (shape.handleFunction || !single) return null
        shape.handleFunction = single
      }
      if (exported && name === 'handleError') shape.handleError = !shape.handleError && single ? single : 'manual'
    }
    if (exported && declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        const names = new Set<string>()
        bindingNames(declarator.id, names)
        if (names.has('handleError')) {
          const { id } = declarator
          // Un-exporting a declaration with more than one declarator would un-export the others too.
          shape.handleError = !shape.handleError && declaration.kind === 'const' && declaration.declarations.length === 1 && id.type === 'Identifier'
            ? { exportStart: statement.start, declarationStart: declaration.start, nameStart: id.start, nameEnd: id.typeAnnotation?.start ?? id.end }
            : 'manual'
        }
        if (!names.has('handle')) continue
        // A `let` reassigned later would drop evlog's handle.
        if (declaration.kind !== 'const' || declarator.id.type !== 'Identifier' || !declarator.init) return null
        shape.handle = declarator.init
      }
    }
  }

  // Yours is renamed, so a use of it by name elsewhere would point at nothing.
  if (shape.handleFunction && identifierCount(program, 'handle') > 1) return null
  if (shape.handleError && shape.handleError !== 'manual' && identifierCount(program, 'handleError') > 1) shape.handleError = 'manual'
  return shape
}

type EvlogValue = 'hooks' | 'handle' | 'handleError'

const EVLOG_FACTORIES = new Map<string, EvlogValue>([['createEvlogHooks', 'hooks'], ['evlog', 'handle'], ['evlogHandleError', 'handleError']])

const CONFIG_SOURCE = /(?:^|\/)evlog\.config(?:\.[cm]?[jt]s)?$/

interface EvlogUse {
  /** The exported `handle` is a `const` holding evlog's, alone or in Kit's `sequence()`. */
  handle: boolean
  /** The file exports a `handleError` and reaches evlog's nowhere. */
  ownHandleError: boolean
  /** A `createEvlogHooks()` or `evlog()` call is passed the default export of `evlog.config`. */
  readsConfig: boolean
}

function references(node: Node, names: Set<string>): boolean {
  let found = false
  walkAst(node, (child, parent) => {
    if (child.type === 'Identifier' && names.has(child.name) && !(parent?.type === 'MemberExpression' && !parent.computed && parent.property === child)) found = true
  })
  return found
}

/** Follows only the forms `init` writes or documents, so a handle built any other way gets the steps to paste. */
function evlogUse(program: Program): EvlogUse {
  const factories = new Map<string, EvlogValue>()
  const sequences = new Set<string>()
  const configs = new Set<string>()
  const values = new Map<string, EvlogValue>()
  const exportedLocals = new Map<string, string>()

  const valueOf = (node: Node): EvlogValue | null => {
    let value = node
    while (value.type === 'ParenthesizedExpression' || value.type === 'TSAsExpression' || value.type === 'TSSatisfiesExpression' || value.type === 'TSNonNullExpression') value = value.expression
    if (value.type === 'Identifier') return values.get(value.name) ?? null
    if (value.type === 'MemberExpression' && !value.computed && value.property.type === 'Identifier' && ['handle', 'handleError'].includes(value.property.name) && valueOf(value.object) === 'hooks') {
      return value.property.name as EvlogValue
    }
    if (value.type !== 'CallExpression' || value.callee.type !== 'Identifier') return null
    if (sequences.has(value.callee.name)) return value.arguments.some(argument => valueOf(argument) === 'handle') ? 'handle' : null
    return factories.get(value.callee.name) ?? null
  }

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      if (statement.importKind === 'type') continue
      for (const specifier of statement.specifiers) {
        if (specifier.type === 'ImportNamespaceSpecifier' || (specifier.type === 'ImportSpecifier' && specifier.importKind === 'type')) continue
        const imported = specifier.type === 'ImportDefaultSpecifier' ? 'default' : specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value
        const factory = statement.source.value === 'evlog/sveltekit' ? EVLOG_FACTORIES.get(imported) : undefined
        if (factory) factories.set(specifier.local.name, factory)
        if (statement.source.value === KIT_HOOKS && imported === 'sequence') sequences.add(specifier.local.name)
        if (imported === 'default' && CONFIG_SOURCE.test(statement.source.value)) configs.add(specifier.local.name)
      }
      continue
    }
    const exported = statement.type === 'ExportNamedDeclaration'
    const declaration = exported ? statement.declaration : statement
    if (exported) {
      for (const specifier of statement.source ? [] : statement.specifiers) {
        if (specifier.local.type === 'Identifier') exportedLocals.set(specifier.exported.type === 'Literal' ? specifier.exported.value : specifier.exported.name, specifier.local.name)
      }
    }
    if (exported && (declaration?.type === 'FunctionDeclaration' || declaration?.type === 'ClassDeclaration') && declaration.id) exportedLocals.set(declaration.id.name, declaration.id.name)
    if (declaration?.type !== 'VariableDeclaration') continue
    for (const { id, init } of declaration.declarations) {
      const names = new Set<string>()
      bindingNames(id, names)
      if (exported) names.forEach(name => exportedLocals.set(name, name))
      // A `let` reassigned later could stop holding evlog's.
      if (declaration.kind !== 'const' || !init) continue
      if (references(init, configs)) names.forEach(name => configs.add(name))
      const value = valueOf(init)
      if (id.type === 'Identifier' && value) values.set(id.name, value)
      if (id.type !== 'ObjectPattern' || value !== 'hooks') continue
      for (const property of id.properties) {
        if (property.type === 'Property' && !property.computed && property.key.type === 'Identifier' && ['handle', 'handleError'].includes(property.key.name) && property.value.type === 'Identifier') {
          values.set(property.value.name, property.key.name as EvlogValue)
        }
      }
    }
  }

  let reachesHandleError = false
  let readsConfig = false
  walkAst(program, (node) => {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && factories.has(node.callee.name) && node.arguments.some(argument => references(argument, configs))) readsConfig = true
    if ((node.type === 'Identifier' || node.type === 'MemberExpression' || node.type === 'CallExpression') && valueOf(node) === 'handleError') reachesHandleError = true
  })
  const handle = exportedLocals.get('handle')
  return {
    handle: !!handle && values.get(handle) === 'handle',
    ownHandleError: exportedLocals.has('handleError') && !reachesHandleError,
    readsConfig,
  }
}

function identifierCount(node: Node, name: string): number {
  let count = 0
  walkAst(node, (child) => {
    if (child.type === 'Identifier' && child.name === name) count++
  })
  return count
}

/** Yours stays where it is under the new name, no longer exported, so it is typed on its own as before. */
function renameSplices({ exportStart, declarationStart, nameStart, nameEnd }: RenamableExport, rename: string): Splice[] {
  return [
    { at: exportStart, end: declarationStart, text: '' },
    { at: nameStart, end: nameEnd, text: rename },
  ]
}

/** With the app's own `handleError` in front, `respond: false` leaves the response to Kit, evlog errors included. */
function evlogHooksCall(wrapsHandleError: boolean): string {
  return wrapsHandleError ? 'createEvlogHooks({ ...toMiddlewareOptions(config), respond: false })' : 'createEvlogHooks(toMiddlewareOptions(config))'
}

/** Kit 2 and 3 export `HandleServerError` from different modules, so the types come from evlog's own hook. */
function withEvlogErrors(typed: boolean, semi: string, indent: string): string {
  const signature = typed
    ? 'function withEvlogErrors<Input, Output>(appHandleError: (input: Input) => Output | Promise<Output>) {'
    : `/**
 * @template Input, Output
 * @param {(input: Input) => Output | Promise<Output>} appHandleError
 * @returns {(input: Input & Parameters<typeof evlogHooks.handleError>[0]) => Promise<Output>}
 */
function withEvlogErrors(appHandleError) {`
  return `// SvelteKit takes a single handleError: evlog's records the error, yours decides what the user sees.
${signature}
${indent}return async (input${typed ? ': Input & Parameters<typeof evlogHooks.handleError>[0]): Promise<Output> =>' : ') =>'} {
${indent}${indent}await evlogHooks.handleError(input)${semi}
${indent}${indent}return appHandleError(input)${semi}
${indent}}${semi}
}`
}

/** The `(` of a call's arguments, past any comment between the callee and it. */
function callOpen(source: string, from: number): number {
  let at = from
  for (;;) {
    while (/\s/.test(source[at] ?? '')) at++
    if (source.startsWith('/*', at)) at = source.indexOf('*/', at + 2) + 2
    else if (source.startsWith('//', at)) at = source.indexOf('\n', at)
    else return at
  }
}

/** Puts evlog's handle first, so every handle after it sees `event.locals.log`. */
function handleSplices(source: string, handle: Expression, kitSequence: boolean): Splice[] {
  if (kitSequence && handle.type === 'CallExpression' && handle.callee.type === 'Identifier' && handle.callee.name === 'sequence') {
    const open = callOpen(source, handle.typeArguments?.end ?? handle.callee.end)
    const [first] = handle.arguments
    if (!first) return [{ at: open + 1, text: 'evlogHooks.handle' }]
    const gap = source.slice(open + 1, first.start)
    if (!gap.includes('\n')) return [{ at: open + 1, text: 'evlogHooks.handle, ' }]
    // Right after `(`, so a comment above the first handle stays with it.
    const indent = gap.slice(gap.lastIndexOf('\n') + 1).match(/^[\t ]*/)?.[0] ?? ''
    return [{ at: open + 1, text: `\n${indent}evlogHooks.handle,` }]
  }
  return [
    { at: handle.start, text: 'sequence(evlogHooks.handle, ' },
    { at: handle.end, text: ')' },
  ]
}

function hooksPatch({ path, source, program }: ConfigFile, shape: HooksShape, configImport: string): string {
  const semi = /;\r?\n/.test(source) ? ';' : ''
  const imports = [
    `import { initLogger, toLoggerConfig, toMiddlewareOptions } from 'evlog'`,
    `import { createEvlogHooks } from 'evlog/sveltekit'`,
    `import config from '${configImport}'`,
  ]
  const exports: string[] = []
  const splices: Splice[] = []

  if (shape.handle) {
    splices.push(...handleSplices(source, shape.handle, shape.kitSequence))
    if (!shape.kitSequence) imports.unshift(`import { sequence } from '${KIT_HOOKS}'`)
  } else if (shape.handleFunction) {
    splices.push(...renameSplices(shape.handleFunction, 'appHandle'))
    if (!shape.kitSequence) imports.unshift(`import { sequence } from '${KIT_HOOKS}'`)
    exports.push(`export const handle = sequence(evlogHooks.handle, appHandle)${semi}`)
  } else {
    exports.push(`export const handle = evlogHooks.handle${semi}`)
  }
  if (!shape.handleError) exports.push(`export const handleError = evlogHooks.handleError${semi}`)

  // Always terminated: in a file without semicolons, code below starting with `[` or `(` would continue the call.
  let setup = `initLogger(toLoggerConfig(config))${semi}\n\nconst evlogHooks = ${evlogHooksCall(!!shape.handleError)};`
  if (shape.handleError && shape.handleError !== 'manual') {
    splices.push(...renameSplices(shape.handleError, 'appHandleError'))
    setup += `\n\n${withEvlogErrors(path.endsWith('.ts'), semi, indentUnit(source))}`
    exports.push(`export const handleError = withEvlogErrors(appHandleError)${semi}`)
  }
  const end = importsEnd(source, program)
  splices.unshift(
    ...imports.map(statement => addImport(source, program, `${statement}${semi}`)),
    { at: end, text: end > 0 ? `\n\n${setup}${/^\r?\n[\t ]*\r?\n/.test(source.slice(end)) ? '' : '\n'}` : `\n${setup}\n\n` },
  )
  if (exports.length > 0) {
    splices.push({ at: source.length, text: `${source.endsWith('\n') ? '\n' : '\n\n'}${exports.join('\n')}\n` })
  }

  return applySplices(source, splices)
}

/** Each value import as `source imported as local`, `default` standing for a default import. */
function valueImports(program: Program): Set<string> {
  return new Set(program.body.flatMap(statement => statement.type === 'ImportDeclaration' && statement.importKind !== 'type'
    ? statement.specifiers.flatMap((specifier) => {
      if (specifier.type === 'ImportNamespaceSpecifier' || (specifier.type === 'ImportSpecifier' && specifier.importKind === 'type')) return []
      const imported = specifier.type === 'ImportDefaultSpecifier' ? 'default' : specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value
      return [`${statement.source.value} ${imported} as ${specifier.local.name}`]
    })
    : []))
}

/**
 * `hasHandleError` leaves evlog's out, since the file's own gets the wrapper step instead. A `local` handle is
 * one the file declares without exporting, which the exported one would declare a second time.
 */
function sequenceStep(hooksRelative: string, configImport: string, reason: string, { hasHandleError, handle, imported, bindings }: { hasHandleError: boolean, handle: 'exported' | 'local' | 'none', imported: Set<string>, bindings: Set<string> }): ManualStep {
  const missing = (source: string, names: string[]): [string, string[]] => [source, names.filter(name => !imported.has(`${source} ${name} as ${name}`))]
  const groups = [
    missing(KIT_HOOKS, handle === 'none' ? [] : ['sequence']),
    missing('evlog', ['initLogger', 'toLoggerConfig', 'toMiddlewareOptions']),
    missing('evlog/sveltekit', ['createEvlogHooks']),
  ]
  const config = imported.has(`${configImport} default as config`) ? [] : ['config']
  const imports = [
    ...groups.flatMap(([source, names]) => names.length > 0 ? [`import { ${names.join(', ')} } from '${source}'`] : []),
    ...config.map(() => `import config from '${configImport}'`),
  ]
  const redeclared = [...groups.flatMap(([, names]) => names), ...config, 'evlogHooks'].filter(name => bindings.has(name))
  const exported = handle === 'none'
    ? 'export const handle = evlogHooks.handle'
    : `export const handle = sequence(evlogHooks.handle, ${handle === 'local' ? 'appHandle) // your handle, renamed' : 'yourHandle)'}`
  return {
    title: `Add the evlog hooks to ${hooksRelative}`,
    file: hooksRelative,
    snippet: `${imports.length > 0 ? `${imports.join('\n')}\n\n` : ''}initLogger(toLoggerConfig(config))

const evlogHooks = ${evlogHooksCall(hasHandleError)}

${exported}${hasHandleError ? '' : '\nexport const handleError = evlogHooks.handleError'}`,
    reason: [
      reason,
      ...handle === 'none' ? [] : ['Put evlog\'s handle first so the handles after it see event.locals.log'],
      ...redeclared.length > 0 ? [`Replace your own ${redeclared.join(', ')}, which the snippet declares`] : [],
    ].join('. '),
  }
}

function handleErrorStep(hooksRelative: string): ManualStep {
  return {
    title: `Send your handleError through evlog in ${hooksRelative}`,
    file: hooksRelative,
    snippet: `${withEvlogErrors(hooksRelative.endsWith('.ts'), '', '  ')}

const appHandleError = yourHandleError // renamed, no longer exported

export const handleError = withEvlogErrors(appHandleError)`,
    reason: 'SvelteKit takes a single handleError, so it cannot be sequenced like handle. evlog\'s records the error on the request\'s wide event. Yours decides the error the user sees, evlog errors (createError) included, once createEvlogHooks() gets respond: false',
  }
}

/**
 * Splices evlog into an existing hooks file when its `handle` is an
 * `export const`. A `kit.files.hooks.server` override is not read, so such a
 * project gets a second, unused `src/hooks.server.ts`.
 */
export default function planSvelteKit(input: WiringInput): WiringPlan {
  const plan: WiringPlan = { actions: [], manual: [], already: [], notes: [] }

  const hooks = firstExisting(input.root, ['src/hooks.server.ts', 'src/hooks.server.js', 'src/hooks.server/index.ts', 'src/hooks.server/index.js'])
  // `sv create --types jsdoc` writes a jsconfig.json and no tsconfig.json, and every file in it is JavaScript.
  const javascript = !firstExisting(input.root, ['tsconfig.json']) && !!firstExisting(input.root, ['jsconfig.json'])
  const hooksRelative = hooks ? relative(input.root, hooks) : join('src', javascript ? 'hooks.server.js' : 'hooks.server.ts')
  const configImport = evlogConfigImport(input, hooksRelative)

  if (!hooks) {
    plan.actions.push({ path: join(input.root, hooksRelative), relative: hooksRelative, kind: 'create', contents: hooksTemplate(configImport) })
  } else {
    const source = readFileSync(hooks, 'utf8')
    const file = readConfig(hooks)
    const evlogNames = file?.program.body.flatMap(statement => statement.type === 'ImportDeclaration' && statement.source.value === 'evlog/sveltekit' ? statement.specifiers : [])
      .flatMap(specifier => specifier.type === 'ImportSpecifier' && ['evlog', 'createEvlogHooks'].includes(specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value) ? [specifier.local.name] : []) ?? []
    const use = file ? evlogUse(file.program) : null
    if (use?.handle) {
      plan.already.push(`${hooksRelative} already exists`)
      if (!use.readsConfig) {
        plan.manual.push({
          title: `Read evlog.config.ts in ${hooksRelative}`,
          file: hooksRelative,
          snippet: `import { initLogger, toLoggerConfig, toMiddlewareOptions } from 'evlog'
import config from '${configImport}'

initLogger(toLoggerConfig(config))
// and pass toMiddlewareOptions(config) to createEvlogHooks()`,
          reason: `${hooksRelative} does not import the config, so the settings in it do not reach the app`,
        })
      }
      if (use.ownHandleError) plan.manual.push(handleErrorStep(hooksRelative))
    } else {
      const shape = file ? readHooks(file.program) : null
      const bindings = file ? moduleBindings(file.program) : new Set<string>()
      const taken = shape ? SPLICED_NAMES.filter(name => bindings.has(name)) : []
      if ((shape?.handle || shape?.handleFunction) && !shape.kitSequence && bindings.has('sequence')) taken.push('sequence')
      if (shape?.handleFunction && bindings.has('appHandle')) taken.push('appHandle')
      // A local the file does not export, which `export const handle` / `handleError` would declare a second time.
      if (shape && !shape.handle && !shape.handleFunction && bindings.has('handle')) taken.push('handle')
      if (shape && !shape.handleError && bindings.has('handleError')) taken.push('handleError')

      // The setup would import createEvlogHooks a second time.
      if (!file || !shape || evlogNames.length > 0 || taken.length > 0) {
        const reason = !file
          ? `${hooksRelative} could not be parsed`
          : evlogNames.length > 0
            ? `${hooksRelative} imports evlog/sveltekit, but init cannot tell that its exported handle runs it`
            : shape ? `${hooksRelative} already declares ${taken.join(', ')}` : `${hooksRelative} exports handle in a shape that cannot be wrapped in place`
        const hasHandleError = shape
          ? !!shape.handleError || bindings.has('handleError')
          : file ? identifierCount(file.program, 'handleError') > 0 : /\bhandleError\b/.test(source)
        plan.already.push(`${hooksRelative} already exists`)
        const imported = file ? valueImports(file.program) : new Set<string>()
        const handle = !shape || shape.handle || shape.handleFunction ? 'exported' : bindings.has('handle') ? 'local' : 'none'
        plan.manual.push(sequenceStep(hooksRelative, configImport, reason, { hasHandleError, handle, imported, bindings }))
        if (hasHandleError) plan.manual.push(handleErrorStep(hooksRelative))
      } else {
        plan.actions.push({ path: hooks, relative: hooksRelative, kind: 'patch', contents: hooksPatch(file, shape, configImport) })
        if (shape.handleError === 'manual') plan.manual.push(handleErrorStep(hooksRelative))
      }
    }
  }

  const appTypes = firstExisting(input.root, ['src/app.d.ts'])
  const appTypesRelative = join('src', 'app.d.ts')
  const types = appTypes ? readConfig(appTypes) : null
  const typed = types ? localsTyped(types.program) : false
  const typesPatch = types && !typed ? localsPatch(types.source, types.program) : null
  if (!appTypes) {
    plan.actions.push({ path: join(input.root, appTypesRelative), relative: appTypesRelative, kind: 'create', contents: APP_TYPES })
  } else if (typesPatch) {
    plan.actions.push({ path: appTypes, relative: appTypesRelative, kind: 'patch', contents: typesPatch })
  } else if (!typed) {
    const locals = `interface Locals {\n  ${LOCALS_LOG}\n}`
    const apps = types ? appNamespaces(types.program) : []
    const alias = apps.some(app => app.body?.body.some(statement => statement.type === 'TSTypeAliasDeclaration' && statement.id.name === 'Locals'))
    const existing = types ? localsLog(types.program) : undefined
    const reason = 'SvelteKit types event.locals from App.Locals, so without this entry every event.locals.log is a type error'
    plan.manual.push({
      title: 'Type event.locals.log',
      file: appTypesRelative,
      snippet: alias || existing
        ? LOCALS_LOG
        : apps.length > 0
          ? locals
          // `export {}` would make a script's declarations module-local.
          : types && !isModule(types.program)
            ? `declare namespace App {\n${locals.replace(/^/gm, '  ')}\n}`
            : `declare global {\n  namespace App {\n${locals.replace(/^/gm, '    ')}\n  }\n}`,
      reason: existing
        ? `Replace the log member App.Locals already declares with this one, which is required and typed as the request logger. ${reason}`
        : alias ? `Add this member to the Locals type in App, keeping its other members. ${reason}` : reason,
    })
  }

  if (input.extras.includes('vite')) addVitePluginStep(plan, input)

  return plan
}
