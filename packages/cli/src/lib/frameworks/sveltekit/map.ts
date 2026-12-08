import type { Node } from 'oxc-parser'
import { patternNames } from '../../map/facts'
import type { ParseResult, SourceRange } from '../../map/parse'
import { findHttpMethodExports, nodeLoc, nodeRange, parseFile, walkAst } from '../../map/parse'
import type { ExtractedRoute, ScanContext } from '../../map/types'
import type { MapAdapter } from '../types'
import { relativeFromRoot } from '../../map/utils'
import { glob } from '../../glob'

// shortcut: `kit.files.routes` / `kit.files.hooks` overrides are not read; read them once a project relocates either.
const ROUTES_DIR = 'src/routes'
const HOOKS = ['src/hooks.server.{ts,js}', 'src/hooks.server/index.{ts,js}']

/** Files named `name` anywhere under the routes, `.well-known/` and other dot directories included. */
function routeFiles(name: string, root: string): string[] {
  return glob([`${ROUTES_DIR}/**/${name}`, `${ROUTES_DIR}/**/.*/**/${name}`], root)
}

/** Each remote function flavour `$app/server` exports, with the method its client sends. */
const REMOTE_METHODS: ReadonlyMap<string, string> = new Map([
  ['query', 'GET'],
  ['query.live', 'GET'],
  ['query.batch', 'POST'],
  ['prerender', 'GET'],
  ['form', 'POST'],
  ['command', 'POST'],
])

/**
 * A route directory as SvelteKit matches it: `(group)` segments add nothing to
 * the URL, and a matcher (`[id=uuid]`) narrows a parameter without renaming it.
 * Parameters may sit inside a segment, `[a]-[b]` included.
 */
export function routePath(dir: string): string {
  const parts = dir.split('/')
    .filter(segment => segment && !(segment.startsWith('(') && segment.endsWith(')')))
    .map(segment => segment
      .replace(/\[\[(\w+)(?:=\w+)?\]\]/g, ':$1?')
      .replace(/\[\.\.\.(\w+)(?:=\w+)?\]/g, ':$1*')
      .replace(/\[(\w+)(?:=\w+)?\]/g, ':$1'))
  return `/${parts.join('/')}`
}

/** The route a file under `src/routes/` belongs to: its directory. */
function routeOf(rel: string): string {
  return routePath(rel.slice(`${ROUTES_DIR}/`.length).split('/').slice(0, -1).join('/'))
}

/**
 * A `load` runs on the URL of its route, alongside a `+server` handler and the
 * other loads of that directory, so each file kind gets a path of its own.
 * Universal loads (`+page.ts`, `+layout.ts`) also run in the browser.
 */
function loadPath(rel: string): string {
  const [, layout, server] = /\+(page|layout)(\.server)?\.[jt]s$/.exec(rel)!
  return `${server ? '' : 'universal-'}${layout === 'layout' ? 'layout-' : ''}load:${routeOf(rel)}`
}

interface NamedExport {
  name: string
  line: number
  /** The exported value with `satisfies` / `as` / parentheses peeled off. */
  value: Node | null
  scope: SourceRange
}

function specifierName(node: { name?: string, value?: string } | undefined): string | undefined {
  return node?.name ?? node?.value
}

function unwrap(node: Node): Node {
  let current = node
  while (['TSSatisfiesExpression', 'TSAsExpression', 'ParenthesizedExpression'].includes(current.type)) {
    current = (current as { expression: Node }).expression
  }
  return current
}

/**
 * Every named export of a module: declared inline (`export const x = …`,
 * `export function x`), listed (`export { x, y as z }`, resolved to the local
 * declaration), or re-exported from another module, which leaves no value to read.
 */
