import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { BindingPattern, Expression, Program } from 'oxc-parser'
import type { Splice } from '../../init/edit'
import { addImport, applySplices, importsEnd, readConfig } from '../../init/edit'
import type { ManualStep, WiringInput, WiringPlan } from '../../init/wiring'
import { addVitePluginStep, evlogConfigImport, firstExisting } from '../../init/wiring'

const KIT_HOOKS = '@sveltejs/kit/hooks'

/** Names the spliced code declares or imports at the top level of the hooks file. */
const SPLICED_NAMES = ['initLogger', 'toLoggerConfig', 'toMiddlewareOptions', 'createEvlogHooks', 'config', 'evlogHooks']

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

interface HooksShape {
  /** The value of `export const handle = …`, or `null` when the file exports no handle. */
  handle: Expression | null
  hasHandleError: boolean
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
 * cannot wrap: a function declaration, an `export { handle }`, a re-export,
 * an import below other code.
 */
function readHooks(program: Program): HooksShape | null {
  const shape: HooksShape = { handle: null, hasHandleError: false, kitSequence: false, bindings: new Set() }
  let pastImports = false

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      // The setup goes after the last import, which would put it below code that uses evlogHooks.
      if (pastImports) return null
      for (const specifier of statement.specifiers) {
        shape.bindings.add(specifier.local.name)
        if (statement.source.value === KIT_HOOKS && specifier.type === 'ImportSpecifier' && specifier.local.name === 'sequence') {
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
        if (name === 'handleError') shape.hasHandleError = true
      }
    }

    if (declaration?.type === 'FunctionDeclaration' || declaration?.type === 'ClassDeclaration') {
      const name = declaration.id?.name
      if (!name) continue
      shape.bindings.add(name)
      if (exported && name === 'handle') return null
      if (exported && name === 'handleError') shape.hasHandleError = true
    }
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        const names = new Set<string>()
        bindingNames(declarator.id, names)
        names.forEach(name => shape.bindings.add(name))
        if (!exported) continue
        if (names.has('handleError')) shape.hasHandleError = true
        if (!names.has('handle')) continue
        if (declarator.id.type !== 'Identifier' || !declarator.init) return null
        shape.handle = declarator.init
      }
    }
  }

  return shape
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

function hooksPatch(source: string, program: Program, shape: HooksShape, configImport: string): string {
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
  } else {
    exports.push(`export const handle = evlogHooks.handle${semi}`)
  }
  if (!shape.hasHandleError) exports.push(`export const handleError = evlogHooks.handleError${semi}`)

  const setup = `initLogger(toLoggerConfig(config))${semi}\n\nconst evlogHooks = createEvlogHooks(toMiddlewareOptions(config))${semi}`
  const end = importsEnd(source, program)
  splices.unshift(
    ...imports.map(statement => addImport(source, program, `${statement}${semi}`)),
    { at: end, text: end > 0 ? `\n\n${setup}` : `\n${setup}\n\n` },
  )
  if (exports.length > 0) {
    splices.push({ at: source.length, text: `${source.endsWith('\n') ? '\n' : '\n\n'}${exports.join('\n')}\n` })
  }

  return applySplices(source, splices)
}

function sequenceStep(hooksRelative: string, configImport: string, reason: string): ManualStep {
  return {
    title: `Add the evlog hooks to ${hooksRelative}`,
    file: hooksRelative,
    snippet: `import { sequence } from '${KIT_HOOKS}'
${SETUP}
import config from '${configImport}'

initLogger(toLoggerConfig(config))

const evlogHooks = createEvlogHooks(toMiddlewareOptions(config))

export const handle = sequence(evlogHooks.handle, yourHandle)
export const handleError = evlogHooks.handleError`,
    reason: `${reason}. Put evlog's handle first so the handles after it see event.locals.log`,
  }
}

function handleErrorStep(hooksRelative: string): ManualStep {
  const typed = hooksRelative.endsWith('.ts')
  return {
    title: `Send your handleError through evlog in ${hooksRelative}`,
    file: hooksRelative,
    snippet: `const appHandleError = yourHandleError // no longer exported

export const handleError${typed ? ': typeof appHandleError' : ''} = async (input) => {
  const logged = await evlogHooks.handleError(input)
  return (await appHandleError(input)) ?? logged
}`,
    reason: 'SvelteKit takes a single handleError, so it cannot be sequenced like handle. evlog\'s records the error on the request\'s wide event. Yours still decides the error the user sees, and evlog\'s answer is used when yours returns nothing',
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
    if (source.includes('evlog/sveltekit')) {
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
      const file = readConfig(hooks)
      const shape = file ? readHooks(file.program) : null
      const taken = shape ? SPLICED_NAMES.filter(name => shape.bindings.has(name)) : []
      if (shape?.handle && !shape.kitSequence && shape.bindings.has('sequence')) taken.push('sequence')

      if (!file || !shape) {
        plan.already.push(`${hooksRelative} already exists`)
        plan.manual.push(sequenceStep(hooksRelative, configImport, file ? `${hooksRelative} exports handle in a shape that cannot be wrapped in place` : `${hooksRelative} could not be parsed`))
      } else if (taken.length > 0) {
        plan.already.push(`${hooksRelative} already exists`)
        plan.manual.push(sequenceStep(hooksRelative, configImport, `${hooksRelative} already declares ${taken.join(', ')}`))
      } else {
        plan.actions.push({ path: hooks, relative: hooksRelative, kind: 'patch', contents: hooksPatch(file.source, file.program, shape, configImport) })
        if (shape.hasHandleError) plan.manual.push(handleErrorStep(hooksRelative))
      }
    }
  }

  const appTypes = firstExisting(input.root, ['src/app.d.ts'])
  if (!appTypes) {
    plan.actions.push({ path: join(input.root, 'src', 'app.d.ts'), relative: join('src', 'app.d.ts'), kind: 'create', contents: APP_TYPES })
  } else if (!readFileSync(appTypes, 'utf8').includes('ForkableLogger')) {
    plan.manual.push({
      title: 'Type event.locals.log',
      file: join('src', 'app.d.ts'),
      snippet: `interface Locals {
  log: import('evlog').ForkableLogger
}`,
      reason: 'SvelteKit types event.locals from App.Locals, so without this entry every event.locals.log is a type error',
    })
  }

  if (input.extras.includes('vite')) addVitePluginStep(plan, input)

  return plan
}
