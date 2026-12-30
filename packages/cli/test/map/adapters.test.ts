import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { getFramework } from '../../src/lib/frameworks'
import { routePath } from '../../src/lib/frameworks/sveltekit/map'
import type { ExtractedRoute, Framework, ScanContext } from '../../src/lib/map/types'

const tempDirs: string[] = []

/** Write a throwaway project from a path → source map, and return its root. */
async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'evlog-cli-adapter-'))
  tempDirs.push(root)
  for (const [path, source] of Object.entries(files)) {
    const file = join(root, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, source, 'utf8')
  }
  return root
}

async function routesOf(framework: Framework, root: string): Promise<ExtractedRoute[]> {
  const adapter = await getFramework(framework).map()
  return adapter.extractRoutes(scanContext(framework, root))
}

/** The capability `scan` would use: the per-project override, else the static one. */
async function requestLoggerOf(framework: Framework, root: string): Promise<'ambient' | 'explicit'> {
  const adapter = await getFramework(framework).map()
  return adapter.resolveRequestLogger?.(scanContext(framework, root)) ?? getFramework(framework).requestLogger
}

function scanContext(framework: Framework, root: string): ScanContext {
  return {
    projectRoot: root,
    framework,
    projectName: 'temp',
    hasEvlog: true,
    verbose: false,
  }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('next adapter', () => {
  it('finds routes in src/app when the project has no pages at all', async () => {
    const root = await project({
      'src/app/api/health/route.ts': 'export function GET() { return Response.json({ ok: true }) }',
    })

    const routes = await routesOf('next', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['GET /api/health'])
  })

  it('gives the root handler the root path', async () => {
    const root = await project({
      'app/route.ts': 'export function GET() { return new Response("hi") }',
    })

    const routes = await routesOf('next', root)

    expect(routes[0]?.path).toBe('/')
  })

  it('reads a method exported under an alias', async () => {
    const root = await project({
      'app/api/orders/route.ts': [
        'async function handler() { return Response.json([]) }',
        'export { handler as GET }',
      ].join('\n'),
    })

    const routes = await routesOf('next', root)

    expect(routes.map(route => route.method)).toEqual(['GET'])
  })

  it('still collects server actions once the cheap text filter is in the way', async () => {
    const root = await project({
      'app/actions/orders.ts': [
        '"use server"',
        'export async function createOrder() { return { id: 1 } }',
      ].join('\n'),
      'app/lib/plain.ts': 'export function helper() { return 1 }',
    })

    const routes = await routesOf('next', root)

    expect(routes.map(route => route.path)).toEqual(['action:createOrder'])
  })

  /* Next treats every export of a `'use server'` module as a public endpoint, so
     a spelling the adapter cannot read is an unscanned POST handler. */
  it.each([
    ['a function declaration', 'export async function createOrder() {}', 'action:createOrder'],
    ['an arrow constant', 'export const createOrder = async () => {}', 'action:createOrder'],
    ['a plain specifier', 'async function createOrder() {}\nexport { createOrder }', 'action:createOrder'],
    ['a renamed specifier', 'async function run() {}\nexport { run as createOrder }', 'action:createOrder'],
    ['a default function', 'export default async function createOrder() {}', 'action:createOrder'],
    ['a wrapped function', 'export const createOrder = withEvlog(async () => {})', 'action:createOrder'],
    ['a wrapped default', 'export default withEvlog(async () => {})', 'action:default'],
  ])('collects a server action declared as %s', async (_name, source, expected) => {
    const root = await project({ 'app/actions/orders.ts': `"use server"\n${source}` })

    const routes = await routesOf('next', root)

    expect(routes.map(route => route.path)).toEqual([expected])
  })

  it('leaves a re-export alone — the action belongs to the module it came from', async () => {
    const root = await project({
      'app/actions/orders.ts': '"use server"\nexport { createOrder } from \'./impl\'',
    })

    const routes = await routesOf('next', root)

    expect(routes).toEqual([])
  })
})

describe('sveltekit adapter', () => {
  it.each([
    ['', '/'],
    ['api/orders', '/api/orders'],
    ['blog/[slug]', '/blog/:slug'],
    ['(app)/(admin)/people', '/people'],
    ['[[lang]]/about', '/:lang?/about'],
    ['orders/[id=uuid]', '/orders/:id'],
    ['files/[...path]', '/files/:path*'],
    ['[[lang=locale]]/[...rest=segments]', '/:lang?/:rest*'],
    ['[from]-[to]', '/:from-:to'],
    ['og/intern.png', '/og/intern.png'],
  ])('maps the route directory %j to %s', (dir, path) => {
    expect(routePath(dir)).toBe(path)
  })

  it('lists one entry per method a +server file exports', async () => {
    const root = await project({
      'src/routes/(api)/orders/[id]/+server.ts': [
        'export const GET = async () => new Response()',
        'export async function DELETE() { return new Response() }',
        'async function update() { return new Response() }',
        'export { update as PATCH }',
        'export const fallback = async () => new Response(null, { status: 405 })',
      ].join('\n'),
      'src/routes/.well-known/security.txt/+server.ts': 'export const GET = () => new Response()',
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind})`).sort()).toEqual([
      'DELETE /orders/:id (api)',
      'GET /.well-known/security.txt (api)',
      'GET /orders/:id (api)',
      'PATCH /orders/:id (api)',
      'null /orders/:id (api)',
    ])
  })

  it('lists remote functions built by $app/server, and only those', async () => {
    const root = await project({
      'src/routes/blog/data.remote.ts': [
        'import { command, form, prerender, query as read } from \'$app/server\'',
        'import { query } from \'./not-kit\'',
        'export const getPost = read(\'unchecked\', async () => ({}))',
        'export const getPosts = read.batch(\'unchecked\', async () => () => ({}))',
        'export const getFeed = read.live(async function* () {})',
        'export const archive = prerender(async () => [])',
        'export const createPost = form(\'unchecked\', async () => ({}))',
        'export const likePost = command(\'unchecked\', async () => {})',
        'export const lookalike = query(async () => {})',
        'export const PAGE_SIZE = 20',
        'export type Post = { id: string }',
      ].join('\n'),
      'src/lib/remote.ts': 'import { query } from \'$app/server\'\nexport const whoami = query(async () => null)',
      'src/lib/cart.remote.ts': [
        'import * as kit from \'$app/server\'',
        'const count = kit.query(async () => 0)',
        'const add = kit.query.batch(\'unchecked\', async () => () => ({}))',
        'export { count, add as addItems }',
        'export { helper } from \'./helper\'',
      ].join('\n'),
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind})`).sort()).toEqual([
      'GET prerender:routes/blog/data#archive (server-action)',
      'GET query.live:routes/blog/data#getFeed (server-action)',
      'GET query:lib/cart#count (server-action)',
      'GET query:lib/remote#whoami (server-action)',
      'GET query:routes/blog/data#getPost (server-action)',
      'POST command:routes/blog/data#likePost (server-action)',
      'POST form:routes/blog/data#createPost (server-action)',
      'POST query.batch:lib/cart#addItems (server-action)',
      'POST query.batch:routes/blog/data#getPosts (server-action)',
    ])
  })

  it('lists load functions and each form action as its own entry point', async () => {
    const root = await project({
      'src/routes/(app)/+layout.server.ts': 'export const load = async ({ locals }) => ({ user: locals.user })',
      'src/routes/(app)/todos/+server.ts': 'export const GET = () => new Response()',
      'src/routes/(app)/todos/+page.server.ts': [
        'export async function load() { return { todos: [] } }',
        'export const actions = {',
        '  default: async () => {},',
        '  create: async () => {},',
        '  \'mark-done\': async () => {},',
        '} satisfies Actions',
      ].join('\n'),
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind}) ${route.file}`).sort()).toEqual([
      'GET /todos (api) src/routes/(app)/todos/+server.ts',
      'GET layout-load:/ (api) src/routes/(app)/+layout.server.ts',
      'GET load:/todos (api) src/routes/(app)/todos/+page.server.ts',
      'POST /todos (server-action) src/routes/(app)/todos/+page.server.ts',
      'POST /todos?/create (server-action) src/routes/(app)/todos/+page.server.ts',
      'POST /todos?/mark-done (server-action) src/routes/(app)/todos/+page.server.ts',
    ])
  })

  it('reads a load and actions exported in a list, and stands one entry in for actions it cannot enumerate', async () => {
    const root = await project({
      'src/routes/cart/+page.server.ts': [
        'const load = async () => ({})',
        'const actions = { clear: async () => {} }',
        'export { load, actions }',
      ].join('\n'),
      'src/routes/admin/+page.server.ts': 'export const actions = withAuth({ ban: async () => {} })',
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind}) line ${route.handler?.line}`).sort()).toEqual([
      'GET load:/cart (api) line 1',
      'POST /admin (server-action) line 1',
      'POST /cart?/clear (server-action) line 2',
    ])
  })

  it('stands one entry in for spread actions and keeps the named ones beside it', async () => {
    const root = await project({
      'src/routes/admin/+page.server.ts': [
        'import { shared } from \'$lib/actions\'',
        'export const actions = {',
        '  ...shared,',
        '  ban: async () => {},',
        '}',
      ].join('\n'),
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind}) line ${route.handler?.line}`).sort()).toEqual([
      'POST /admin (server-action) line 2',
      'POST /admin?/ban (server-action) line 4',
    ])
  })

  it('names an action under a string-literal computed key and stands one entry in for any other computed key', async () => {
    const root = await project({
      'src/routes/orders/+page.server.ts': [
        'const key = \'refund\'',
        'export const actions = {',
        '  [\'cancel\']: async () => {},',
        '  [key]: async () => {},',
        '}',
      ].join('\n'),
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind}) line ${route.handler?.line}`).sort()).toEqual([
      'POST /orders (server-action) line 2',
      'POST /orders?/cancel (server-action) line 3',
    ])
  })

  it('lists universal loads as page entry points, since they also run in the browser', async () => {
    const root = await project({
      'src/routes/blog/+layout.ts': 'export const load = async ({ fetch }) => ({ tags: await fetch(\'/api/tags\') })',
      'src/routes/blog/+page.ts': 'export async function load({ fetch }) { return { posts: await fetch(\'/api/posts\') } }',
      'src/routes/blog/+page.server.ts': 'export const load = async () => ({})',
      'src/routes/about/+page.ts': 'export const prerender = true',
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.method} ${route.path} (${route.kind})`).sort()).toEqual([
      'GET load:/blog (api)',
      'null universal-layout-load:/blog (page)',
      'null universal-load:/blog (page)',
    ])
  })

  it('lists pages and the server hooks as the middleware', async () => {
    const root = await project({
      'src/routes/+page.svelte': '<h1>Home</h1>',
      'src/routes/(app)/[[lang]]/about/+page.svelte': '<h1>About</h1>',
      'src/routes/(app)/print/+page@.svelte': '<h1>Print</h1>',
      'src/hooks.server/index.ts': 'export const handle = async ({ event, resolve }) => resolve(event)',
    })

    const routes = await routesOf('sveltekit', root)

    expect(routes.map(route => `${route.path} (${route.kind}) line ${route.handler?.line}`).sort()).toEqual([
      '* (middleware) line 1',
      '/ (page) line undefined',
      '/:lang?/about (page) line undefined',
      '/print (page) line undefined',
    ])
  })

  it.each([
    ['evlog() as the handle', 'import { evlog } from \'evlog/sveltekit\'\nexport const handle = evlog()'],
    ['evlog() inside sequence()', 'import { sequence } from \'@sveltejs/kit/hooks\'\nimport { evlog as withEvlog } from \'evlog/sveltekit\'\nexport const handle = sequence(withEvlog(), auth)'],
    ['createEvlogHooks()', 'import { createEvlogHooks } from \'evlog/sveltekit\'\nexport const { handle, handleError } = createEvlogHooks()'],
    ['evlog() bound to a const, then sequenced', 'import { evlog } from \'evlog/sveltekit\'\nconst logging = evlog()\nconst app = sequence(logging, auth)\nexport { app as handle }'],
  ])('resolves the request logger to ambient once hooks.server wires %s', async (_name, source) => {
    const root = await project({ 'src/hooks.server.ts': source })
    expect(await requestLoggerOf('sveltekit', root)).toBe('ambient')
  })

  it.each([
    [{ kind: 'api', method: 'DELETE', path: '/orders/:id', file: 'src/routes/orders/[id]/+server.ts' }, 'export const DELETE: RequestHandler = async (event) => {'],
    [{ kind: 'api', method: null, path: '/orders/:id', file: 'src/routes/orders/[id]/+server.ts' }, 'export const fallback: RequestHandler = async (event) => {'],
    [{ kind: 'api', method: 'GET', path: 'load:/orders/:id', file: 'src/routes/orders/[id]/+page.server.ts' }, 'export const load = async (event) => {'],
    [{ kind: 'server-action', method: 'POST', path: '/orders/:id?/cancel', file: 'src/routes/orders/[id]/+page.server.ts' }, 'cancel: async (event) => {'],
    [{ kind: 'server-action', method: 'POST', path: '/orders/:id', file: 'src/routes/orders/[id]/+page.server.ts' }, 'default: async (event) => {'],
    [{ kind: 'server-action', method: 'GET', path: 'query:lib/orders#listOrders', file: 'src/lib/orders.remote.ts' }, 'export const listOrders = query(async () => {'],
    [{ kind: 'server-action', method: 'GET', path: 'query.live:lib/orders#watchOrders', file: 'src/lib/orders.remote.ts' }, 'export const watchOrders = query.live(async function* () {'],
    [{ kind: 'server-action', method: 'GET', path: 'prerender:lib/orders#featuredOrders', file: 'src/lib/orders.remote.ts' }, 'export const featuredOrders = prerender(async () => {'],
    [{ kind: 'server-action', method: 'POST', path: 'query.batch:lib/orders#getOrders', file: 'src/lib/orders.remote.ts' }, 'export const getOrders = query.batch(\'unchecked\', async (args) => {'],
    [{ kind: 'server-action', method: 'POST', path: 'form:lib/orders#createOrder', file: 'src/lib/orders.remote.ts' }, 'export const createOrder = form(async () => {'],
    [{ kind: 'server-action', method: 'POST', path: 'command:lib/orders#archiveOrder', file: 'src/lib/orders.remote.ts' }, 'export const archiveOrder = command(async () => {'],
    [{ kind: 'middleware', method: null, path: '*', file: 'src/hooks.server.ts' }, 'export const handle: Handle = async ({ event, resolve }) => {'],
  ] as const)('suggests %o in its own declaration', (route, opening) => {
    const lines = getFramework('sveltekit').shape.handler({ framework: 'sveltekit', handler: null, ...route }, ['log.set({})'])
    expect(lines[0]).toBe(opening)
  })

  it('suggests event.locals.log where the handler has the event, and useLogger() in a remote function', () => {
    const { shape } = getFramework('sveltekit')
    const body = [shape.loggerCall, 'log.set({})']
    const action = shape.handler({ framework: 'sveltekit', handler: null, kind: 'server-action', method: 'POST', path: '/orders?/cancel', file: 'src/routes/orders/+page.server.ts' }, body)
    const hook = shape.handler({ framework: 'sveltekit', handler: null, kind: 'middleware', method: null, path: '*', file: 'src/hooks.server.ts' }, body)
    const remote = shape.handler({ framework: 'sveltekit', handler: null, kind: 'server-action', method: 'POST', path: 'command:lib/orders#archiveOrder', file: 'src/lib/orders.remote.ts' }, body)
    expect(action[1]).toBe('  const log = event.locals.log')
    expect(hook[1]).toBe('  const log = event.locals.log')
    expect(remote[1]).toBe('  const log = useLogger()')
  })

  it('leaves out a hooks.server whose handle is evlog\'s hook alone, and keeps one that composes it', async () => {
    const evlogOnly = await project({ 'src/hooks.server.ts': 'import { createEvlogHooks } from \'evlog/sveltekit\'\nexport const { handle, handleError } = createEvlogHooks()' })
    const evlogMember = await project({ 'src/hooks.server.ts': 'import { createEvlogHooks } from \'evlog/sveltekit\'\nconst evlogHooks = createEvlogHooks()\nexport const handle = evlogHooks.handle\nexport const handleError = withEvlogErrors(appHandleError)' })
    const composed = await project({ 'src/hooks.server.ts': 'import { evlog } from \'evlog/sveltekit\'\nexport const handle = sequence(evlog(), auth)' })
    const otherMember = await project({ 'src/hooks.server.ts': 'import { createEvlogHooks } from \'evlog/sveltekit\'\nimport { evlogHooks } from \'./local\'\ncreateEvlogHooks()\nexport const handle = evlogHooks.handle' })
    expect(await routesOf('sveltekit', evlogOnly)).toEqual([])
    expect(await routesOf('sveltekit', evlogMember)).toEqual([])
    expect((await routesOf('sveltekit', composed)).map(route => route.kind)).toEqual(['middleware'])
    expect((await routesOf('sveltekit', otherMember)).map(route => route.kind)).toEqual(['middleware'])
  })

  it('stays explicit when the hooks never wire evlog/sveltekit', async () => {
    const withoutHooks = await project({ 'src/routes/+page.svelte': '<h1>Home</h1>' })
    const localEvlog = await project({ 'src/hooks.server.ts': 'import { evlog } from \'./local\'\nexport const handle = evlog()' })
    const unused = await project({ 'src/hooks.server.ts': 'import { evlog } from \'evlog/sveltekit\'\nconst unused = evlog()\nexport const handle = async ({ event, resolve }) => resolve(event)' })
    expect(await requestLoggerOf('sveltekit', withoutHooks)).toBe('explicit')
    expect(await requestLoggerOf('sveltekit', localEvlog)).toBe('explicit')
    expect(await requestLoggerOf('sveltekit', unused)).toBe('explicit')
  })
})

describe('nuxt adapter', () => {
  it.each(['ts', 'mjs', 'cjs', 'mts'])('reads the method and path off a .%s handler', async (ext) => {
    const root = await project({
      [`server/api/orders/checkout.post.${ext}`]: 'export default defineEventHandler(() => ({ ok: true }))',
    })

    const routes = await routesOf('nuxt', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['POST /api/orders/checkout'])
  })

  it('gives server/routes handlers no /api prefix', async () => {
    const root = await project({
      'server/routes/health.get.ts': 'export default defineEventHandler(() => ({ ok: true }))',
    })

    const routes = await routesOf('nuxt', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['GET /health'])
  })

  it.each(['app/pages', 'pages', 'src/pages'] as const)(
    'maps a page under %s and strips that root from the path',
    async (pageDir) => {
      const root = await project({
        [`${pageDir}/blog/[...slug].vue`]: '<script setup lang="ts"></script>',
      })

      const routes = await routesOf('nuxt', root)

      expect(routes.map(route => `${route.kind} ${route.path}`)).toEqual(['page /blog/:slug*'])
      expect(routes[0]?.file).toBe(`${pageDir}/blog/[...slug].vue`)
    },
  )

  it('collects pages from every populated root', async () => {
    const root = await project({
      'app/pages/index.vue': '<script setup lang="ts"></script>',
      'pages/about.vue': '<script setup lang="ts"></script>',
    })

    const routes = await routesOf('nuxt', root)

    expect(routes.map(route => `${route.path} (${route.file})`).sort()).toEqual([
      '/ (app/pages/index.vue)',
      '/about (pages/about.vue)',
    ])
  })
})

describe('nitro adapter', () => {
  it('derives the same paths as nuxt, one directory level up', async () => {
    const root = await project({
      'api/orders/checkout.post.ts': 'export default defineEventHandler(() => ({ ok: true }))',
      'routes/health.get.ts': 'export default defineEventHandler(() => ({ ok: true }))',
      'middleware/auth.ts': 'export default defineEventHandler(() => {})',
    })

    const routes = await routesOf('nitro', root)

    expect(routes.map(route => `${route.kind} ${route.method ?? '*'} ${route.path}`).sort()).toEqual([
      'api GET /health',
      'api POST /api/orders/checkout',
      'middleware * *',
    ])
  })
})

describe('tanstack-start adapter', () => {
  it('does not read "api" inside a longer word as an API route', async () => {
    const root = await project({
      'src/routes/capital.tsx': 'export const Route = createFileRoute("/capital")({})',
    })

    const routes = await routesOf('tanstack-start', root)

    expect(routes.map(route => route.kind)).toEqual(['page'])
  })

  it('ignores lowercase method-shaped properties', async () => {
    const root = await project({
      'src/routes/settings.tsx': [
        'const form = { get: () => null, delete: () => null }',
        'export const Route = createFileRoute("/settings")({ component: () => form })',
      ].join('\n'),
    })

    const routes = await routesOf('tanstack-start', root)

    expect(routes.map(route => `${route.kind} ${route.method ?? '*'}`)).toEqual(['page *'])
  })

  it('reads the uppercase handlers the framework actually honours', async () => {
    const root = await project({
      'src/routes/api/orders.ts': [
        'export const Route = createFileRoute("/api/orders")({',
        '  server: { handlers: { GET: async () => null, POST: async () => null } },',
        '})',
      ].join('\n'),
    })

    const routes = await routesOf('tanstack-start', root)

    expect(routes.map(route => route.method).sort()).toEqual(['GET', 'POST'])
  })
})

describe('hono adapter', () => {
  it('reads method and path off app.get / app.post registrations', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'const app = new Hono()',
        'app.post(\'/checkout\', (c) => c.json({ ok: true }))',
        'app.get(\'/health\', (c) => c.json({ ok: true }))',
        'export default app',
      ].join('\n'),
    })

    const routes = await routesOf('hono', root)

    expect(routes.map(route => `${route.method} ${route.path}`).sort()).toEqual([
      'GET /health',
      'POST /checkout',
    ])
  })

  it('still finds routes when the app is not named app', async () => {
    const root = await project({
      'src/api.ts': [
        'import { Hono } from \'hono\'',
        'const api = new Hono()',
        'api.put(\'/orders/:id\', (c) => c.json({ ok: true }))',
        'export default api',
      ].join('\n'),
    })

    const routes = await routesOf('hono', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['PUT /orders/:id'])
  })

  it('does not treat c.get(\'log\') as a route', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'const app = new Hono()',
        'app.get(\'/health\', (c) => {',
        '  const log = c.get(\'log\')',
        '  log.set({ route: \'health\' })',
        '  return c.json({ ok: true })',
        '})',
        'export default app',
      ].join('\n'),
    })

    const routes = await routesOf('hono', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['GET /health'])
  })

  it('does not treat HTTP client calls as routes', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'import axios from \'axios\'',
        'const app = new Hono()',
        'app.get(\'/proxy\', async (c) => {',
        '  const res = await axios.get(\'/users\', { headers: {} })',
        '  return c.json(res.data)',
        '})',
        'export default app',
      ].join('\n'),
    })

    const routes = await routesOf('hono', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['GET /proxy'])
  })

  it('reads app.on(\'GET\', \'/path\', …) registrations', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'const app = new Hono()',
        'app.on(\'GET\', \'/status\', (c) => c.json({ ok: true }))',
        'export default app',
      ].join('\n'),
    })

    const routes = await routesOf('hono', root)

    expect(routes.map(route => `${route.method} ${route.path}`)).toEqual(['GET /status'])
  })

  it('expands app.on array methods and paths into one route per combination', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'const app = new Hono()',
        'app.on([\'PUT\', \'DELETE\'], \'/posts/:id\', (c) => c.json({ ok: true }))',
        'app.on(\'GET\', [\'/hello\', \'/ja/hello\'], (c) => c.text(\'hi\'))',
        'export default app',
      ].join('\n'),
    })

    const routes = await routesOf('hono', root)

    expect(routes.map(route => `${route.method} ${route.path}`).sort()).toEqual([
      'DELETE /posts/:id',
      'GET /hello',
      'GET /ja/hello',
      'PUT /posts/:id',
    ])
  })

  it('resolves the request logger to ambient once app.use(evlog()) is registered', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'import { evlog } from \'evlog/hono\'',
        'const app = new Hono()',
        'app.use(evlog())',
        'app.get(\'/health\', (c) => c.json({ ok: true }))',
        'export default app',
      ].join('\n'),
    })

    expect(await requestLoggerOf('hono', root)).toBe('ambient')
  })

  it('resolves the request logger to explicit when the middleware is never registered', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'const app = new Hono()',
        'app.get(\'/health\', (c) => c.json({ ok: true }))',
        'export default app',
      ].join('\n'),
    })

    expect(await requestLoggerOf('hono', root)).toBe('explicit')
  })

  it('does not credit an evlog() call that is not evlog/hono\'s middleware', async () => {
    const root = await project({
      'src/index.ts': [
        'import { Hono } from \'hono\'',
        'import { evlog } from \'./local-helper\'',
        'const app = new Hono()',
        'app.use(evlog())',
        'export default app',
      ].join('\n'),
    })

    expect(await requestLoggerOf('hono', root)).toBe('explicit')
  })
})

describe('express adapter', () => {
  it('reads routes off the app and off a Router, with middleware before the handler', async () => {
    const root = await project({
      'src/index.ts': `import express from 'express'
const app = express()
app.get('/health', (req, res) => res.json({ ok: true }))
app.post('/orders', auth, async (req, res) => res.json({}))
app.use('/api', router)
app.get('view engine')`,
      'src/users.ts': `import { Router } from 'express'
const router = Router()
router.delete('/users/:id', handler)`,
    })

    const routes = await routesOf('express', root)

    expect(routes.map(route => `${route.method} ${route.path}`).sort()).toEqual([
      'DELETE /users/:id',
      'GET /health',
      'POST /orders',
    ])
  })

  it('resolves the request logger to ambient once app.use(evlog()) is registered', async () => {
    const root = await project({
      'src/index.ts': `import express from 'express'
import { evlog } from 'evlog/express'
const app = express()
app.use(evlog())`,
    })
    expect(await requestLoggerOf('express', root)).toBe('ambient')
  })

  it('stays explicit when the middleware is never registered', async () => {
    const root = await project({
      'src/index.ts': `import express from 'express'
const app = express()
app.get('/', (req, res) => res.end())`,
    })
    expect(await requestLoggerOf('express', root)).toBe('explicit')
  })
})

describe('fastify adapter', () => {
  it('reads shorthand routes with an options object and the route() object form', async () => {
    const root = await project({
      'src/index.ts': `import Fastify from 'fastify'
const app = Fastify()
app.get('/health', { schema }, async () => ({ ok: true }))
app.route({ method: ['PUT', 'PATCH'], url: '/users/:id', handler })
app.route({ method: 'DELETE', url: '/users/:id', handler: async () => {} })`,
    })

    const routes = await routesOf('fastify', root)

    expect(routes.map(route => `${route.method} ${route.path}`).sort()).toEqual([
      'DELETE /users/:id',
      'GET /health',
      'PATCH /users/:id',
      'PUT /users/:id',
    ])
  })

  it('resolves the request logger to ambient once app.register(evlog) is called', async () => {
    const root = await project({
      'src/index.ts': `import Fastify from 'fastify'
import { evlog } from 'evlog/fastify'
const app = Fastify()
await app.register(evlog, { drain })`,
    })
    expect(await requestLoggerOf('fastify', root)).toBe('ambient')
  })
})

describe('eve adapter', () => {
  const tool = `import { defineTool } from 'eve/tools'
export default defineTool({ description: 'x', execute() { return {} } })`

  it('names tools, schedules and channels from their paths, and leaves colocated tests out', async () => {
    const root = await project({
      'agent/instructions.md': 'Help.',
      'agent/tools/lookup.ts': tool,
      'agent/tools/lookup.test.ts': tool,
      'agent/tools/__tests__/fixtures.ts': tool,
      'agent/schedules/billing/sweep.md': '---\ncron: "0 0 * * 0"\n---\n\nSweep.',
      'agent/channels/slack.ts': `import { slackChannel } from 'eve/channels/slack'\nexport default slackChannel({})`,
      'agent/subagents/researcher/agent.ts': `import { defineAgent } from 'eve'\nexport default defineAgent({ description: 'r' })`,
      'agent/subagents/researcher/tools/search.ts': tool,
      'agent/subagents/researcher/subagents/reader/agent.ts': `import { defineAgent } from 'eve'\nexport default defineAgent({ description: 'r' })`,
      'agent/subagents/researcher/subagents/reader/tools/read.ts': tool,
      'agent/subagents/researcher/schedules/ignored.ts': tool,
    })

    const routes = await routesOf('eve', root)

    expect(routes.map(route => `${route.kind} ${route.path} (${route.file})`).sort()).toEqual([
      'channel slack (agent/channels/slack.ts)',
      'schedule billing/sweep (agent/schedules/billing/sweep.md)',
      'tool lookup (agent/tools/lookup.ts)',
      'tool researcher/reader/read (agent/subagents/researcher/subagents/reader/tools/read.ts)',
      'tool researcher/search (agent/subagents/researcher/tools/search.ts)',
    ])
  })

  it('records the entry points of each agent that mounts @evlog/eve, and no others', async () => {
    const root = await project({
      'agent/extensions/evlog.ts': `export { default } from '@evlog/eve'`,
      'agent/extensions/crm.ts': `import crm from '@acme/crm'\nexport default crm({})`,
      'agent/tools/lookup.ts': tool,
      'agent/subagents/researcher/agent.ts': `import { defineAgent } from 'eve'\nexport default defineAgent({ description: 'r' })`,
      'agent/subagents/researcher/tools/search.ts': tool,
      'agent/subagents/auditor/agent.ts': `import { defineAgent } from 'eve'\nexport default defineAgent({ description: 'a' })`,
      'agent/subagents/auditor/extensions/evlog/extension.ts': `import evlog from '@evlog/eve'\nexport default evlog({ record: 'minimal' })`,
      'agent/subagents/auditor/tools/check.ts': tool,
    })

    const routes = await routesOf('eve', root)

    expect(Object.fromEntries(routes.map(route => [route.path, route.recorded]))).toEqual({
      'lookup': true,
      'researcher/search': false,
      'auditor/check': true,
    })
  })

  it('reads each agent of a workspace under its member name, with its own mount', async () => {
    const root = await project({
      'agents/support/agent/extensions/evlog.ts': `export { default } from '@evlog/eve'`,
      'agents/support/agent/tools/lookup.ts': tool,
      'agents/support/agent/schedules/digest.md': '---\ncron: "0 9 * * *"\n---\n\nDigest.',
      'agents/ops/agent/tools/lookup.ts': tool,
      'agents/ops/agent/subagents/pager/agent.ts': `import { defineAgent } from 'eve'\nexport default defineAgent({ description: 'p' })`,
      'agents/ops/agent/subagents/pager/tools/page.ts': tool,
      /* Its own package: eve leaves it out of the workspace. */
      'agents/billing/package.json': '{}',
      'agents/billing/agent/tools/charge.ts': tool,
    })

    const routes = await routesOf('eve', root)

    expect(routes.map(route => `${route.kind} ${route.path} ${route.recorded}`).sort()).toEqual([
      'schedule support/digest true',
      'tool ops/lookup false',
      'tool ops/pager/page false',
      'tool support/lookup true',
    ])
  })

  it('records nothing when the only mount is another package', async () => {
    const root = await project({
      'agent/extensions/logger.ts': `import logger from '@evlog/eve-like'\nexport default logger()`,
      'agent/tools/lookup.ts': tool,
    })
    expect((await routesOf('eve', root)).map(route => route.recorded)).toEqual([false])
  })
})
