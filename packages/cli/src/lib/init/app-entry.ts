import { existsSync, readFileSync } from 'node:fs'
import { join, normalize } from 'node:path'

/** The file that creates a Hono, Express or Fastify app, and the modules it can load. */
export interface AppEntry {
  /** From the package root. */
  file: string
  /** Extension of the modules `init` writes. Node resolves a `.js` app's imports as they are written, with no build step to compile TypeScript. */
  extension: 'ts' | 'js' | 'mjs'
  /** Whether the file loads modules with `require`. */
  commonjs: boolean
}

const SOURCE_FILE = /[^\s'"=]+\.[cm]?[jt]sx?(?=$|[\s'";&|])/g
/** A file Node or a runner loads before the app. */
const PRELOAD = /(?:^|\s)(?:-r|--(?:import|require|loader|experimental-loader))[=\s]+\S+/g
const BUILD_OUTPUT = /^(?:dist|build|out|node_modules|\.[^/\\]+)[/\\]/
const EXTENSIONS = ['ts', 'mts', 'tsx', 'js', 'mjs', 'cjs', 'jsx']
const CONVENTIONAL = ['src', ''].flatMap(dir =>
  ['index', 'server', 'app', 'main'].flatMap(name => EXTENSIONS.map(extension => join(dir, `${name}.${extension}`))))

function manifest(root: string): { type?: string, main?: string, scripts?: Record<string, string> } {
  const path = join(root, 'package.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
}

/** Find the app file: what `package.json` runs, then the usual names, preferring one that imports the framework. */
export function findAppEntry(root: string, framework: string): AppEntry {
  const { type, main, scripts } = manifest(root)
  const declared = [scripts?.dev, scripts?.start, main]
    .flatMap(command => command?.replace(PRELOAD, '').match(SOURCE_FILE) ?? [])
    .map(file => normalize(file))
  const files = [...declared, ...CONVENTIONAL]
    .filter(file => !file.startsWith('..') && !BUILD_OUTPUT.test(file) && existsSync(join(root, file)))

  const imports = new RegExp(`['"]${framework}['"]`)
  const file = files.find(candidate => imports.test(readFileSync(join(root, candidate), 'utf8')))
    ?? files[0]
    ?? (existsSync(join(root, 'src')) ? join('src', 'index.ts') : 'index.ts')
  if (/\.[cm]?tsx?$/.test(file)) return { file, extension: 'ts', commonjs: false }

  const esm = /\.mjs$/.test(file) || (type === 'module' && !/\.cjs$/.test(file))
  return {
    file,
    extension: type === 'module' ? 'js' : 'mjs',
    commonjs: !esm && !/^\s*(?:import\b(?!\s*\()|export\b)/m.test(readFileSync(join(root, file), 'utf8')),
  }
}
