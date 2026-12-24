---
name: create-evlog-map-adapter
description: Teach `evlog map` in @evlog/cli to find entry points in a framework it does not scan yet (NestJS, oRPC, React Router, Workers, or another), or fix route discovery or the suggested handler shape of an existing map adapter under packages/cli/src/lib/frameworks/. Starts from a fixture app and its committed expected map, then the adapter.
metadata:
  internal: true
---

# Create an `evlog map` Framework Adapter

Add a framework to the coverage scanner in `@evlog/cli`: a directory under `packages/cli/src/lib/frameworks/<id>/` that finds the framework's entry points and says how a handler gets its request logger.

## Why the fixture comes first

A wrong drain adapter sends events to the wrong place, and its author sees it on the first request. A wrong map adapter produces a confident score: an app full of dark routes reported as fine, or a CI gate failing on entry points it misclassified. Nothing errors, and the people it misleads never chose to trust the adapter.

So the expected result is written before the code that produces it, from the framework's routing rules, and CI compares the two on every change. An expectation copied from the adapter's own output checks nothing.

## Bounds

- This skill covers route discovery and the framework definition. A new rule is `.agents/skills/create-map-rule/SKILL.md`. The runtime integration (`evlog()` middleware, `useLogger()`) is `.agents/skills/create-framework-integration/SKILL.md`.
- The framework needs an evlog integration under `packages/evlog/src/<framework>/` first. Without one there is no logger for the scan to look for: stop and say so.
- `evlog init` wiring is optional. Leave `init` out of the definition when you do not write a planner, and say so in the PR.
- Never update another framework's snapshot. Run `vitest -u` filtered to your fixture, and read every line it writes.
- Never hand-edit `__snapshots__/scan.test.ts.snap`.
- Ask first before changing code every adapter shares: `frameworks/shared/code-routes.ts`, `map/parse.ts`, `map/facts.ts`, `map/reach.ts`. A fix there changes the score of every framework.

## PR title

```
feat(cli): add the {Framework} map adapter
```

The `cli` scope exists; no scope registration is needed.

## The contract

An adapter returns `ExtractedRoute` values (`packages/cli/src/lib/map/types.ts`). Each one is an entry point the score has an opinion about.

| Field | What it holds |
|---|---|
| `framework` | The definition's `id` |
| `kind` | `api`, `server-action`, `middleware`, `cron`, `page` or `websocket` (`RouteKind`). Rules apply by kind, so a page read as an `api` route is asked to emit a wide event it never will |
| `method` | An uppercase verb, or `null` when the entry point answers every method (`app.all`, a Nitro handler without a method suffix) or no verb names it (middleware, a page) |
| `path` | The route path, `:param` for a dynamic segment. `segmentsToPath` in `map/utils.ts` converts file-system segments. Middleware uses `*` |
| `file` | Relative to the project root, through `relativeFromRoot` |
| `handler` | `{ line, column }` of the handler, or `null` when the file did not parse |
| `scope` | The source range of one entry point, when a file declares several. Each is then judged on its own code. Leave it out when the file is the entry point |

Pick the kind from what the framework does with the export, not from its name:

| The framework runs it | Kind, method |
|---|---|
| For one HTTP verb (`GET` export, `app.get()`) | `api`, that verb |
| For every verb (`app.all()`, a catch-all export) | `api`, `null` |
| On the server, to load a page's data on navigation (`loader`, SvelteKit's `+page.server.ts` `load`) | `api`, `GET` |
| To load data in a module that also runs in the browser (SvelteKit's `+page.ts` `load`) | `page`, `null` |
| For a form submission or a mutation the client calls by name (form action, `'use server'` export, remote function) | `server-action`, `POST` |
| Around every request (`handle`, `middleware.ts`, a hook) | `middleware`, `null`, path `*` |
| To render a component | `page`, `null` |
| On a schedule | `cron`, `null` |

A module that exports several of these is several entry points, each with its own `scope`. SvelteKit is the worked case: `frameworks/sveltekit/map.ts` reads `load` as `api GET`, each form action as a `server-action`, and the component as a `page`.

Three rules every adapter follows:

1. **Never drop an entry point.** A file the framework routes stays on the map even when it does not parse or exports nothing recognisable: `method: null`, `handler: null`. Dropping it hides a route instead of failing it. `codeRoutesAdapter` gets this from the scan. An adapter that reads files itself emits the entry point itself, and adds a case for its framework to `entry points a scan must not lose` in `test/map/scan.test.ts`.
2. **`shape.handler` writes each kind in the framework's own spelling.** It receives every kind the adapter emits except `page`. A middleware is suggested as a middleware, an action as an action. A route with `method: null` gets the framework's catch-all (`app.all`, SvelteKit's `fallback`, h3's `defineEventHandler`). When the framework has none, return `body` unwrapped: a guessed verb reads as a correct suggestion and is not one. `test/frameworks.test.ts` fails on any verb in a method-less suggestion.
3. **`shape.loggerCall` is what the scan credits.** Write the line the framework's evlog docs use, then prove the scan passes `wide-event` on it (Step 4).

## Step 1: The fixture and its expected entry points

The skeleton at `examples/community-map-adapter-skeleton/` mirrors the repository: every file sits at the path it takes once copied.

```bash
cp -R examples/community-map-adapter-skeleton/packages/. packages/
```

Rename `myframework` to your framework id in the three paths it created and in their contents (`MyFramework` in labels):

- `packages/cli/src/lib/frameworks/myframework/`
- `packages/cli/test/map/fixtures/myframework-basic/`
- `packages/cli/test/map/myframework.test.ts`

Register the definition in `DEFINITIONS` in `packages/cli/src/lib/frameworks/index.ts`, and add the fixture to `FIXTURE_OF` in `packages/cli/test/map/scan.test.ts`. `FIXTURE_OF` is typed against the registry, so `pnpm --filter @evlog/cli run typecheck` fails until the fixture is there.

Now replace the skeleton's fixture with a small app in the framework's real layout, written the way its docs write it. It must contain:

- one entry point instrumented with the logger the evlog integration documents, and one dark entry point
- one file that declares two entry points, one instrumented and one not
- each other kind the framework has (middleware, actions, cron), one entry point each
- a `package.json` whose dependencies make `detect` match, with `evlog` as `workspace:*`

Then rewrite the expectations in `test/map/<id>.test.ts` from the framework's routing rules and the kind table above: the sorted `kind METHOD path (file)` list every entry point should produce, and the `wide-event` verdict of each, keyed by `kind METHOD path` so a loader, an action and a page on one path stay apart. Write them from the docs, not from a run.

Run the test. It fails, because the skeleton's adapter reads the skeleton's layout. That failure is the specification for Step 3.

```bash
pnpm --filter @evlog/cli exec vitest run test/map/<id>.test.ts
```

## Step 2: The definition

`frameworks/<id>/index.ts` calls `defineFramework` (`frameworks/types.ts` documents every field). It stays free of parser code: `map` and `init` are `() => import(...)` loaders, so `evlog doctor` lists frameworks without loading a scanner.

| Field | Set it to |
|---|---|
| `detect` | The framework's package in `deps`, its config file in `configs` if it has one. `specificity` is `10` for a framework that stands alone. A framework another one builds on takes less and an `unlessDeps` entry: Nitro is `8` and rules out `nuxt` |
| `accessor` | How a handler gets the logger, as the integration's docs say it. It is written into the `AGENTS.md` block `evlog agents` installs |
| `requestLogger` | `ambient` when the integration emits an event per request on its own, `explicit` when nothing is emitted until the code opts in. When the app registers evlog in its own code (`app.use(evlog())`, a hook in a root module), set `explicit` and resolve it per project with `MapAdapter.resolveRequestLogger` |
| `requestLoggerMembers` | Members the integration parks the logger on: `['log']` credits `req.log.set()` and `({ log }) =>` |
| `evlogAutoImports` | evlog names the framework injects without an import. Only evlog's own |
| `shape` | `loggerCall` and `handler`, under the contract above |

## Step 3: Route discovery

`frameworks/<id>/map.ts` exports the `MapAdapter`. Read files through `ctx.parse ?? parseFile`, which shares one parse per file across the scan.

**Code-first frameworks**, where routes are method calls on an app object, take a method table and `codeRoutesAdapter` from `frameworks/shared/code-routes.ts`. Express in full (`frameworks/express/map.ts`):

```typescript
import { codeRoutesAdapter } from '../shared/code-routes'
import { EXPRESS_METHODS } from './index'

/**
 * Express: `app.get/post/…('/path', …handlers)` on the app or on a `Router()`.
 * `app.use('/prefix', router)` mounts, and a mount is not an entry point.
 */
export default codeRoutesAdapter({
  framework: 'express',
  methods: EXPRESS_METHODS,
  middleware: { source: 'evlog/express', register: ['use'] },
})
```

`on` names a member that takes the method as its first argument (Hono's `app.on('GET', '/path', …)`), `routeObject` a member that takes one options object (Fastify's `app.route({ method, url, handler })`). The middleware registration is what resolves `requestLogger` to `ambient`.

Every adapter reads source through `map/parse.ts`: `parseFile` (or `ctx.parse`), `walkAst` to visit nodes, `nodeLoc` for a node's line, `nodeRange` for a `scope`, `isCallNamed`, `hasDirective`, and `findHttpMethodExports` for `export function GET` and `export const GET`.

**File-based frameworks** glob their route directories and read each file. The skeleton's `map.ts` is one: a route per file, a handler per exported HTTP method through `findHttpMethodExports`. `frameworks/next/map.ts`, `frameworks/nuxt/map.ts`, `frameworks/sveltekit/map.ts` and `frameworks/tanstack-start/map.ts` cover pages, middleware, server actions and per-method scopes.

**Config-declared routes** (React Router's `app/routes.ts`, which calls `route(path, file)`) are a third case no adapter covers yet: parse the config with `walkAst`, resolve each module path relative to the config file, then read each module as a file-based adapter would. Describe the approach in the PR.

Iterate until `test/map/<id>.test.ts` passes. When it passes on an expectation you did not write in Step 1, the test changed, not the adapter: go back and justify the new line from the framework's docs.

## Step 4: The expected map

```bash
pnpm --filter @evlog/cli exec vitest run test/map/scan.test.ts -t <id>-basic -u
```

The first run writes `<id>-basic map snapshot` into `test/map/__snapshots__/scan.test.ts.snap`. Read every route in it: `kind`, `method`, `path`, and each check's status, against Step 1. The same run checks `<id>-basic has an instrumented and a dark entry point`. Commit the snapshot: CI never writes one, so a missing snapshot fails there.

Prove `shape.loggerCall` is credited: put it, unchanged, in the instrumented fixture route, and confirm that route passes `wide-event` in the snapshot. When the scan does not credit the logger the integration documents (a call shape `requestLoggerMembers` and `evlogAutoImports` cannot express), the fix is in `map/facts.ts`: stop and ask.

## Step 5: Everything else that lists frameworks

The `Framework` type, `--framework` parsing, detection, labels, docs links, telemetry allowlists and error messages derive from `DEFINITIONS`. These do not:

| # | File | Action |
|---|------|--------|
| 1 | `apps/docs/content/3.cli/2.map.md` | The `--framework` flag row and the frameworks bullet under "What it will not tell you" |
| 2 | `apps/docs/content/3.cli/0.overview.md`, `3.cli/9.observability-score.md`, `7.reference/6.agent-skills.md` | The supported-frameworks sentence in each |
| 3 | `skills/review-logging-patterns/SKILL.md` | Every supported-frameworks list: the CLI section heading and the `--framework` flag |
| 4 | `skills/review-logging-patterns/references/code-review.md`, `skills/build-audit-logs/SKILL.md`, `skills/analyze-logs/SKILL.md` | The same list in each |
| 5 | `scripts/cli-sandbox.mjs` | Add `{ name, fixture: '<id>-basic' }` to `APPS` so `pnpm cli:sandbox --smoke` runs every command against it. Add `init: false` when the definition has no `init` |
| 6 | `.changeset/<id>-map-adapter.md` | `"@evlog/cli": minor`, written for someone running `evlog map` on that framework |

These files list the frameworks `evlog map` scans. Pages under `apps/docs/content/4.integrate/` and `2.learn/` list the frameworks evlog integrates with at runtime: leave them. Read `apps/docs/AGENTS.md` before touching `apps/docs/`, and `.agents/skills/write-evlog-content/SKILL.md` before writing the docs lines or the changeset.

## Verification

```bash
pnpm --filter evlog run build            # the CLI typechecks against evlog's built types
pnpm --filter @evlog/cli run lint
pnpm --filter @evlog/cli run typecheck   # fails if FIXTURE_OF misses the framework
pnpm --filter @evlog/cli run test
pnpm cli:sandbox --smoke
```