function namedExports(parsed: ParseResult): NamedExport[] {
  const lineOf = (node: Node): number => nodeLoc(node, parsed.lines)?.line ?? 1
  const declared = new Map<string, Omit<NamedExport, 'name'>>()
  const found: NamedExport[] = []
  for (const statement of parsed.program.body) {
    const exported = statement.type === 'ExportNamedDeclaration'
    const declaration = exported ? (statement as { declaration?: Node | null }).declaration : statement
    const entries: NamedExport[] = []
    if (declaration?.type === 'FunctionDeclaration' && declaration.id) {
      entries.push({ name: declaration.id.name, line: lineOf(statement), value: declaration, scope: nodeRange(statement) })
    }
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of (declaration as { declarations: Array<Node & { id: Node, init?: Node | null }> }).declarations) {
        for (const name of patternNames(declarator.id)) {
          entries.push({ name, line: lineOf(declarator), value: declarator.init ? unwrap(declarator.init) : null, scope: nodeRange(declarator) })
        }
      }
    }
    for (const { name, ...entry } of entries) declared.set(name, entry)
    if (exported) found.push(...entries)
  }
  for (const statement of parsed.program.body) {
    if (statement.type !== 'ExportNamedDeclaration') continue
    const { source, specifiers } = statement as {
      source?: unknown
      specifiers?: Array<Node & { local?: { name?: string, value?: string }, exported?: { name?: string, value?: string } }>
    }
    for (const specifier of specifiers ?? []) {
      const name = specifierName(specifier.exported)
      if (!name) continue
      const local = source ? undefined : declared.get(specifierName(specifier.local) ?? '')
      found.push({ name, ...(local ?? { line: lineOf(specifier), value: null, scope: nodeRange(specifier) }) })
    }
  }
  return found
}

/** Local name → imported name, for the given names imported from `source`; `*` for a namespace import. */
function importsFrom(parsed: ParseResult, source: string, names: readonly string[]): Map<string, string> {
  const locals = new Map<string, string>()
  for (const statement of parsed.program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    const declaration = statement as {
      source: { value: string }
      specifiers: Array<{ type: string, imported?: { name?: string }, local: { name: string } }>
    }
    if (declaration.source.value !== source) continue
    for (const specifier of declaration.specifiers) {
      const imported = specifier.type === 'ImportNamespaceSpecifier' ? '*' : specifier.imported?.name
      if (imported && names.includes(imported)) locals.set(specifier.local.name, imported)
    }
  }
  return locals
}

/** `query.batch` for `query.batch`, `server.query.batch` or an aliased `q.batch`; `''` for a bare namespace. */
function importedPath(node: Node, locals: ReadonlyMap<string, string>): string | null {
  if (node.type === 'Identifier') {
    const imported = locals.get(node.name)
    return imported === '*' ? '' : imported ?? null
  }
  if (node.type !== 'MemberExpression') return null
  const { object, property, computed } = node as { object: Node, property: Node, computed?: boolean }
  const base = computed || property.type !== 'Identifier' ? null : importedPath(object, locals)
  if (base === null) return null
  return base ? `${base}.${(property as { name: string }).name}` : (property as { name: string }).name
}

/**
 * The flavour of a remote function export: `query(…)`, `query.batch(…)`, `form(…)`…
 * Only calls to `$app/server`'s own functions count, so a helper exported from a
 * remote module is not mistaken for an endpoint.
 */
function remoteFlavour(value: Node | null, locals: ReadonlyMap<string, string>): string | null {
  if (value?.type !== 'CallExpression') return null
  const flavour = importedPath((value as { callee: Node }).callee, locals)
  return flavour && REMOTE_METHODS.has(flavour) ? flavour : null
}

/**
 * Each named form action in `export const actions = { … }`, and whether some
 * cannot be named: spread in, or under a computed key that is not a string.
 */
function actionProperties(value: Node): { actions: Array<{ name: string, node: Node }>, unnamed: boolean } {
  const actions: Array<{ name: string, node: Node }> = []
  let unnamed = false
  for (const property of (value as { properties: Node[] }).properties) {
    if (property.type !== 'Property') {
      unnamed = true
      continue
    }
    const { key, computed } = property as { key: Node, computed?: boolean }
    const literal = key.type === 'Literal' ? (key as { value: unknown }).value : undefined
    const name = computed
      ? typeof literal === 'string' ? literal : null
      : key.type === 'Identifier' ? key.name : literal !== undefined ? String(literal) : null
    if (name) actions.push({ name, node: property })
    else if (computed) unnamed = true
  }
  return { actions, unnamed }
}

