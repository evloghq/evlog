import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { BindingPattern, Expression, Node, Program, TSModuleDeclaration, TSPropertySignature, TSSignature } from 'oxc-parser'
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

/** Whether `App.Locals` declares `log` as a `ForkableLogger`. */
function localsTyped(program: Program): boolean {
  const members = appNamespaces(program).flatMap(app => app.body?.body ?? []).flatMap((statement) => {
    if (statement.type === 'TSInterfaceDeclaration' && statement.id.name === 'Locals') return statement.body.body
    if (statement.type === 'TSTypeAliasDeclaration' && statement.id.name === 'Locals' && statement.typeAnnotation.type === 'TSTypeLiteral') return statement.typeAnnotation.members
    return []
  })
  const log = members.find(isLog)
  return !!log?.typeAnnotation && identifierCount(log.typeAnnotation, 'ForkableLogger') > 0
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
  bindings: Set<string>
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

/**
 * What a hooks file exports, or `null` when its `handle` is a shape a splice
 * cannot wrap: an overloaded function, an `export { handle }`, a re-export,
 * an import below other code.
 */
function readHooks(program: Program): HooksShape | null {
  const shape: HooksShape = { handle: null, handleFunction: null, handleError: null, kitSequence: false, bindings: new Set() }
  let pastImports = false

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      // The setup goes after the last import, which would put it below code that uses evlogHooks.
      if (pastImports) return null
      for (const specifier of statement.specifiers) {
        shape.bindings.add(specifier.local.name)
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
      shape.bindings.add(name)
      // An overload signature or a second declaration leaves nothing single to rename.
      const single = declaration.type === 'FunctionDeclaration' && declaration.id
        ? { exportStart: statement.start, declarationStart: declaration.start, nameStart: declaration.id.start }
        : null
      if (exported && name === 'handle') {
        if (shape.handleFunction || !single) return null
        shape.handleFunction = single
      }
      if (exported && name === 'handleError') shape.handleError = !shape.handleError && single ? single : 'manual'
    }
    if (declaration?.type === 'TSEnumDeclaration') shape.bindings.add(declaration.id.name)
    if (declaration?.type === 'TSModuleDeclaration' && declaration.id.type === 'Identifier') shape.bindings.add(declaration.id.name)
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        const names = new Set<string>()
        bindingNames(declarator.id, names)
        names.forEach(name => shape.bindings.add(name))
        if (!exported) continue
        if (names.has('handleError')) {
          // Un-exporting a declaration with more than one declarator would un-export the others too.
          shape.handleError = !shape.handleError && declaration.kind === 'const' && declaration.declarations.length === 1 && declarator.id.type === 'Identifier'
            ? { exportStart: statement.start, declarationStart: declaration.start, nameStart: declarator.id.start }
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

/** Whether the exported `handle` is built from one of `evlogNames`, the `createEvlogHooks` and `evlog` imported from `evlog/sveltekit`. */
function runsEvlog(program: Program, evlogNames: string[]): boolean {
  const derived = new Set(evlogNames)
  const uses = (node: Node) => {
    let found = false
    walkAst(node, (child, parent) => {
      if (child.type === 'Identifier' && derived.has(child.name) && !(parent?.type === 'MemberExpression' && !parent.computed && parent.property === child)) found = true
    })
    return found
  }
  let wired = false
  for (const statement of program.body) {
    const exported = statement.type === 'ExportNamedDeclaration'
    const declaration = exported ? statement.declaration : statement
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        if (!declarator.init || !uses(declarator.init)) continue
        const names = new Set<string>()
        bindingNames(declarator.id, names)
        names.forEach(name => derived.add(name))
        if (exported && names.has('handle')) wired = true
      }
    }
    if (exported && !statement.source) {
      wired ||= statement.specifiers.some(specifier => (specifier.exported.type === 'Literal' ? specifier.exported.value : specifier.exported.name) === 'handle'
        && specifier.local.type === 'Identifier' && derived.has(specifier.local.name))
    }
  }
  return wired
}

function identifierCount(node: Node, name: string): number {
  let count = 0
  walkAst(node, (child) => {
    if (child.type === 'Identifier' && child.name === name) count++
  })
  return count
}

/** Yours stays where it is under the new name, no longer exported, so it is typed on its own as before. */
function renameSplices({ exportStart, declarationStart, nameStart }: RenamableExport, name: string, rename: string): Splice[] {
  return [
    { at: exportStart, end: declarationStart, text: '' },
    { at: nameStart, end: nameStart + name.length, text: rename },
  ]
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
  return `// SvelteKit takes a single handleError: evlog's records the error, yours still decides what the user sees.
${signature}
${indent}return async (input${typed ? ': Input & Parameters<typeof evlogHooks.handleError>[0]): Promise<Output> =>' : ') =>'} {
${indent}${indent}await evlogHooks.handleError(input)${semi}
${indent}${indent}return appHandleError(input)${semi}
${indent}}${semi}
}`
}

/** Puts evlog's handle first, so every handle after it sees `event.locals.log`. */
function handleSplices(source: string, handle: Expression, kitSequence: boolean): Splice[] {
  if (kitSequence && handle.type === 'CallExpression' && handle.callee.type === 'Identifier' && handle.callee.name === 'sequence') {
    const open = source.indexOf('(', handle.callee.end)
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
    splices.push(...renameSplices(shape.handleFunction, 'handle', 'appHandle'))
    if (!shape.kitSequence) imports.unshift(`import { sequence } from '${KIT_HOOKS}'`)
    exports.push(`export const handle = sequence(evlogHooks.handle, appHandle)${semi}`)
  } else {
    exports.push(`export const handle = evlogHooks.handle${semi}`)
  }
  if (!shape.handleError) exports.push(`export const handleError = evlogHooks.handleError${semi}`)

  // Always terminated: in a file without semicolons, code below starting with `[` or `(` would continue the call.
  let setup = `initLogger(toLoggerConfig(config))${semi}\n\nconst evlogHooks = createEvlogHooks(toMiddlewareOptions(config));`
  if (shape.handleError && shape.handleError !== 'manual') {
    splices.push(...renameSplices(shape.handleError, 'handleError', 'appHandleError'))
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
 * `hasHandleError` leaves evlog's out, since the file's own gets the wrapper step instead. `localHandle` is
 * a `handle` the file declares without exporting, which the exported one would declare a second time.
 */
function sequenceStep(hooksRelative: string, configImport: string, reason: string, { hasHandleError, localHandle, imported }: { hasHandleError: boolean, localHandle: boolean, imported: Set<string> }): ManualStep {
  const missing = (source: string, names: string[]) => {
    const left = names.filter(name => !imported.has(`${source} ${name} as ${name}`))
    return left.length > 0 ? [`import { ${left.join(', ')} } from '${source}'`] : []
  }
  const imports = [
    ...missing(KIT_HOOKS, ['sequence']),
    ...missing('evlog', ['initLogger', 'toLoggerConfig', 'toMiddlewareOptions']),
    ...missing('evlog/sveltekit', ['createEvlogHooks']),
    ...imported.has(`${configImport} default as config`) ? [] : [`import config from '${configImport}'`],
  ]
  return {
    title: `Add the evlog hooks to ${hooksRelative}`,
    file: hooksRelative,
    snippet: `${imports.length > 0 ? `${imports.join('\n')}\n\n` : ''}initLogger(toLoggerConfig(config))

const evlogHooks = createEvlogHooks(toMiddlewareOptions(config))

export const handle = sequence(evlogHooks.handle, ${localHandle ? 'appHandle) // your handle, renamed' : 'yourHandle)'}${hasHandleError ? '' : '\nexport const handleError = evlogHooks.handleError'}`,
    reason: `${reason}. Put evlog's handle first so the handles after it see event.locals.log`,
  }
}

function handleErrorStep(hooksRelative: string): ManualStep {
  return {
    title: `Send your handleError through evlog in ${hooksRelative}`,
    file: hooksRelative,
    snippet: `${withEvlogErrors(hooksRelative.endsWith('.ts'), '', '  ')}

const appHandleError = yourHandleError // renamed, no longer exported

export const handleError = withEvlogErrors(appHandleError)`,
    reason: 'SvelteKit takes a single handleError, so it cannot be sequenced like handle. evlog\'s records the error on the request\'s wide event. Yours still decides the error the user sees',
  }
}

/**
 * Splices evlog into an existing hooks file when its `handle` is an
 * `export const`. A `kit.files.hooks.server` override is not read, so such a
 * project gets a second, unused `src/hooks.server.ts`.
 */
export default function planSvelteKit(input: WiringInput): WiringPlan {
  const plan: WiringPlan = { actions: [], manual: [], already: [] }

  const hooks = firstExisting(input.root, ['src/hooks.server.ts', 'src/hooks.server.js', 'src/hooks.server/index.ts', 'src/hooks.server/index.js'])
  const hooksRelative = hooks ? relative(input.root, hooks) : join('src', 'hooks.server.ts')
  const configImport = evlogConfigImport(input, hooksRelative)

  if (!hooks) {
    plan.actions.push({ path: join(input.root, hooksRelative), relative: hooksRelative, kind: 'create', contents: hooksTemplate(configImport) })
  } else {
    const source = readFileSync(hooks, 'utf8')
    const file = readConfig(hooks)
    const evlogNames = file?.program.body.flatMap(statement => statement.type === 'ImportDeclaration' && statement.source.value === 'evlog/sveltekit' ? statement.specifiers : [])
      .flatMap(specifier => specifier.type === 'ImportSpecifier' && ['evlog', 'createEvlogHooks'].includes(specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value) ? [specifier.local.name] : []) ?? []
    if (file && evlogNames.length > 0 && runsEvlog(file.program, evlogNames)) {
      plan.already.push(`${hooksRelative} already exists`)
      if (!source.includes('evlog.config')) {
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
      // A file `init` spliced earlier, whose own handleError still bypasses evlog.
      if (source.includes('evlogHooks') && !source.includes('evlogHooks.handleError')) plan.manual.push(handleErrorStep(hooksRelative))
    } else {
      const shape = file ? readHooks(file.program) : null
      const taken = shape ? SPLICED_NAMES.filter(name => shape.bindings.has(name)) : []
      if ((shape?.handle || shape?.handleFunction) && !shape.kitSequence && shape.bindings.has('sequence')) taken.push('sequence')
      if (shape?.handleFunction && shape.bindings.has('appHandle')) taken.push('appHandle')
      // A local the file does not export, which `export const handle` / `handleError` would declare a second time.
      if (shape && !shape.handle && !shape.handleFunction && shape.bindings.has('handle')) taken.push('handle')
      if (shape && !shape.handleError && shape.bindings.has('handleError')) taken.push('handleError')

      // The setup would import createEvlogHooks a second time.
      if (!file || !shape || evlogNames.length > 0 || taken.length > 0) {
        const reason = !file
          ? `${hooksRelative} could not be parsed`
          : evlogNames.length > 0
            ? `${hooksRelative} imports evlog/sveltekit, but its handle does not use it`
            : shape ? `${hooksRelative} already declares ${taken.join(', ')}` : `${hooksRelative} exports handle in a shape that cannot be wrapped in place`
        const hasHandleError = shape
          ? !!shape.handleError || shape.bindings.has('handleError')
          : file ? identifierCount(file.program, 'handleError') > 0 : /\bhandleError\b/.test(source)
        plan.already.push(`${hooksRelative} already exists`)
        const imported = file ? valueImports(file.program) : new Set<string>()
        plan.manual.push(sequenceStep(hooksRelative, configImport, reason, { hasHandleError, localHandle: taken.includes('handle'), imported }))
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
    const reason = 'SvelteKit types event.locals from App.Locals, so without this entry every event.locals.log is a type error'
    plan.manual.push({
      title: 'Type event.locals.log',
      file: appTypesRelative,
      snippet: alias
        ? LOCALS_LOG
        : apps.length > 0
          ? locals
          // `export {}` would make a script's declarations module-local.
          : types && !isModule(types.program)
            ? `declare namespace App {\n${locals.replace(/^/gm, '  ')}\n}`
            : `declare global {\n  namespace App {\n${locals.replace(/^/gm, '    ')}\n  }\n}`,
      reason: alias ? `Add this member to the Locals type in App, keeping its other members. ${reason}` : reason,
    })
  }

  if (input.extras.includes('vite')) addVitePluginStep(plan, input)

  return plan
}