function evlogHooks(parsed: ParseResult): Map<string, string> {
  return importsFrom(parsed, 'evlog/sveltekit', ['evlog', 'createEvlogHooks'])
}

function callsEvlogHook(node: Node | null, locals: ReadonlyMap<string, string>): boolean {
  if (node?.type !== 'CallExpression') return false
  const { callee } = node as { callee: Node }
  return callee.type === 'Identifier' && locals.has(callee.name)
}

/** The initializer of a module-level `const name = …`, exported or not. */
function moduleConst(parsed: ParseResult, name: string): Node | null {
  for (const statement of parsed.program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? (statement as { declaration?: Node | null }).declaration : statement
    if (declaration?.type !== 'VariableDeclaration' || (declaration as { kind: string }).kind !== 'const') continue
    for (const { id, init } of (declaration as { declarations: Array<{ id: Node, init?: Node | null }> }).declarations) {
      if (id.type === 'Identifier' && id.name === name && init) return unwrap(init)
    }
  }
  return null
}

/** `evlog()`, `createEvlogHooks()`, or `.handle` off a module-level const built by `createEvlogHooks()`, as `init` writes it. */
function isEvlogHandle(value: Node | null, parsed: ParseResult, locals: ReadonlyMap<string, string>): boolean {
  if (callsEvlogHook(value, locals)) return true
  if (value?.type !== 'MemberExpression') return false
  const { object, property, computed } = value as { object: Node, property: Node, computed?: boolean }
  if (computed || property.type !== 'Identifier' || property.name !== 'handle' || object.type !== 'Identifier') return false
  return callsEvlogHook(moduleConst(parsed, (object as { name: string }).name), locals)
}

/** Whether a handle value runs evlog's: directly, through a module const, or as an argument of `sequence(…)`. */
function wiresEvlog(value: Node | null, parsed: ParseResult, locals: ReadonlyMap<string, string>, seen: Set<string>): boolean {
  if (!value) return false
  if (isEvlogHandle(value, parsed, locals)) return true
  if (value.type === 'Identifier') {
    if (seen.has(value.name)) return false
    seen.add(value.name)
    return wiresEvlog(moduleConst(parsed, value.name), parsed, locals, seen)
  }
  if (value.type !== 'CallExpression') return false
  return (value as { arguments: Node[] }).arguments.some(argument => wiresEvlog(unwrap(argument), parsed, locals, seen))
}

/**
 * Whether `src/hooks.server` exports a `handle` that runs evlog's: `evlog()` or
 * `createEvlogHooks()` from `evlog/sveltekit`, on its own or inside `sequence(…)`.
 * A hook built but never wired into `handle` does not count.
 */
function registersHandle(parsed: ParseResult): boolean {
  const locals = evlogHooks(parsed)
  if (locals.size === 0) return false
  const handle = namedExports(parsed).find(entry => entry.name === 'handle')
  return wiresEvlog(handle?.value ?? null, parsed, locals, new Set())
}

/**
 * SvelteKit: `+server` handlers, `+page.svelte` pages, `load` and form actions in
 * `+page.server` / `+layout.server`, remote functions, and `hooks.server` as the
 * middleware. Nothing is emitted per request until `hooks.server` wires evlog's
 * handle, so the request logger is resolved per project.
 */
export const sveltekitAdapter: MapAdapter = {
  resolveRequestLogger(ctx: ScanContext) {
    const parse = ctx.parse ?? parseFile
    for (const file of glob(HOOKS, ctx.projectRoot)) {
      const parsed = parse(file)
      if (parsed && registersHandle(parsed)) return 'ambient'
    }
    return 'explicit'
  },
  // eslint-disable-next-line require-await -- satisfies the async MapAdapter contract
  async extractRoutes(ctx: ScanContext): Promise<ExtractedRoute[]> {
    const routes: ExtractedRoute[] = []
    const root = ctx.projectRoot
    const parse = ctx.parse ?? parseFile
    const route = (entry: Omit<ExtractedRoute, 'framework'>): void => {
      routes.push({ framework: 'sveltekit', ...entry })
    }

    for (const file of routeFiles('+server.{ts,js}', root)) {
      const rel = relativeFromRoot(root, file)
      const path = routeOf(rel)
      const parsed = parse(file)
      const methods = parsed ? findHttpMethodExports(parsed) : []
      const fallback = parsed ? namedExports(parsed).find(exp => exp.name === 'fallback') : undefined
      for (const { method, line, scope } of methods) {
        route({ kind: 'api', method, path, file: rel, handler: { line, column: 0 }, scope })
      }
      if (fallback) {
        route({ kind: 'api', method: null, path, file: rel, handler: { line: fallback.line, column: 0 }, scope: fallback.scope })
      } else if (methods.length === 0) {
        route({ kind: 'api', method: null, path, file: rel, handler: null })
      }
    }

    for (const file of [...routeFiles('+page.svelte', root), ...routeFiles('+page@*.svelte', root)]) {
      const rel = relativeFromRoot(root, file)
      route({ kind: 'page', method: null, path: routeOf(rel), file: rel, handler: null })
    }

    for (const file of routeFiles('{+page,+layout}.{ts,js}', root)) {
      const parsed = parse(file)
      const load = parsed ? namedExports(parsed).find(exp => exp.name === 'load') : undefined
      if (!load) continue
      const rel = relativeFromRoot(root, file)
      route({ kind: 'page', method: null, path: loadPath(rel), file: rel, handler: { line: load.line, column: 0 }, scope: load.scope })
    }

    for (const file of routeFiles('{+page,+layout}.server.{ts,js}', root)) {
      const parsed = parse(file)
      if (!parsed) continue
      const rel = relativeFromRoot(root, file)
      const path = routeOf(rel)
      for (const exp of namedExports(parsed)) {
        if (exp.name === 'load') {
          route({ kind: 'api', method: 'GET', path: loadPath(rel), file: rel, handler: { line: exp.line, column: 0 }, scope: exp.scope })
        }
        if (exp.name !== 'actions') continue
        const { actions, unnamed } = exp.value?.type === 'ObjectExpression' ? actionProperties(exp.value) : { actions: [], unnamed: true }
        /* Actions built by a call, imported, spread in or keyed by an expression cannot be told apart:
           one entry point stands for all of them rather than none. */
        if (unnamed) {
          route({ kind: 'server-action', method: 'POST', path, file: rel, handler: { line: exp.line, column: 0 }, scope: exp.scope })
        }
        for (const action of actions) {
          route({
            kind: 'server-action',
            method: 'POST',
            path: action.name === 'default' ? path : `${path}?/${action.name}`,
            file: rel,
            handler: { line: nodeLoc(action.node, parsed.lines)?.line ?? exp.line, column: 0 },
            scope: nodeRange(action.node),
          })
        }
      }
    }

    for (const file of glob('src/**/{remote,*.remote}.{ts,js}', root)) {
      const parsed = parse(file)
      if (!parsed) continue
      const rel = relativeFromRoot(root, file)
      const module = rel.slice('src/'.length).replace(/(?:\.remote)?\.[jt]s$/, '')
      const locals = importsFrom(parsed, '$app/server', ['query', 'form', 'command', 'prerender', '*'])
      for (const exp of namedExports(parsed)) {
        const flavour = remoteFlavour(exp.value, locals)
        if (!flavour) continue
        route({
          kind: 'server-action',
          method: REMOTE_METHODS.get(flavour)!,
          path: `${flavour}:${module}#${exp.name}`,
          file: rel,
          handler: { line: exp.line, column: 0 },
          scope: exp.scope,
        })
      }
    }

    for (const file of glob(HOOKS, root)) {
      const rel = relativeFromRoot(root, file)
      const parsed = parse(file)
      const handle = parsed ? namedExports(parsed).find(exp => exp.name === 'handle') : undefined
      /* A handle that is evlog's hook and nothing else is the integration itself,
         not app code with anything to instrument. */
      if (parsed && handle && isEvlogHandle(handle.value, parsed, evlogHooks(parsed))) continue
      route({ kind: 'middleware', method: null, path: '*', file: rel, handler: handle ? { line: handle.line, column: 0 } : null })
    }

    return routes
  },
}
