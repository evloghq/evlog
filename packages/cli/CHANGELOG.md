# @evlog/cli

## 1.0.0-beta.6

### Minor Changes

- [#1277](https://github.com/evloghq/evlog/pull/1277) [`52ded92`](https://github.com/evloghq/evlog/commit/52ded9208441cfee6030f7e5982edc90e3463a03) Thanks [@mastermakrela](https://github.com/mastermakrela)! - `evlog map` now scans SvelteKit apps: `+server` handlers, `load` functions, form actions, remote functions, pages and `hooks.server`, crediting handlers that log through `event.locals.log` or `useLogger()`.

- [#1426](https://github.com/evloghq/evlog/pull/1426) [`45a8ff4`](https://github.com/evloghq/evlog/commit/45a8ff4e4fc825325ac5f555f84181bb66ef74cb) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` scans Elysia apps. It reads routes registered with `app.get()`, `app.post()` and the other verb methods, route options after the handler included, and `app.route('METHOD', '/path', handler)`. A handler counts as instrumented when it uses `log` from the route context or `useLogger()` from `evlog/elysia`. A `prefix` on `new Elysia()` and `.group()` are not resolved, and `evlog init` does not wire Elysia yet.

- [#1441](https://github.com/evloghq/evlog/pull/1441) [`8ea53d8`](https://github.com/evloghq/evlog/commit/8ea53d8c7ff57e56f929168b9f1213b821f5d254) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds the `evlog/loglane` drain adapter (`createLoglaneDrain`, `sendToLoglane`, `sendBatchToLoglane`, `toLoglaneEvent`, `resolveLoglaneUrl`) to send wide events to [Loglane](https://loglane.dev), on Loglane Cloud or your own Cloudflare account. Set `LOGLANE_INGEST_TOKEN`, and `LOGLANE_INGEST_URL=https://events.<domain>` when you self-host. `evlog init` offers it as `--prod-drain loglane`.

  It replaces `evlog/polylane`, which is removed along with `--prod-drain polylane`. To move, import `createLoglaneDrain` from `evlog/loglane` instead of `createPolylaneDrain` from `evlog/polylane`, and replace `POLYLANE_TELEMETRY_TOKEN` with a Loglane ingest token in `LOGLANE_INGEST_TOKEN`.

### Patch Changes

- [#1277](https://github.com/evloghq/evlog/pull/1277) [`52ded92`](https://github.com/evloghq/evlog/commit/52ded9208441cfee6030f7e5982edc90e3463a03) Thanks [@mastermakrela](https://github.com/mastermakrela)! - `evlog map --all` lists a file that declares several entry points on a line of its own, with each entry point under it by method and path, so the file name and the method stay readable in an 80-column terminal.

- [#1277](https://github.com/evloghq/evlog/pull/1277) [`52ded92`](https://github.com/evloghq/evlog/commit/52ded9208441cfee6030f7e5982edc90e3463a03) Thanks [@mastermakrela](https://github.com/mastermakrela)! - `evlog map` now credits Express and Fastify handlers that destructure the request logger, as in `({ log }, res) => …` or `const { log } = req`.

- [#1277](https://github.com/evloghq/evlog/pull/1277) [`52ded92`](https://github.com/evloghq/evlog/commit/52ded9208441cfee6030f7e5982edc90e3463a03) Thanks [@mastermakrela](https://github.com/mastermakrela)! - `evlog map` no longer fails a Nuxt page without a `<script>` block as a file that did not parse; a template-only page now counts as a page that fetches nothing.

- [#1277](https://github.com/evloghq/evlog/pull/1277) [`52ded92`](https://github.com/evloghq/evlog/commit/52ded9208441cfee6030f7e5982edc90e3463a03) Thanks [@mastermakrela](https://github.com/mastermakrela)! - `evlog map` gives server actions (Next.js server actions, SvelteKit form actions and remote functions) a coverage row of their own, which counts the actions with gaps, instead of listing them under middleware and jobs as running without any logging.

- [#1441](https://github.com/evloghq/evlog/pull/1441) [`8ea53d8`](https://github.com/evloghq/evlog/commit/8ea53d8c7ff57e56f929168b9f1213b821f5d254) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` stops before writing anything in an app when the evlog installed there does not export a drain you picked, such as `evlog/loglane` on evlog 2.41.0. It exits 1 with `cli.INIT_DRAIN_NOT_IN_EVLOG` and asks you to update evlog first. Before, it wrote an import that could not be resolved.

- [#1463](https://github.com/evloghq/evlog/pull/1463) [`1213555`](https://github.com/evloghq/evlog/commit/1213555c42726ad3eb5837211236022e206bfd73) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` works on plain JavaScript apps built with Hono, Express or Fastify. It writes `evlog.config.js` and `evlog.js` (`.mjs` without `"type": "module"`) with imports Node can load, where it used to write TypeScript files that stopped `node server.js` with `ERR_MODULE_NOT_FOUND`. The registration step names your real app file instead of always `src/index.ts`, and uses `require` when your app does.

- [#1426](https://github.com/evloghq/evlog/pull/1426) [`45a8ff4`](https://github.com/evloghq/evlog/commit/45a8ff4e4fc825325ac5f555f84181bb66ef74cb) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map <file>` suggests a Next.js middleware as `export async function middleware()` and a server action as the function it exports, where it used to suggest a `POST` route handler for both. An entry point the scan cannot name a method for no longer gets an invented `POST`: a Next.js route file without a method export and a TanStack Start server function get the suggested statements without a wrapper. On TanStack Start, the suggested logger is `useRequest().context.log`, the one evlog's TanStack Start setup provides.

## 1.0.0-beta.5

### Minor Changes

- [#1276](https://github.com/evloghq/evlog/pull/1276) [`18a090c`](https://github.com/evloghq/evlog/commit/18a090cc0fd2326cf7e2a281d7c99b92c7a5b8d1) Thanks [@mastermakrela](https://github.com/mastermakrela)! - `evlog init` wires SvelteKit apps: it writes `src/hooks.server.ts`, or splices into the one you have where it can and prints the code to paste where it cannot, so evlog's `handle` runs first and its `handleError` records errors before yours runs and leaves the response to yours, both built from `evlog.config.ts`, types `event.locals.log` in `src/app.d.ts`, and offers the `vite` extra. The SvelteKit `evlog.config.ts` picks the local drain with `import.meta.env.DEV`, which type-checks without Node types and stays out of the production build, and a JavaScript project gets `src/hooks.server.js`.

- [#1384](https://github.com/evloghq/evlog/pull/1384) [`cd54a00`](https://github.com/evloghq/evlog/commit/cd54a0037f0f31b24d89e64f9677e81a363edaa2) Thanks [@HugoRCD](https://github.com/HugoRCD)! - CLI commands now report their state to the terminal tab with the Program Status Protocol (OSC 7501): `evlog map` its score, `evlog init` a question waiting on you, `evlog logs --follow` the failed events it has seen, `evlog logs --ask` its progress, and any command that fails its error. A terminal that does not read the sequences ignores them. Nothing is written when stderr is not a terminal, under `CI` or `TERM=dumb`, or with `--json` or `--format json`.

  When the terminal sets `OSC7577_TOKEN`, `evlog logs --follow` also reports the command that restarts it (OSC 7577), so a terminal that resumes programs brings the follow back after a restart. Ctrl-C or a failed follow clears it.

  The CLI now needs evlog 2.41.0 or later, which exports the status encoder from `evlog/toolkit`.

  New `evlog rex setup` adds four evlog actions to the Rex command palette (recent errors, follow, ask, map) and the rule that lets Rex resume `evlog logs --follow`. New `evlog rex panes` opens one `evlog logs --follow` pane per app below the current Rex terminal. See [Terminal status](https://www.evlog.dev/cli/terminal).

- [#1318](https://github.com/evloghq/evlog/pull/1318) [`777683b`](https://github.com/evloghq/evlog/commit/777683bef4b8fbf6d8b46adb5f728ed9900e79bf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add the `evlog/polylane` drain adapter for sending wide events directly to [Polylane Telemetry](https://polylane.com/) (`POST https://events.polylane.com/v1/<dataset>`), and register `polylane` as a `--prod-drain` destination in `evlog init`.

  Set `POLYLANE_TELEMETRY_TOKEN` (and optionally `POLYLANE_DATASET`, which defaults to `evlog`) and pass `createPolylaneDrain()` to your drain setup:

  ```ts
  import { defineEvlog } from "evlog";
  import { createPolylaneDrain } from "evlog/polylane";

  export default defineEvlog({
    service: "my-app",
    drain: createPolylaneDrain(),
  });
  ```

### Patch Changes

- [#1348](https://github.com/evloghq/evlog/pull/1348) [`0c37dde`](https://github.com/evloghq/evlog/commit/0c37dde2186ceaea23b02c9d49b04112858fe48e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fixes five real-world adoption rough edges and expands the agent guidance generated by `evlog agents`:

  - HTTP drains (`httpPost`) now default to `redirect: 'error'` so authorization headers are never forwarded across redirects (override via `redirect` on `HttpPostOptions`).
  - `evlog/next` `withEvlog()` now binds `noopLogger` and keeps structured `EvlogError` JSON serialization when `enabled: false`, so calling `useLogger()` never throws when logging is disabled.
  - `EvlogError#toString()` now checks `NO_COLOR`, `FORCE_COLOR`, and `process.stderr.isTTY` instead of emitting ANSI escape codes unconditionally on the server.
  - `evlog/elysia` now reads `responseValue.status` when a handler returns a `Response` object directly instead of falling back to `200`.
  - Widened optional `peerDependencies` floors (`next`, `react`, `@nuxt/kit`, `effect`, `hono`, `express`, `fastify`, `elysia`, `ai`, and others) so projects on recent minor releases do not get peer warnings or forced upgrades.
  - Updated the `evlog agents` `AGENTS.md` block to cover `log.fork()` for deferred work, `silent: true` vs `enabled: false` in tests, `audit.target.id` hygiene, and invoking the project-installed `evlog` binary.

- [#1267](https://github.com/evloghq/evlog/pull/1267) [`f01ac96`](https://github.com/evloghq/evlog/commit/f01ac962ac78740e76eb2680874f7dac2eed93c0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` and `evlog agents` no longer rewrite `AGENTS.md` on every run when the skills install fails. The evlog block now names the `review-logging-patterns` skill only once the skills are on disk: it is written without that line and gains it after a successful `npx skills add`. Before, each run wrote the line, the failed install took it out, and the next run put it back, so a repeated `init` reported `AGENTS.md` as patched.

- [#1350](https://github.com/evloghq/evlog/pull/1350) [`e7d33bd`](https://github.com/evloghq/evlog/commit/e7d33bd312171f88932c350d9ebc7112fc1089ab) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds dynamic logger resolution to `evlog/ai`, cleans up Next.js Server Action events, and addresses follow-up fixes from PR [#1348](https://github.com/evloghq/evlog/issues/1348):

  - `createAILogger`, `createAIMiddleware`, and `createEvlogIntegration` now accept a resolver function (`() => RequestLogger | undefined`) in addition to a fixed `RequestLogger`. Module-level singleton models and agents can pass `() => useLogger()` and each concurrent request receives an isolated AI accumulator keyed by its active logger.
  - `evlog/next` `withEvlog(handler, { operation, source })` now emits clean Server Action wide events (`source: 'server-action'`, optional `operation` inferred from the handler name or option) without phantom HTTP `method: 'UNKNOWN'`, `path: '/'`, or `status: 200` fields.
  - Preserves `set.status` overrides in `evlog/elysia` when a handler returns a status-200 `Response`, raises peer dependency minimums to verified compatible versions (`@tanstack/start-client-core` from `^1.120.0` to `^1.170.39`, `nitropack` from `^2.10.0` to `^2.13.6`, and `react-router` from `>=7.0.0` to `>=7.9.0`; consumers on older versions should upgrade those dependencies or remain on the previous evlog release), and tightens the `evlog agents` block for Workers and `evlog doctor`.

- [#1383](https://github.com/evloghq/evlog/pull/1383) [`87899d0`](https://github.com/evloghq/evlog/commit/87899d03932b117dfa634b1174d816e16334c0c6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `include` and `exclude` now add up across config layers instead of being replaced, like `redact.paths`, `redact.patterns` and `sampling.keep`. A Nitro or Nuxt module that passes `exclude: ['/health']` to evlog keeps the routes `evlog.config.ts` already excludes, and a config that extends a preset keeps the preset's routes. A config that relied on its `include` list replacing the preset's now logs the routes of both. `evlog config` credits each route to the file that adds it.

- [#1351](https://github.com/evloghq/evlog/pull/1351) [`9a37c01`](https://github.com/evloghq/evlog/commit/9a37c01896f4b878bb615fca504d42a9a11a06cf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs --follow` applies the same environment and time filters to new file entries as to the initial read.

  Prerelease builds of `evlog init` and `evlog agents` install skills from `https://v3.evlog.dev` by default. Stable builds keep using `https://www.evlog.dev`.

- [#1351](https://github.com/evloghq/evlog/pull/1351) [`9a37c01`](https://github.com/evloghq/evlog/commit/9a37c01896f4b878bb615fca504d42a9a11a06cf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` requires explicit evlog imports in standalone Nitro and checks `why` and `fix` on `createEvlogError()` calls. Nuxt still supports auto-imports. The rule set moves to version 4. Run `evlog map` on your unchanged base branch to regenerate an older baseline before comparing changes.

- [#1404](https://github.com/evloghq/evlog/pull/1404) [`27ab0eb`](https://github.com/evloghq/evlog/commit/27ab0eb4b71554278c481383ec0c87979cbfb633) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` now credits `log.set()` when `useLogger` reaches the handler under another name: `export const getRequestLogger = useLogger`, `export { useLogger as getRequestLogger }`, `useLogger: getRequestLogger` in the `createEvlog()` destructuring, or `import { useLogger as getRequestLogger }` in the route. The `context` check used to fail these routes with `no log.set() context accumulation`.

- [#1353](https://github.com/evloghq/evlog/pull/1353) [`29bd4fe`](https://github.com/evloghq/evlog/commit/29bd4fea331ce01a281afe74931f42cc4996611d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - - Restores `include`/`exclude` filtering (preserving `log.audit()` on filtered handlers), `routes` service overrides (`getServiceForPath`), and plugin `onRequestStart`/`onRequestFinish` lifecycle hooks for `evlog/next` handlers called without a `Request`.
  - Clarifies in `evlog agents` guidance that standalone Cloudflare Workers deferred loggers must record errors with `log.error(error)` and call `log.emit()` in `finally`.

- [#1314](https://github.com/evloghq/evlog/pull/1314) [`e827837`](https://github.com/evloghq/evlog/commit/e8278378826ba2c3971afc2a3aacda9e2f4e6daa) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Stop warning about a missing `POLYLANE_DATASET` during `evlog init --prod-drain polylane` when `POLYLANE_TELEMETRY_TOKEN` is already set. `createPolylaneDrain()` defaults the dataset to `evlog`, so setting `POLYLANE_TELEMETRY_TOKEN` (or `POLYLANE_API_KEY`) is sufficient.

## 1.0.0-beta.4

### Minor Changes

- [#1191](https://github.com/evloghq/evlog/pull/1191) [`302f974`](https://github.com/evloghq/evlog/commit/302f974686f934bebd3ce86232fcf6ffa2d1fae7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init --dry-run` prints a diff of every file the run would create or change, against the file as it is on disk: the framework config, the middleware module, `evlog.config.ts`, `.env.example`, the `AGENTS.md` block. When the run would install packages, it also prints the `package.json` change the install command makes, with each package at the tag it installs from. An interactive dry run shows one box per file. With `--json`, the diffs are in `preview`, one `{ file, kind, by?, diff }` entry per file.

- [#1190](https://github.com/evloghq/evlog/pull/1190) [`2531afe`](https://github.com/evloghq/evlog/commit/2531afe3ef563849bd9770932b5d734fc9ed7179) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` sets up eve agents. It detects an `eve` dependency at 1.0 or later next to `agent/`, or `agents/<name>/agent/` in an agent workspace. It installs `evlog` and `@evlog/eve` (`@beta` from a prerelease CLI), and writes `evlog.config.ts`, an `extensions/evlog.ts` mount (`export default evlog(config)`) and the `evlogTraces()` instrumentation in each agent.

  - An agent inside a Next.js, Nuxt or other supported app gets the app set up beside it from the same `evlog.config.ts`, an existing one included. The agent is its own service: its mount sets `<service>-agent`, and each member of an agent workspace `<service>-<name>`, such as `ops-support`. `--framework eve` or `--framework next` picks one.
  - Nothing the agent has is rewritten. A mount of `@evlog/eve` under any name, as a file or a directory, counts, and the report names its logs tool. A file of the same name that does something else is left alone with the lines to add.
  - The agent's `evlog__logs` tool is on and reads `.evlog/logs` locally. An interactive run asks; `--no-agent-logs` hides it.
  - In a linked Vercel project, an interactive run lists the team's connectors that can read runtime logs and asks which one the deployed agent reads through, or offers to create one. The choice is written to `evlog.config.ts` and attached the way `evlog setup vercel` does. `--yes` never contacts Vercel.
  - `init` prints the `engines` line when `engines.node`, `.nvmrc` or `.node-version` allows a Node older than 24, explains why an agent on eve before 1.0 is not set up, and points a web app whose `eveRoot` names another directory at it.

  `evlog setup eve` writes the instrumentation into every member of an agent workspace instead of creating a root `agent/`, which eve reads as a single-agent project. Its `--json` output is now `{ agents: [{ file, state }] }`, one entry per agent.

- [#1179](https://github.com/evloghq/evlog/pull/1179) [`e09968c`](https://github.com/evloghq/evlog/commit/e09968c963e2e2d8c81c575c1166ffb88b413aa7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` says what it read and how much of it. The report opens with the store and environments (`local files · development`, or the Vercel project), and `--json` adds `origin`, `window` and `coverage`. `coverage.complete` is `false` when the read was cut short, with the reasons, so an empty result is not taken for "nothing failed".

  - `evlog logs sessions` sums each AI session: first and last activity, wall-clock time next to processing time, turns by outcome (completed, recovered after a failed tool call, failed, cancelled), failed tool calls, model and tool calls, tokens with cache reads and writes, cost, the slowest turn and the latest failure. A total the events do not carry is left out, not printed as 0.
  - `--expect production` (or `files`, `vercel`, `preview`, `development`, comma-separated) refuses the read with `LOGS_SOURCE_MISMATCH` when the store or environment is another one.
  - `logs.source` in `evlog.config.ts` picks the default store; `--source` overrides it.
  - `evlog setup vercel --check` reports each stage without changing anything: link, OIDC, connector, attachment, token exchange, the log read itself, and traces. A token that exchanges but cannot read logs fails at the read stage.
  - `evlog setup eve` writes `agent/instrumentation/evlog.ts` for an eve agent, never over an existing file; `--check` only reports.
  - `evlog doctor` reports the CLI version and whether the project pins `@evlog/cli`.

- [#1154](https://github.com/evloghq/evlog/pull/1154) [`26a564c`](https://github.com/evloghq/evlog/commit/26a564c8ec7367ad5cd0262fe10d1b80b623acd5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs --source vercel` reads the linked Vercel project's runtime logs, where evlog prints one JSON line per event, with every view and filter. It reads through the Vercel API-key connector that `logs.vercel.connector` names in `evlog.config.ts`; with none configured it fails with `cli.LOGS_VERCEL_NO_CONNECTOR` and points at `npx evlog setup vercel`. The CLI authenticates with the project's OIDC token from your `vercel login`, so no token goes in an env var, and reads are pinned to the linked project.

  `npx evlog setup vercel` sets it up once: it links the project if needed, lists the team's API-key connectors and asks which one to use, or creates one under a name you give, attaches it to the project, and writes the choice to `evlog.config.ts`. An existing config only gains the setting when it names no connector, and setup prints the lines it added. Without a terminal, pass `--connector vercel/mcp`, or `--connector vercel/evlog --create` to create it; a run with neither stops and lists the team's connectors. `--json` reports the config file and what setup did to it as `config: { file, state }`.

- [#1196](https://github.com/evloghq/evlog/pull/1196) [`56ff897`](https://github.com/evloghq/evlog/commit/56ff897654ab12a2acbd23b85d2b4ad2c2947c4b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` scores eve agents. It lists the tools, schedules (TypeScript or Markdown) and channels of the agent in `agent/` or of each `agents/<name>/agent/` in a workspace, and the tools of each declared subagent, as the new `tool`, `schedule` and `channel` kinds. A mount of `@evlog/eve` in the agent's `extensions/` passes `wide-event` for every one of them, and `useLogger()` from `@evlog/eve/logger` in a tool counts for `context`, `audit` and the other logger checks. Schedules and channels are checked on `wide-event` only. A declared subagent and each workspace member need a mount of their own.

### Patch Changes

- [#1181](https://github.com/evloghq/evlog/pull/1181) [`e0794f7`](https://github.com/evloghq/evlog/commit/e0794f7860cd883316bb5eeda30ed41862cd290e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - - `evlog setup vercel` and `--check` read every page of `vercel connect list`, so a connector past the first 50 is found instead of reported missing.
  - `evlog logs sessions` reports the newest failure and the newest trace ids whatever order the events were read in. Each token count sums only the turns that reported it, with `turnsReporting`, and a turn that reported only a cost no longer adds zero tokens.
  - A read without `--until` stops at now, the end of the window it reports, so an event stamped ahead of the clock is left out. `--follow` is unchanged.

- [#1182](https://github.com/evloghq/evlog/pull/1182) [`6b4a41f`](https://github.com/evloghq/evlog/commit/6b4a41ff9f89e792c12768548773346b371cbba6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog setup vercel` attaches the connector to production and development only, not to preview. Before it attaches, it says that code deployed to those environments gets the authority of the key the connector stores. `--environment` picks the environments, such as `--environment production,preview,development`, and a name that is not an environment is refused before anything runs. A connector already attached keeps the environments it has.

  `--source vercel` refuses a project or team id that is not a plain id, and refuses an OIDC token issued for another team, as it already did for another project.

- [#1160](https://github.com/evloghq/evlog/pull/1160) [`f252449`](https://github.com/evloghq/evlog/commit/f25244958d324f348036d780b4f136ceed633fa5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - A complete request id selects only the events that carry it. `evlog logs wrun_1:turn_1` and the Eve logs tool's `trace` view used to match every id starting with it, so `turn_10` to `turn_19` crowded `turn_1` out of the results. A prefix still works when no event carries the id whole.

## 1.0.0-beta.3

### Minor Changes

- [#1102](https://github.com/evloghq/evlog/pull/1102) [`9ce28df`](https://github.com/evloghq/evlog/commit/9ce28df958b732335b85818995cb16de039543df) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map`, `evlog init` and `evlog doctor` recognise Effect 4 apps. `map` reads `HttpRouter.add` and `HttpRouter.route` registrations, credits `yield* EvlogLogger` and `yield* useLogger()` as the request logger, and treats `routerLayer()` as the per-request event. `init` writes `src/evlog.ts` with `initLoggerLayer` and `routerLayer` built from `evlog.config.ts`. An app that also uses Next.js, Hono or another framework keeps that framework, and an Effect 3 app (`@effect/platform`) is not detected. `--framework effect` forces it.

  The "Could not detect a supported framework" error now lists every framework `map` supports, Express and Fastify included.

- [#1130](https://github.com/evloghq/evlog/pull/1130) [`57e83ed`](https://github.com/evloghq/evlog/commit/57e83edb5b64dbddd18edc68dd6366b883678e17) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs --session <id>` shows one AI conversation: the events whose `gen_ai.conversation.id` matches, such as an eve session's turns. `evlog logs` also shows an event delivered twice under the same `idempotencyKey` once, so a retried drain write no longer appears as two events.

- [#1075](https://github.com/evloghq/evlog/pull/1075) [`8ee1a17`](https://github.com/evloghq/evlog/commit/8ee1a1741c9c4d758c91d368cebc7b497fe6a4e0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` now records what each entry point's wide event carries. Every route in `evlog.map.json` and in `--json` gains an `event` key with the dotted paths `log.set()` writes (`user.id`, `cart.items`) and the literal `action` of each `log.audit()` call. Comparing it between two scans shows which fields a change removes from your production logs. Routes that set nothing have no `event` key, and the existing keys are unchanged.

### Patch Changes

- [#1083](https://github.com/evloghq/evlog/pull/1083) [`9621ea4`](https://github.com/evloghq/evlog/commit/9621ea4483829640819c3621007cab5d41906c17) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog agents` and `evlog init` no longer delete or duplicate text in an `AGENTS.md` whose evlog markers are not one clean pair. A file that lost `<!-- evlog:end -->` got a second block on one run and lost the section below it on the next. Both commands now stop with `cli.AGENTS_MARKERS_UNPAIRED`, exit 1 and leave the file as it is. A marker quoted in a sentence or a code fence is read as text.

  `evlog init` also changes in four places:

  - A Nitro config that imports something else from `evlog/nitro` or `evlog/nitro/v3` gets `import evlog` along with `modules: [evlog()]`. It got the module entry with no import.
  - The seeded `errors.ts` and `audit.ts` parse when a service or a route starts with a digit (`_3dShopErrors`, `_2FA_PASSWORD_CREATED`) or a route holds a wildcard.
  - A failed `npx skills add` exits 1, and the `AGENTS.md` block no longer points at the skill that was not installed. `evlog agents` already did both.
  - A file that cannot be written stops the run with `cli.WRITE_FAILED`, which names the file and the ones written before it, under `--json` too. `evlog agents` does the same. Both printed a stack trace and left stdout empty.

- [#1128](https://github.com/evloghq/evlog/pull/1128) [`e1e33d0`](https://github.com/evloghq/evlog/commit/e1e33d033b852bb212f7658ae1733d2a4df42509) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Two fixes to `evlog init` and `evlog agents`.

  - On Windows, `evlog init --apps apps/web` sets up the app. Workspace app paths were built with backslashes there, so the forward-slash form was rejected as unknown, and the JSON `app` values and the per-app headings carried backslashes. They use forward slashes on every platform, and `--apps apps\web` still selects the app.
  - When `npx skills add` fails, the reported error is the last line it wrote before npm's update notice. Before, a failed first run could report `npm notice` as the error.

- [#1105](https://github.com/evloghq/evlog/pull/1105) [`2f94179`](https://github.com/evloghq/evlog/commit/2f94179c9ff842162910790b05ebc1b29cf3c898) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` exits 1 on an `evlog.config` it cannot read, like `evlog map` and `evlog config`. It exited 2, the code for a misused command. `evlog upgrade` and `--debug` are marked experimental in `--help` and the docs: the `upgrade` output and the debug case file may change in a 1.x release.

- [#1101](https://github.com/evloghq/evlog/pull/1101) [`84873d5`](https://github.com/evloghq/evlog/commit/84873d5c1b38d550ff7ef6213f93736b21338adc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The CLI says what is wrong with the environment it is started in, and its output behaves in a pipe.

  - On Node older than 22, every command stops with `@evlog/cli needs Node.js 22.0.0 or later, and this is Node.js 20.20.2` and exit code 1. Before, `evlog map` failed there with a syntax error about `globSync`, while `doctor`, `logs` and `--version` still ran on a Node the package does not support. `evlog doctor` no longer has a failing `node` check or a `cli.NODE_TOO_OLD` finding, since it never starts there.
  - Next to an evlog older than the peer range, or with none installed, every command stops with the version it needs, the version and path it found, and exit code 1. Before, Node reported a missing export as a syntax error.
  - A `package.json` that does not parse in the working directory no longer stops the launcher with `ERR_INVALID_PACKAGE_CONFIG`.
  - `--help` prints to stdout, so `evlog --help | grep map` works. Usage shown with a usage error stays on stderr. Flags are listed the way they are typed (`--min-score`, `-f, --follow`), and positional arguments have their own section.
  - Colour follows the stream the report is written to: `evlog doctor 2> report.txt` writes plain text from a terminal. `FORCE_COLOR=0` and `TERM=dumb` turn colour off, and the header rule uses 24-bit colour only where the terminal supports it.
  - A reader that closes the pipe early, as in `evlog logs --json | head`, ends the run quietly instead of with an unhandled `EPIPE` error.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Every command now stops on a flag it does not declare, and on a value flag passed with no value, with exit code 2. `evlog map --min-scor 90` used to run with no gate and exit 0, and `evlog init --dryrun` wrote files. A flag written before the command name is checked too: `evlog --dry-run init` used to run `init` for real. A script that carries a mistyped flag today starts failing: fix the spelling.

  The other usage errors exit 2 as well, as the README documents: an unknown command, an invalid `--min-score`, `--framework`, `--format` or `--limit`, and `evlog map <entry>` for an entry point that does not exist. An empty `--min-score`, which is what an unset shell variable expands to, is one of them. A bare `--baseline` no longer takes the flag after it as its value: `evlog map --baseline --min-score 80` and `evlog map --baseline --cwd apps/web` read both flags. A `map` error is printed as JSON under `--format json`, as it already was under `--json`.

- [#1085](https://github.com/evloghq/evlog/pull/1085) [`03b63a8`](https://github.com/evloghq/evlog/commit/03b63a85d8568c2c01b761ced3c92a111812083e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` reads a log of any size without its memory growing with it. Every view held each matching event until the end of the run: an 800 MB log took 1.2 GB with `--limit 1`. A view now keeps only the `--limit` events it shows, and `stats` keeps one duration per event for the percentiles. The output of every view is unchanged.

- [#1083](https://github.com/evloghq/evlog/pull/1083) [`9621ea4`](https://github.com/evloghq/evlog/commit/9621ea4483829640819c3621007cab5d41906c17) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` applies every `--where` when the flag is repeated. Only the last clause applied, so `--where path=/a --where n=5` returned events on any path. An empty `--where`, which is what an unset shell variable expands to, is now a usage error with exit 2.

  An event whose `duration`, `level` or `service` is not text no longer crashes every view, `--json` included.

  A `--where` value is a number only when it spells one exactly. `zip=123` no longer matches `"00123"`, a 19-digit id no longer matches its neighbours, and `amount>5000` no longer matches a field that holds text such as `"n/a"`. Write the value as the field holds it: `zip=00123`.

- [#1113](https://github.com/evloghq/evlog/pull/1113) [`6011cd1`](https://github.com/evloghq/evlog/commit/6011cd181f42c70775f4e02faa648f74a77b75b7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` scores each entry point on its own handler instead of on the whole file.

  - In a file that declares several entry points (Express, Hono and Fastify routes, the methods of a Next.js `route.ts`, server actions, TanStack Start methods), one instrumented handler used to pass every other one in the file, and each route listed the same `event.fields`. Each entry point is now read from its handler and the functions, classes and constants of the same file it names. An import such as `stripe` marks only the handlers that use it as sensitive.
  - `request.log.info()` in a Fastify app that never registers evlog's plugin no longer passes `wide-event`: that is Fastify's own logger. `req.log` and `request.log` count when the app registers evlog's middleware, or when the call is `set`, `audit` or `fork`. `request.evlog` is recognised.
  - `c.get('log').set()` called without binding the logger first is credited in Hono.
  - `evlog map --all` names each row of a shared file by its route (`index.ts · GET /health`). `evlog map <file>` lists the other entry points of the file, and `evlog map "POST /orders"` inspects one by method and path.

  Scores drop in files where an instrumented route was covering for the others, so the rule-set version moves to 3. `--baseline` against a map written by an earlier CLI exits 2 with the version mismatch: run `evlog map` once and commit the new `evlog.map.json`.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` no longer scores a tree it only partly read.

  - A file with a syntax error, or one the scan cannot read, used to lose its routes, which raised the score. The report now warns `<file> failed to parse` and counts the file as one failing entry point. With `--min-score`, `map.minScore` or `--baseline`, the run stops with `cli.MAP_PARSE_FAILED`, exits 1, and leaves `evlog.map.json` as it was. List the file under `map.ignore` when it is not app code.
  - Directories named `build`, `dist` and `coverage` are skipped at the project root only, so `server/api/build/index.get.ts` is scanned.
  - Two entry points with the same method and path, such as `get('/')` in two routers, get distinct ids. `--baseline` reported regressions on an unchanged tree when they shared one. The id of every other entry point is unchanged, so a committed map stays comparable, and an entry point is still compared with itself when a second one with its method and path appears or goes. If it also moved to another file in that change, it is compared with the entry point that has its method and path and lost the most checks, then the lowest-scoring one.
  - `.js`, `.mjs` and `.cjs` files are parsed with JSX, so a Next.js `page.js` is checked instead of reported as `n/a`.

  The first and the last of these can change a verdict on code you did not touch, so the rule-set version moves to 2. `--baseline` against a map written by an earlier CLI exits 2 with the version mismatch: run `evlog map` once and commit the new `evlog.map.json`.

- [#1125](https://github.com/evloghq/evlog/pull/1125) [`4b2f220`](https://github.com/evloghq/evlog/commit/4b2f220d2736918ea255f31c1c46949232558b61) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog telemetry status --help` (and the other `telemetry` subcommands) now shows the CLI version in the header and the full `evlog telemetry status` command in `USAGE`, like every other command.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - New `telemetry.fail(code?)` for a command that handles its own failure: it prints the error, sets an exit code and returns, so the run used to be recorded as `outcome: "success"`. Call it where the error is handled and the event carries `outcome: "error"` with `code` as its `errorCode`.

  The evlog CLI calls it for every error it reports, so `evlog logs` with no log directory, `evlog config` on an invalid file and a mistyped flag are sent as errors with their `cli.*` code. A failed `--min-score` or `--baseline` gate stays a successful run with `mapGateFailed: true`.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Telemetry now does what its docs say.

  - The run that opts out is no longer queued: `telemetry disable`, or `disableTelemetry()` called inside a run, used to purge the outbox and then write its own event to it. `disableTelemetry()` turns off every handle created for the tool, and a `flush()` already sending stops at the batch in flight.
  - `EVLOG_TELEMETRY_DEBUG=1` prints each run's event as the run ends and makes no request. The event is not queued either. It used to print at the next flush, and that flush sent the events.
  - An endpoint that never answers no longer keeps the process alive for ten seconds. The drain closes its connection at the 400 ms timeout. It no longer follows redirects, so `endpoint` has to be the final URL.
  - `DO_NOT_TRACK=true`, `yes` and `on` opt out like `1`, and `EVLOG_TELEMETRY=false`, `no` and `off` like `0`.
  - `withTelemetry()` records only the flags a command declares. An undeclared flag used to be sent by name, and a positional as `<set>`.
  - New `bin` option: the command people type, when it is not `name`. The first-run notice prints `<bin> telemetry disable`, so the evlog CLI's notice now says `evlog telemetry disable`, not `evlog-cli telemetry disable`.
  - `evlog telemetry status` lists the allowlisted `init*`, `map*` and `logs*` values. The fields `evlog logs` records are documented.

- Updated dependencies [[`777e3bb`](https://github.com/evloghq/evlog/commit/777e3bbfb9f9433ee539393d6bf0f37300ef8ff7), [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035), [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035)]:
  - @evlog/telemetry@1.0.0-beta.1

## 1.0.0-beta.2

### Patch Changes

- [#996](https://github.com/evloghq/evlog/pull/996) [`df6c5a1`](https://github.com/evloghq/evlog/commit/df6c5a1f1db9eb10ddb8e8c3c1b692c68de26c2a) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog config` lists `apiKeys`, `privateKey` and `urlPassword` among the default redaction built-ins, as evlog 3 runs them by default.

- [#993](https://github.com/evloghq/evlog/pull/993) [`06b7277`](https://github.com/evloghq/evlog/commit/06b72774ac38bd22e84f9262dd5da55372a60355) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Escape control characters in `evlog logs` output. Before, a logged value such as a request path containing `\r\x1b[2K` was printed to the terminal as is, so it could erase the line it was on and print a fake log line in its place. The one-line view, the full view of one event, its `FIELDS` block and the `stats` table now print control characters as `\r`, `\n` and `\u001b`, the way evlog's pretty output does since its last patch. Tabs are kept. `--json` output is unchanged.

- [#993](https://github.com/evloghq/evlog/pull/993) [`06b7277`](https://github.com/evloghq/evlog/commit/06b72774ac38bd22e84f9262dd5da55372a60355) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` now reads a Vue route file whose `<script>` block closes with `</script >` or another closing tag that has whitespace before `>`. Before, it found no script in that file and skipped it.

## 1.0.0-beta.1

### Minor Changes

- [#936](https://github.com/evloghq/evlog/pull/936) [`bf38917`](https://github.com/evloghq/evlog/commit/bf38917caa720cfbf8328024aeec04004f288237) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` writes the Nitro import for the evlog major installed in the project. On evlog 3 it imports `evlog/nitro` for Nitro 3 and `evlog/nitro/v2` for nitropack, and on evlog 2 it keeps `evlog/nitro/v3` and `evlog/nitro`. The TanStack Start error middleware snippet follows the same rule. `evlog config` reads the module options from any of the three subpaths.

  When the project has no evlog yet, a prerelease of the CLI installs `evlog@beta` and a release installs `evlog`, so the import paths it writes match the evlog it installs.

- [#870](https://github.com/evloghq/evlog/pull/870) [`df39d50`](https://github.com/evloghq/evlog/commit/df39d50d9d576f4e36bd91d881b22c57d9d83f47) Thanks [@evlogai](https://github.com/apps/evlogai)! - Add `evlog upgrade`, which migrates a project to evlog 3. It reads the evlog range in `package.json` and runs every migration above it.

  ```bash
  npx @evlog/cli@latest upgrade          # show each fix and what needs a person, change nothing
  npx @evlog/cli@latest upgrade --write  # apply the fixes and move evlog to ^3 in package.json
  ```

  This release rewrites two things:

  - The Nitro imports: `evlog/nitro` becomes `evlog/nitro/v2` and `evlog/nitro/v3` becomes `evlog/nitro`, including `import()`, `require.resolve()` and `import.meta.resolve()`.
  - `evlog/browser` becomes `evlog/http`, with `createBrowserDrain`, `createBrowserLogDrain`, `BrowserDrainConfig` and `BrowserLogDrainOptions` renamed to their `Http` names wherever the file uses them.

  Code that cannot be rewritten safely is reported with its file, line and a link to the migration guide: a dynamic import of a module whose exports were renamed, an `export *` from it, or the module named in a plain string. The dry run exits 1 while anything is left, and `--write` exits 1 while reported findings remain. `--write` refuses to run on uncommitted git changes unless you pass `--force`. `--json` prints the report with a `schemaVersion`.

  Running it again after `--write` does nothing, because `package.json` already says evlog 3.

- [#953](https://github.com/evloghq/evlog/pull/953) [`c1d76de`](https://github.com/evloghq/evlog/commit/c1d76deb121190d0506664119a2ddff49c7fbded) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog upgrade` renames the removed credential options to `apiKey`: `token` on the Axiom drain and `sourceToken` on the Better Stack drain, in drain calls and in `evlog.axiom` of a Nuxt config. It reports an options object that sets both names, options built elsewhere, and the old `AXIOM_TOKEN`, `NUXT_AXIOM_TOKEN`, `BETTER_STACK_SOURCE_TOKEN` and `NUXT_BETTER_STACK_SOURCE_TOKEN` environment variables.

- [#954](https://github.com/evloghq/evlog/pull/954) [`ffa40ae`](https://github.com/evloghq/evlog/commit/ffa40ae5aae971ee877f8554015c98e2ab7fca5f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog upgrade` moves `createLoggerStorage` imports and re-exports from `evlog/toolkit` to `evlog/toolkit/storage`. The other names in the statement stay on `evlog/toolkit`, and the moved name joins an existing `evlog/toolkit/storage` import when the file has one. It reports `export *` from `evlog/toolkit`, which no longer includes `createLoggerStorage`, and namespace, `import()` or `require()` reads of it.

- [#953](https://github.com/evloghq/evlog/pull/953) [`c1d76de`](https://github.com/evloghq/evlog/commit/c1d76deb121190d0506664119a2ddff49c7fbded) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog upgrade` rewrites `createPostHogEventsDrain(options)` to `createPostHogDrain({ mode: 'events', ...options })` and `PostHogEventsConfig` to `PostHogConfig`. It reports the function passed as a value, re-exported, or called with spread arguments, and leaves that binding as it was.

### Patch Changes

- [#920](https://github.com/evloghq/evlog/pull/920) [`4324afd`](https://github.com/evloghq/evlog/commit/4324afd7507a14d614a2e6ee4de0a49d966d0dd5) Thanks [@evlogai](https://github.com/apps/evlogai)! - `@evlog/cli` now installs next to evlog 2.31 and later as well as 3.0 betas. Before, `npm i -D @evlog/cli@beta` in a project still on evlog 2.x failed with `ERESOLVE`, because the peer range only allowed 3.0 betas. The minimum is 2.31.0, the first 2.x release the CLI has been built against.

## 1.0.0-beta.0

### Patch Changes

- [#860](https://github.com/evloghq/evlog/pull/860) [`0baa9e8`](https://github.com/evloghq/evlog/commit/0baa9e8d009e8216ea7d935eec7aca36983c8a21) Thanks [@evlogai](https://github.com/apps/evlogai)! - The published packages no longer ship `.map` files. They pointed to `src/`, which is not part of the package, so they only added to the install size. `evlog` drops from 330 files (about 2.0 MB unpacked) to 178 files (about 865 KB). No runtime or API change.

- Updated dependencies [[`24ca3e3`](https://github.com/evloghq/evlog/commit/24ca3e3c1fde0e16582abc125019f8995d0a48e4), [`32ded2c`](https://github.com/evloghq/evlog/commit/32ded2cb572f8184f24a938539eff30f24a1d455), [`a0187db`](https://github.com/evloghq/evlog/commit/a0187db7a500e5a51bcaa98e5f32ca1fe6df42e5), [`0baa9e8`](https://github.com/evloghq/evlog/commit/0baa9e8d009e8216ea7d935eec7aca36983c8a21)]:
  - evlog@3.0.0-beta.0
  - @evlog/telemetry@1.0.0-beta.0

## 0.13.0

### Minor Changes

- [#1172](https://github.com/evloghq/evlog/pull/1172) [`d1e83ac`](https://github.com/evloghq/evlog/commit/d1e83ac71c0c22768841a1a525c6802d938de768) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs --ask "<question>"` ranks the selected events by a yes/no question a decision model answers, for what no `--where` can express: `evlog logs --path /api/checkout --ask 'The customer tried to pay but did not end up with a confirmed order'`. Filters run first, so the model sees at most `--limit` events. Each event is cut down before it is sent (strings to 256 characters, arrays to 10 items, stacks to 3 lines), events that differ only in timestamps, request ids, idempotency keys, trace, span and parent span ids and a few milliseconds share one call, and `--dry-run` prints the calls and input tokens a run would take without sending anything. It needs `@evlog/signals` 0.2.0 or later and `ai` 7 from 7.0.130 (`>=7.0.130 <8`) in the project, now optional peer dependencies of `@evlog/cli`, and a model key such as `AI_GATEWAY_API_KEY`. `--model <gateway id>` picks the decision model; without it `--ask` uses the `@evlog/signals` default. A failed call stops the run with the reason; `--json` carries `answers` as `{ probability, event }`.

## 0.12.0

### Minor Changes

- [#1075](https://github.com/evloghq/evlog/pull/1075) [`8ee1a17`](https://github.com/evloghq/evlog/commit/8ee1a1741c9c4d758c91d368cebc7b497fe6a4e0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` now records what each entry point's wide event carries. Every route in `evlog.map.json` and in `--json` gains an `event` key with the dotted paths `log.set()` writes (`user.id`, `cart.items`) and the literal `action` of each `log.audit()` call. Comparing it between two scans shows which fields a change removes from your production logs. Routes that set nothing have no `event` key, and the existing keys are unchanged.

### Patch Changes

- [#1083](https://github.com/evloghq/evlog/pull/1083) [`9621ea4`](https://github.com/evloghq/evlog/commit/9621ea4483829640819c3621007cab5d41906c17) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog agents` and `evlog init` no longer delete or duplicate text in an `AGENTS.md` whose evlog markers are not one clean pair. A file that lost `<!-- evlog:end -->` got a second block on one run and lost the section below it on the next. Both commands now stop with `cli.AGENTS_MARKERS_UNPAIRED`, exit 1 and leave the file as it is. A marker quoted in a sentence or a code fence is read as text.

  `evlog init` also changes in four places:

  - A Nitro config that imports something else from `evlog/nitro` or `evlog/nitro/v3` gets `import evlog` along with `modules: [evlog()]`. It got the module entry with no import.
  - The seeded `errors.ts` and `audit.ts` parse when a service or a route starts with a digit (`_3dShopErrors`, `_2FA_PASSWORD_CREATED`) or a route holds a wildcard.
  - A failed `npx skills add` exits 1, and the `AGENTS.md` block no longer points at the skill that was not installed. `evlog agents` already did both.
  - A file that cannot be written stops the run with `cli.WRITE_FAILED`, which names the file and the ones written before it, under `--json` too. `evlog agents` does the same. Both printed a stack trace and left stdout empty.

- [#1128](https://github.com/evloghq/evlog/pull/1128) [`e1e33d0`](https://github.com/evloghq/evlog/commit/e1e33d033b852bb212f7658ae1733d2a4df42509) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Two fixes to `evlog init` and `evlog agents`.

  - On Windows, `evlog init --apps apps/web` sets up the app. Workspace app paths were built with backslashes there, so the forward-slash form was rejected as unknown, and the JSON `app` values and the per-app headings carried backslashes. They use forward slashes on every platform, and `--apps apps\web` still selects the app.
  - When `npx skills add` fails, the reported error is the last line it wrote before npm's update notice. Before, a failed first run could report `npm notice` as the error.

- [#1101](https://github.com/evloghq/evlog/pull/1101) [`84873d5`](https://github.com/evloghq/evlog/commit/84873d5c1b38d550ff7ef6213f93736b21338adc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The CLI says what is wrong with the environment it is started in, and its output behaves in a pipe.

  - On Node older than 22, every command stops with `@evlog/cli needs Node.js 22.0.0 or later, and this is Node.js 20.20.2` and exit code 1. Before, `evlog map` failed there with a syntax error about `globSync`, while `doctor`, `logs` and `--version` still ran on a Node the package does not support. `evlog doctor` no longer has a failing `node` check or a `cli.NODE_TOO_OLD` finding, since it never starts there.
  - Next to an evlog older than the peer range, or with none installed, every command stops with the version it needs, the version and path it found, and exit code 1. Before, Node reported a missing export as a syntax error.
  - A `package.json` that does not parse in the working directory no longer stops the launcher with `ERR_INVALID_PACKAGE_CONFIG`.
  - `--help` prints to stdout, so `evlog --help | grep map` works. Usage shown with a usage error stays on stderr. Flags are listed the way they are typed (`--min-score`, `-f, --follow`), and positional arguments have their own section.
  - Colour follows the stream the report is written to: `evlog doctor 2> report.txt` writes plain text from a terminal. `FORCE_COLOR=0` and `TERM=dumb` turn colour off, and the header rule uses 24-bit colour only where the terminal supports it.
  - A reader that closes the pipe early, as in `evlog logs --json | head`, ends the run quietly instead of with an unhandled `EPIPE` error.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Every command now stops on a flag it does not declare, and on a value flag passed with no value, with exit code 2. `evlog map --min-scor 90` used to run with no gate and exit 0, and `evlog init --dryrun` wrote files. A flag written before the command name is checked too: `evlog --dry-run init` used to run `init` for real. A script that carries a mistyped flag today starts failing: fix the spelling.

  The other usage errors exit 2 as well, as the README documents: an unknown command, an invalid `--min-score`, `--framework`, `--format` or `--limit`, and `evlog map <entry>` for an entry point that does not exist. An empty `--min-score`, which is what an unset shell variable expands to, is one of them. A bare `--baseline` no longer takes the flag after it as its value: `evlog map --baseline --min-score 80` and `evlog map --baseline --cwd apps/web` read both flags. A `map` error is printed as JSON under `--format json`, as it already was under `--json`.

- [#1085](https://github.com/evloghq/evlog/pull/1085) [`03b63a8`](https://github.com/evloghq/evlog/commit/03b63a85d8568c2c01b761ced3c92a111812083e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` reads a log of any size without its memory growing with it. Every view held each matching event until the end of the run: an 800 MB log took 1.2 GB with `--limit 1`. A view now keeps only the `--limit` events it shows, and `stats` keeps one duration per event for the percentiles. The output of every view is unchanged.

- [#1083](https://github.com/evloghq/evlog/pull/1083) [`9621ea4`](https://github.com/evloghq/evlog/commit/9621ea4483829640819c3621007cab5d41906c17) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` applies every `--where` when the flag is repeated. Only the last clause applied, so `--where path=/a --where n=5` returned events on any path. An empty `--where`, which is what an unset shell variable expands to, is now a usage error with exit 2.

  An event whose `duration`, `level` or `service` is not text no longer crashes every view, `--json` included.

  A `--where` value is a number only when it spells one exactly. `zip=123` no longer matches `"00123"`, a 19-digit id no longer matches its neighbours, and `amount>5000` no longer matches a field that holds text such as `"n/a"`. Write the value as the field holds it: `zip=00123`.

- [#1113](https://github.com/evloghq/evlog/pull/1113) [`6011cd1`](https://github.com/evloghq/evlog/commit/6011cd181f42c70775f4e02faa648f74a77b75b7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` scores each entry point on its own handler instead of on the whole file.

  - In a file that declares several entry points (Express, Hono and Fastify routes, the methods of a Next.js `route.ts`, server actions, TanStack Start methods), one instrumented handler used to pass every other one in the file, and each route listed the same `event.fields`. Each entry point is now read from its handler and the functions, classes and constants of the same file it names. An import such as `stripe` marks only the handlers that use it as sensitive.
  - `request.log.info()` in a Fastify app that never registers evlog's plugin no longer passes `wide-event`: that is Fastify's own logger. `req.log` and `request.log` count when the app registers evlog's middleware, or when the call is `set`, `audit` or `fork`. `request.evlog` is recognised.
  - `c.get('log').set()` called without binding the logger first is credited in Hono.
  - `evlog map --all` names each row of a shared file by its route (`index.ts · GET /health`). `evlog map <file>` lists the other entry points of the file, and `evlog map "POST /orders"` inspects one by method and path.

  Scores drop in files where an instrumented route was covering for the others, so the rule-set version moves to 3. `--baseline` against a map written by an earlier CLI exits 2 with the version mismatch: run `evlog map` once and commit the new `evlog.map.json`.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` no longer scores a tree it only partly read.

  - A file with a syntax error, or one the scan cannot read, used to lose its routes, which raised the score. The report now warns `<file> failed to parse` and counts the file as one failing entry point. With `--min-score`, `map.minScore` or `--baseline`, the run stops with `cli.MAP_PARSE_FAILED`, exits 1, and leaves `evlog.map.json` as it was. List the file under `map.ignore` when it is not app code.
  - Directories named `build`, `dist` and `coverage` are skipped at the project root only, so `server/api/build/index.get.ts` is scanned.
  - Two entry points with the same method and path, such as `get('/')` in two routers, get distinct ids. `--baseline` reported regressions on an unchanged tree when they shared one. The id of every other entry point is unchanged, so a committed map stays comparable, and an entry point is still compared with itself when a second one with its method and path appears or goes. If it also moved to another file in that change, it is compared with the entry point that has its method and path and lost the most checks, then the lowest-scoring one.
  - `.js`, `.mjs` and `.cjs` files are parsed with JSX, so a Next.js `page.js` is checked instead of reported as `n/a`.

  The first and the last of these can change a verdict on code you did not touch, so the rule-set version moves to 2. `--baseline` against a map written by an earlier CLI exits 2 with the version mismatch: run `evlog map` once and commit the new `evlog.map.json`.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - New `telemetry.fail(code?)` for a command that handles its own failure: it prints the error, sets an exit code and returns, so the run used to be recorded as `outcome: "success"`. Call it where the error is handled and the event carries `outcome: "error"` with `code` as its `errorCode`.

  The evlog CLI calls it for every error it reports, so `evlog logs` with no log directory, `evlog config` on an invalid file and a mistyped flag are sent as errors with their `cli.*` code. A failed `--min-score` or `--baseline` gate stays a successful run with `mapGateFailed: true`.

- [#1059](https://github.com/evloghq/evlog/pull/1059) [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Telemetry now does what its docs say.

  - The run that opts out is no longer queued: `telemetry disable`, or `disableTelemetry()` called inside a run, used to purge the outbox and then write its own event to it. `disableTelemetry()` turns off every handle created for the tool, and a `flush()` already sending stops at the batch in flight.
  - `EVLOG_TELEMETRY_DEBUG=1` prints each run's event as the run ends and makes no request. The event is not queued either. It used to print at the next flush, and that flush sent the events.
  - An endpoint that never answers no longer keeps the process alive for ten seconds. The drain closes its connection at the 400 ms timeout. It no longer follows redirects, so `endpoint` has to be the final URL.
  - `DO_NOT_TRACK=true`, `yes` and `on` opt out like `1`, and `EVLOG_TELEMETRY=false`, `no` and `off` like `0`.
  - `withTelemetry()` records only the flags a command declares. An undeclared flag used to be sent by name, and a positional as `<set>`.
  - New `bin` option: the command people type, when it is not `name`. The first-run notice prints `<bin> telemetry disable`, so the evlog CLI's notice now says `evlog telemetry disable`, not `evlog-cli telemetry disable`.
  - `evlog telemetry status` lists the allowlisted `init*`, `map*` and `logs*` values. The fields `evlog logs` records are documented.

- Updated dependencies [[`777e3bb`](https://github.com/evloghq/evlog/commit/777e3bbfb9f9433ee539393d6bf0f37300ef8ff7), [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035), [`4466f57`](https://github.com/evloghq/evlog/commit/4466f5732a8ae75e005b0e4a7d5793b32ed22035)]:
  - @evlog/telemetry@0.4.0

## 0.11.2

### Patch Changes

- [#990](https://github.com/evloghq/evlog/pull/990) [`b4c170f`](https://github.com/evloghq/evlog/commit/b4c170fb0ae178ab1e5bb63369d365882877c61e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Escape control characters in `evlog logs` output. Before, a logged value such as a request path containing `\r\x1b[2K` was printed to the terminal as is, so it could erase the line it was on and print a fake log line in its place. The one-line view, the full view of one event, its `FIELDS` block and the `stats` table now print control characters as `\r`, `\n` and `\u001b`, the way evlog's pretty output does since its last patch. Tabs are kept. `--json` output is unchanged.

- [#992](https://github.com/evloghq/evlog/pull/992) [`6f6e9db`](https://github.com/evloghq/evlog/commit/6f6e9dba09776f7491d5330aa1371a820b426dc6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` now reads a Vue route file whose `<script>` block closes with `</script >` or another closing tag that has whitespace before `>`. Before, it found no script in that file and skipped it.

## 0.11.1

### Patch Changes

- [#945](https://github.com/evloghq/evlog/pull/945) [`17b0411`](https://github.com/evloghq/evlog/commit/17b04119f4a162f5103512eaa90dc03dfb1cc117) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog init` now writes `evlog.config.ts` with `process.env.NODE_ENV` in place of `import.meta.dev` for Nuxt, Nitro and TanStack Start, the same condition Next, Hono, Express and Fastify already used. The generated file no longer reports `Property 'dev' does not exist on type 'ImportMeta'` in a fresh Nuxt project before `nuxi prepare` has run. The production drain is still selected in a Nuxt production build, because Nitro inlines `NODE_ENV` there. Existing `evlog.config.ts` files are not rewritten; change the condition by hand to pick this up.

- [#949](https://github.com/evloghq/evlog/pull/949) [`20aaa2c`](https://github.com/evloghq/evlog/commit/20aaa2c271721e195c13d083ee0ee92d030bd9a2) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog logs` and the NuxtHub log viewer now show the HTTP status of an error from `error.status`, falling back to `error.statusCode` for files written before v3. Before, a v3 error event rendered no status, and a 2.x error created with only `status` (for example a plain h3 error) rendered none either.

## 0.11.0

### Minor Changes

- [#882](https://github.com/evloghq/evlog/pull/882) [`cf3a43b`](https://github.com/evloghq/evlog/commit/cf3a43b4222caaff9012c5d8daae30d3c294a23e) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog init` offers Grafana Loki and ClickHouse as production destinations. Choosing one wires `createLokiDrain()` from `evlog/loki` or `createClickHouseDrain()` from `evlog/clickhouse`, and asks for `LOKI_ENDPOINT` or `CLICKHOUSE_ENDPOINT`.

- [#881](https://github.com/evloghq/evlog/pull/881) [`68d709a`](https://github.com/evloghq/evlog/commit/68d709a4b88870f91444ea9ea647b154838dad2e) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog init` offers Sazabi as a production destination. Choosing it wires `createSazabiDrain()` from `evlog/sazabi` and asks for `SAZABI_INTAKE_URL`, the intake URL of an OpenTelemetry log stream in Sazabi.

### Patch Changes

- [#887](https://github.com/evloghq/evlog/pull/887) [`71b2d77`](https://github.com/evloghq/evlog/commit/71b2d7762411c613c6c39aef047d2691d88ee38d) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog doctor` and `evlog init` now recognise an app that reaches evlog only through a wrapper package, such as a shared `@acme/logger` that calls `createEvlog`, the same way `evlog map` already does. `doctor` reports evlog as reached through that package (for example "evlog via `@acme/logger`") instead of "not found in this project", drops the `pnpm add evlog` hint, and no longer warns that the framework still needs evlog. `init` stops in that case and says evlog is already wired through the wrapper, rather than offering to install evlog and scaffold a second setup next to it. `doctor --json` reports the same result.

- [#869](https://github.com/evloghq/evlog/pull/869) [`99189f3`](https://github.com/evloghq/evlog/commit/99189f3123fd7ad66f8621cc4fbbf2826cdf950c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` recognises evlog helpers imported from a package that wraps evlog, such as a shared `@acme/logger` that calls `createEvlog` in a workspace. A dependency counts when it declares `evlog` and forwards evlog's exports from one of its `exports` entries, whether as source or as built output. Handlers that import `useLogger` or `withEvlog` from it are no longer reported as dark events, and an app that reaches evlog only through that package counts as having evlog installed. In a `"use server"` file, an export built by a call, such as `export const checkout = withEvlog(async () => …)`, is now listed as a server action.

- [#895](https://github.com/evloghq/evlog/pull/895) [`6203a07`](https://github.com/evloghq/evlog/commit/6203a076bf209118528ae2f562b75bbd73f5fa03) Thanks [@evlogai](https://github.com/apps/evlogai)! - The published packages no longer ship `.map` files. They pointed to `src/`, which is not part of the package, so they only added to the install size. `evlog` drops from 340 files (about 2.09 MB unpacked) to 183 files (about 905 KB). No runtime or API change.

- Updated dependencies [[`6203a07`](https://github.com/evloghq/evlog/commit/6203a076bf209118528ae2f562b75bbd73f5fa03)]:
  - @evlog/telemetry@0.3.5

## 0.10.0

### Minor Changes

- [#807](https://github.com/evloghq/evlog/pull/807) [`7e6282a`](https://github.com/evloghq/evlog/commit/7e6282ad8ad43d440285930b63c6c2ff635282ef) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog config` reads the options passed to the evlog module in `nuxt.config.ts` or `nitro.config.ts`, which override `evlog.config.ts` at runtime. A note under the file name says so, and each setting they replace shows the value that applies with its line, and the value of the file under it. `--json` adds `moduleOptions` and an `overrides: { value, source }` field on those settings.

- [#806](https://github.com/evloghq/evlog/pull/806) [`704c311`](https://github.com/evloghq/evlog/commit/704c311569adcbf84ef7b49529d2d4727023724e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` and `evlog logs` read `evlog.config.ts` (or `.mts`, `.js`, `.mjs`), the nearest one from the package up to the workspace root, without running it. `map.rules` turns checks off or back on for every entry point, `map.ignore` leaves entry points out by file glob and `--json` reports how many as `ignored`, `map.minScore` and `map.baseline` gate like `--min-score` and `--baseline`, and `logs.dir` and `logs.limit` set the defaults of `--dir` and `--limit`. A flag wins over the config. The config can extend a local file or a published preset, one level deep. `evlog config` prints the settings that apply, grouped into service, sampling, redaction, pipeline and CLI, with the file and line each one comes from and evlog's defaults where the file says nothing, `--json` for the same as JSON, and `evlog doctor` reports a config it cannot read. A misspelt setting, an `extends` written as a path instead of an imported config, a value under `map` or `logs` computed at runtime, or turning off `wide-event` or `context` stops the command with a `cli.CONFIG_*` error. The CLI now needs `evlog` 2.31.0 or later.

- [#808](https://github.com/evloghq/evlog/pull/808) [`09b8d50`](https://github.com/evloghq/evlog/commit/09b8d50c69c0ca5073eaff433d476c5354a0420d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` writes `evlog.config.ts` with the service name, drains, enrichers and sampling you pick, dev and production branched in one place. Nuxt and Nitro load it through the module, and on Next.js, Hono, Express and Fastify the generated `evlog.ts` imports it. In a workspace with a root `evlog.config.ts`, the app config extends it and leaves out what the root already sets. A config you already have is read and never rewritten: a setting it lacks becomes a manual step, and the service it names becomes the default answer.

- [#833](https://github.com/evloghq/evlog/pull/833) [`62637e9`](https://github.com/evloghq/evlog/commit/62637e97bab1d6be5fc99219cc9ff5f14de4d0df) Thanks [@evlogai](https://github.com/apps/evlogai)! - A global `evlog` now hands off to the `@evlog/cli` installed in the project it runs in, so a project always runs the CLI version it pins. In a directory with no install, the global copy runs as before.

- [#831](https://github.com/evloghq/evlog/pull/831) [`b7b8c8b`](https://github.com/evloghq/evlog/commit/b7b8c8b4d200b33f5c118a0d2450af4d51d0469e) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog agents` and `evlog init` now install the agent skills globally by default, for `universal` (the shared `.agents/skills` directory that Codex and the other agents read) and `claude-code` (a symlink into it). Pass `--local` to install into the project instead, with `.agents/skills` and `.claude/skills` at the project root.

  Breaking: `--global` is removed, since global is now the default. `evlog agents` no longer writes `CLAUDE.md`. Most agents read `AGENTS.md` directly, and Claude Code does too unless a `CLAUDE.md` sits above it. Add a one-line `@AGENTS.md` yourself if you want one; an existing `CLAUDE.md` is left alone.

### Patch Changes

- [#824](https://github.com/evloghq/evlog/pull/824) [`75a32d8`](https://github.com/evloghq/evlog/commit/75a32d8b98dd321d0579e67f168ca3600b3d81b7) Thanks [@evlogai](https://github.com/apps/evlogai)! - Print the "evlog skills already installed" line once in `evlog init` and `evlog agents`. The plan already lists it, so the status line below now shows only the `npx skills update` refresh command.

- [#822](https://github.com/evloghq/evlog/pull/822) [`2d7503a`](https://github.com/evloghq/evlog/commit/2d7503a1dac7adf2a735e80bc3a676fe4ea6a36e) Thanks [@evlogai](https://github.com/apps/evlogai)! - Fix two `evlog map` results. `useLogger(event).set({ … })` written inline, without binding the logger to a variable, is now credited as request context, so the `context` rule no longer reports the handler as missing `log.set()`. A project with no entry points to score is now graded `unscored` ("nothing to scan") instead of a free "excellent" 100, and `--min-score` exits 1 in that case because there is nothing to meet the threshold against.

- [#823](https://github.com/evloghq/evlog/pull/823) [`b603f28`](https://github.com/evloghq/evlog/commit/b603f2828bcb52001d79f398c4df0970383fe786) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog map` no longer draws a score for an unscored scan. A project with no entry points to score showed a full banner reading `100` and a full bar, next to "nothing to scan". The banner now draws `--` with an empty bar, and `--all` shows `--` in place of `100/100`. The JSON output and the `--min-score` gate were already correct and are unchanged.

- [#836](https://github.com/evloghq/evlog/pull/836) [`f3613ee`](https://github.com/evloghq/evlog/commit/f3613ee77be5f7eceec3d818af2a4307254d01bf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Redact secrets by key name. A new `secrets` built-in, on by default with the other built-ins, replaces the value of any key ending in `password`, `passwd`, `secret` or `token` (case-insensitive, at any depth) with `replacement`. So `password`, `newPassword`, `client_secret` and `accessToken` no longer reach production logs, while counters such as `totalTokens` and `tokensPerSecond` are kept. Values are replaced in full, booleans and `null` are left alone, and listing `builtins` without `'secrets'` turns it off. `evlog config` lists `secrets` among the built-ins.

## 0.9.0

### Minor Changes

- [#773](https://github.com/evloghq/evlog/pull/773) [`a053adb`](https://github.com/evloghq/evlog/commit/a053adb9ec5813626c73c98274ae7188d18f62e5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map --json` now carries `grade` next to `map` and `summary`, the same word the report prints, so a consumer no longer recomputes it from the score. `--baseline-label <text>` names the baseline in the report and the `--format github` annotations when the map was copied to a temp file, so CI can say `regressed against main` instead of printing a path.

- [#774](https://github.com/evloghq/evlog/pull/774) [`5ca8bd4`](https://github.com/evloghq/evlog/commit/5ca8bd4fbe481acaf05dd226e5cfc44618dd50c9) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs` reads the wide events the fs drain wrote to `.evlog/logs`: the last 50 (`evlog logs`), the failures (`evlog logs errors`), the slowest (`evlog logs slow --over 1s`), one request in full by id (`evlog logs <requestId>`, a UUID prefix is enough), or the shape of the traffic (`evlog logs stats`: per route, status class and level). Filters compose with every view: `--since 15m`, `--until`, `--level error,fatal`, `--path`, `--status 5xx`, `--where payment.amount>5000` on any field of the event (`=`, `!=`, `>`, `>=`, `<`, `<=`, `~regex`, present, `!absent`, repeatable), `--limit`, `--dir`. `-f` follows new events like `tail -f`; `--json` returns the events as JSON. It finds the project's log directory the way `doctor` does, reads every app of a workspace when the root has none, reads the memory drain's dev endpoint with `--url` (a follow there survives the app restarting, and says so when the endpoint stays quiet), handles both the compact and the pretty layout, and never writes.

### Patch Changes

- Updated dependencies [[`302fd0e`](https://github.com/evloghq/evlog/commit/302fd0ea8726e19dfb9ac6e7fb8f09d926878aba)]:
  - @evlog/telemetry@0.3.4

## 0.8.0

### Minor Changes

- [#766](https://github.com/evloghq/evlog/pull/766) [`53e3837`](https://github.com/evloghq/evlog/commit/53e38371d31ce73125f2fb647810719b7a512554) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map` and `evlog init` now support Express and Fastify. `map` finds `app.get('/path', …)` and `router.*` registrations (Fastify's `app.route({ method, url })` too), credits handlers that use `req.log` / `request.log`, and treats the per-request event as ambient once `app.use(evlog())` or `app.register(evlog)` is found. `init` writes `src/evlog.ts` with `initLogger` and the middleware (Express) or the plugin options (Fastify), and prints the registration line to paste. Internally every framework is now one directory under `lib/frameworks/`, so adding one no longer touches the scanner, the planner dispatch or the help text.

- [#765](https://github.com/evloghq/evlog/pull/765) [`c7f1356`](https://github.com/evloghq/evlog/commit/c7f135629c8dfa6ab0190508d1f25175541d8623) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The CLI now requires Node 22 or later. `--cwd <dir>` is accepted by every command, not only `doctor`, `map`, `init` and `agents`. `evlog --help` no longer loads any command module, and `tinyglobby` is replaced by Node's own `fs.globSync`, so the install carries one fewer dependency tree.

- [#767](https://github.com/evloghq/evlog/pull/767) [`30c9916`](https://github.com/evloghq/evlog/commit/30c9916f8a7c29a2a587b682766a8ffd96babd15) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog map --format github` writes GitHub Actions workflow commands to stdout so findings land on the pull request diff. With `--baseline` it emits the regressions as `::error`; without one, the FIX FIRST list as `::warning`, worst entry point first. `--limit <n>` caps the list (default 10, GitHub's per-step cap) and the closing `::notice` says how many were left out. Paths are rebased on `GITHUB_WORKSPACE` when it is set, so a package scanned with `--cwd` inside a monorepo checkout still annotates the right file. `--format json` is the same as `--json`; asking for both is refused.

### Patch Changes

- Updated dependencies [[`c7f1356`](https://github.com/evloghq/evlog/commit/c7f135629c8dfa6ab0190508d1f25175541d8623)]:
  - @evlog/telemetry@0.3.3

## 0.7.0

### Minor Changes

- [#754](https://github.com/evloghq/evlog/pull/754) [`aebed60`](https://github.com/evloghq/evlog/commit/aebed601afce00aeeb4250cf1b075d4504067f5d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog` now ships the `evlog` executable: once evlog is installed, `npx evlog init`, `npx evlog map`, `npx evlog doctor` and `npx evlog agents` are available without adding anything. The executable runs `@evlog/cli` when it is installed and otherwise fetches it with the package manager that launched it (`npx`, `pnpm dlx`, `bunx`, `yarn dlx`), so `evlog` gains no dependency. Add `@evlog/cli` as a dev dependency for a pinned, instant run in CI. `@evlog/cli` now declares `evlog` as a peer dependency instead of a dependency, so a project carries one copy of the logger.

- [#747](https://github.com/evloghq/evlog/pull/747) [`6d7a6e5`](https://github.com/evloghq/evlog/commit/6d7a6e5d2bf556507c94024c74291b47ed97f40a) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog init` now puts the drain credentials where they cannot be missed: when a chosen production destination reads environment variables that are set nowhere (neither the process nor the project's `.env`), the variable list becomes the first manual step, with what each variable is, where to put the value, and a link to the adapter docs. Variables that already exist are left out, and the separate `Set these before anything is received` note (interactive) and `SET BEFORE ANYTHING IS RECEIVED` block (non-interactive) are gone.

### Patch Changes

- [#754](https://github.com/evloghq/evlog/pull/754) [`aebed60`](https://github.com/evloghq/evlog/commit/aebed601afce00aeeb4250cf1b075d4504067f5d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog` now loads only the command it runs, so `evlog doctor` and `evlog telemetry` no longer load the source parser that `evlog map` and `evlog init` use. `withTelemetry` in `@evlog/telemetry` accepts lazy citty subcommands (`() => import('./cmd').then(m => m.default)`) and wraps them when citty resolves them, without loading the other commands.

- [#744](https://github.com/evloghq/evlog/pull/744) [`76ec0b1`](https://github.com/evloghq/evlog/commit/76ec0b1d3d7a092efe92b5b17ad01d4ef6ef9222) Thanks [@evlogai](https://github.com/apps/evlogai)! - Fix `evlog init` writing invalid config for Nuxt (and TanStack Start) when the last property of the config object has no trailing comma: two appended properties each added their own separator, producing `},,` that fails `nuxt prepare`. Properties appended at the same spot also landed in reverse order.

- [#745](https://github.com/evloghq/evlog/pull/745) [`ccd7063`](https://github.com/evloghq/evlog/commit/ccd70633f2774fc00a26bae355b4a75c7dfe4aa3) Thanks [@evlogai](https://github.com/apps/evlogai)! - On Nuxt 5 and Nitro v3 targets, `evlog init` now generates server plugins with `import { definePlugin } from 'nitro'` instead of relying on the auto-imported `defineNitroPlugin`, which no longer exists there and crashed generated apps with `ReferenceError: defineNitroPlugin is not defined`. Nuxt 4 and Nitro v2 keep the previous form.

- Updated dependencies [[`aebed60`](https://github.com/evloghq/evlog/commit/aebed601afce00aeeb4250cf1b075d4504067f5d)]:
  - @evlog/telemetry@0.3.2

## 0.6.3

### Patch Changes

- Updated dependencies [[`4debb2d`](https://github.com/evloghq/evlog/commit/4debb2d3301d104ba4196306b0227acc11ac6b8a), [`07db128`](https://github.com/evloghq/evlog/commit/07db12893f8c3dfa59ce4ca49c83f5c4c4600ae0), [`3a84ba9`](https://github.com/evloghq/evlog/commit/3a84ba9f5f181502dd331db57f7e471b0990ed36), [`7811f7d`](https://github.com/evloghq/evlog/commit/7811f7d51469245958a16f105289bc4b94293d12)]:
  - evlog@2.29.0

## 0.6.2

### Patch Changes

- [#649](https://github.com/evloghq/evlog/pull/649) [`0417784`](https://github.com/evloghq/evlog/commit/0417784dc9e6d3825c10b5d715ff2cb1e7e3acdd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Point the package metadata (`repository`, `bugs`) and README links at the repository's new home, `evloghq/evlog`.

- Updated dependencies [[`0417784`](https://github.com/evloghq/evlog/commit/0417784dc9e6d3825c10b5d715ff2cb1e7e3acdd)]:
  - evlog@2.28.1
  - @evlog/telemetry@0.3.1

## 0.6.1

### Patch Changes

- Updated dependencies [[`ada6408`](https://github.com/HugoRCD/evlog/commit/ada6408caa7271f7f4a2595dc7f56dd934367052), [`c0a0385`](https://github.com/HugoRCD/evlog/commit/c0a03855d476224039154aee46064a38da008836), [`c2af424`](https://github.com/HugoRCD/evlog/commit/c2af424256789c0b957325455acbc3d14003cf06)]:
  - evlog@2.28.0

## 0.6.0

### Minor Changes

- [#630](https://github.com/HugoRCD/evlog/pull/630) [`f1c37d0`](https://github.com/HugoRCD/evlog/commit/f1c37d0765e5352e6c2ee4383698e7e4ad607a10) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog init` wires Hono projects. It creates `src/evlog.ts` with `initLogger` and a configured `evlog()` middleware export: drains and enrichers land in the middleware options, sampling in `initLogger`. Registering the middleware stays yours, so init prints the `app.use(evlogMiddleware)` line to paste. Hono joins the framework prompt, `--framework hono`, and init telemetry.

- [#629](https://github.com/HugoRCD/evlog/pull/629) [`0a8793b`](https://github.com/HugoRCD/evlog/commit/0a8793b2ddc0cac0ed3ade95280c51974d781131) Thanks [@cavalluccijohann](https://github.com/cavalluccijohann)! - Add Hono support to `evlog map`. The scanner detects Hono projects and extracts routes from `app.get('/path', handler)` registrations, including `app.on()` with array methods or paths. The facts layer recognizes `c.get('log')` as a logger binding, so Hono handlers using the idiomatic accessor score correctly, and the report distinguishes an app that registered `app.use(evlog())` (thin ambient events) from one that never did (dark). `evlog map <file>` suggests the handler shape in Hono's own idiom, and `evlog agents` documents the accessor in its AGENTS.md block.

### Patch Changes

- Updated dependencies [[`f030d01`](https://github.com/HugoRCD/evlog/commit/f030d01a6423c3cb7843e33cb8b95d9bbc4b9c12)]:
  - evlog@2.27.1

## 0.5.3

### Patch Changes

- Updated dependencies [[`1704339`](https://github.com/HugoRCD/evlog/commit/17043394e7bcf8c1603ffb44f0f4952a5be77a31), [`72093df`](https://github.com/HugoRCD/evlog/commit/72093df2e658bf307312feaf57cecaf0c2cad19f), [`c40e0fd`](https://github.com/HugoRCD/evlog/commit/c40e0fd5a60ab094b28bd98aa8ff3b5120784d7f)]:
  - evlog@2.27.0

## 0.5.2

### Patch Changes

- [#561](https://github.com/HugoRCD/evlog/pull/561) [`bae4413`](https://github.com/HugoRCD/evlog/commit/bae44137f363d6e57852af294b1735f9189afb1d) Thanks [@evlogai](https://github.com/apps/evlogai)! - fix: `evlog map --baseline git:<ref>` now tells a ref that does not resolve apart from a ref that is fine but has no committed `evlog.map.json`. The ratchet reads the map through git, so a map you gitignored is unreachable: instead of a generic "not found", the CLI says `no evlog.map.json in <ref>, and the ratchet needs a committed map` and names the fix (`evlog map && git add -f evlog.map.json`), while a nonexistent ref gets its own error (`no git ref <ref>`).

- [#559](https://github.com/HugoRCD/evlog/pull/559) [`e72019a`](https://github.com/HugoRCD/evlog/commit/e72019a46f3fcb9740c52cb41c41bb04e1de1a37) Thanks [@evlogai](https://github.com/apps/evlogai)! - fix: `evlog map --baseline` records the CLI and rule-set versions in `evlog.map.json` and refuses to diff (exit 2) when the committed rule set does not match the running CLI, instead of reporting regressions caused by a rule change

- [#549](https://github.com/HugoRCD/evlog/pull/549) [`9eb98cf`](https://github.com/HugoRCD/evlog/commit/9eb98cfb803d60658b5f833305ce486d2399c521) Thanks [@evlogai](https://github.com/apps/evlogai)! - fix: `evlog doctor` treats a wired fs drain as a local sink before the first event, and no longer warns when no local sink is configured

- [#564](https://github.com/HugoRCD/evlog/pull/564) [`b45eed5`](https://github.com/HugoRCD/evlog/commit/b45eed545f531fb99e5cd70b87e2f81d0c14d58a) Thanks [@evlogai](https://github.com/apps/evlogai)! - `evlog map` telemetry now records per-kind entry point totals and dark counts (`mapKindPage`, `mapDarkPage`, ...), and the same split by sensitivity (`mapSensitiveMoney`, `mapDarkMoney`, ...). A kind absent from the project is omitted rather than sent as zero. The disclosure table from `evlog telemetry status` and the CLI telemetry docs were updated to match.

- Updated dependencies [[`15b292d`](https://github.com/HugoRCD/evlog/commit/15b292d2e824f90738b69ccdfb3ba41da3710f16), [`ebed9cf`](https://github.com/HugoRCD/evlog/commit/ebed9cf8936672552ebb2ed125f3722b53c183ba)]:
  - evlog@2.26.0

## 0.5.1

### Patch Changes

- Updated dependencies [[`16d5323`](https://github.com/HugoRCD/evlog/commit/16d5323efb132fead23643bc002d2411d1f48124), [`f8fb677`](https://github.com/HugoRCD/evlog/commit/f8fb677d5a267d2a25bca52bff2453b5f0c1bdf2), [`1838d60`](https://github.com/HugoRCD/evlog/commit/1838d609ed41f973a48ebf62dc0557a16117221d), [`8ffba92`](https://github.com/HugoRCD/evlog/commit/8ffba925f5fedb94cce782aa173011cde0245ace), [`68b05fa`](https://github.com/HugoRCD/evlog/commit/68b05fa1456ee3b7d6cfe9e34abe3175c74cb5d0), [`2dfde11`](https://github.com/HugoRCD/evlog/commit/2dfde11d5c79a2b119a5c64110dc25d0e2f43656)]:
  - evlog@2.25.0

## 0.5.0

### Minor Changes

- [`429e4a7`](https://github.com/HugoRCD/evlog/commit/429e4a7661fd6ab7b625fe0522aca4baa957f5dc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Record what a `map` scan found, and more of what `doctor` diagnosed.

  `evlog map` reported nothing at all. It now records the shape of a scan: the score and its grade, entry point counts split by coverage, the detected framework, which gate ran and whether it failed the command, and — per rule — how many entry points failed it against how many waived it with an `evlog-map-disable` comment.

  Rule ids are the CLI's own closed set and are already public. Everything read out of your source is a count — no route path, no file name, no project name, no snippet. `evlog telemetry status` prints the full field list, and `evlog telemetry disable`, `EVLOG_TELEMETRY=0` or `DO_NOT_TRACK=1` turn all of it off.

  `evlog doctor` additionally reports how many checks passed, whether evlog resolved, whether a logs sink was found, and how many stack entries were detected.

### Patch Changes

- Updated dependencies [[`7b2f9ec`](https://github.com/HugoRCD/evlog/commit/7b2f9ecf57b89c9b7992278cdd5ac386f51ccf18)]:
  - @evlog/telemetry@0.3.0

## 0.4.0

### Minor Changes

- [#492](https://github.com/HugoRCD/evlog/pull/492) [`31e5084`](https://github.com/HugoRCD/evlog/commit/31e50844f9108b89bf7ac050be5326f3d724e887) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat: add `evlog agents` — teach the AI agents working in a project how to use evlog. It writes a short, marker-delimited block of evlog conventions into `AGENTS.md` (one wide event per operation, grouped context via `log.set()`, `createError({ why, fix, internal })` over bare throws, `defineErrorCatalog()` once an error repeats, `log.audit()` on sensitive actions, and what never gets logged) and creates a `CLAUDE.md` pointing at it with `@AGENTS.md`. The block names the request-logger accessor for the detected framework (`useLogger(event)` on Nuxt and Nitro, `useLogger()` from `lib/evlog.ts` on Next.js, `req.context.log` on TanStack Start) and falls back to a generic one when detection finds nothing, so the command is useful outside the four frameworks `evlog map` covers.

  The agent skills are installed by shelling out to `npx skills add https://www.evlog.dev`, the same way `evlog init` runs your package manager rather than unpacking a tarball itself. Each agent reads a different directory (`.claude/skills`, `.agents/skills`, `.codex/skills`, …) and the skills CLI already resolves them, symlinks a canonical copy, and supports a global scope — and since it keeps no manifest, a copy written behind its back would be a second one it could never update. Skills already installed, in any agent directory and either scope, are detected and left for `npx skills update`. `--skills <a,b>` narrows the selection, `--global` installs for every project, `--no-skills` writes the block with nothing spawned, `--source` points at another host, and `--dry-run` prints the plan. Interactive runs hand the terminal to the skills CLI so it can ask which agents to install for; non-interactive runs pass `--yes` so nothing blocks on a prompt nobody will answer.

  `evlog init` now offers the same step as its last question — the `AGENTS.md` and `CLAUDE.md` writes are planned alongside the wiring so there is still one plan and one confirmation, and the skills run next to the package-manager install. `--no-agents` skips it. The block never needs the network, so a skills failure is reported without costing the rest of the run.

  `--source` must be an `http:`/`https:` URL and `--skills` entries must be lowercase dashed names, both rejected with a catalog error before anything is spawned — on Windows the spawn needs a shell to resolve `npx`, so those values would otherwise reach a `cmd.exe` command line. If the skills install fails, the `AGENTS.md` block is rewritten without the pointer to a skill that is now known not to be on disk.

  Both flows report the skills step whether or not it did anything — in the plan, in the written report, and through clack in an interactive run — so "already installed" is never confusable with "forgot to do it".

  `CliContext` gains a `home` field, so the search for installed skills reads the home directory through the context like every other `process.*` value rather than calling `os.homedir()` directly.

### Patch Changes

- Updated dependencies [[`c739cf8`](https://github.com/HugoRCD/evlog/commit/c739cf87aa2dfbc72dd9d868b688fdf7bed5d8dd), [`44705f7`](https://github.com/HugoRCD/evlog/commit/44705f7bd90ef2d903e9a10beea7a704c724e50e)]:
  - evlog@2.24.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`f39ab30`](https://github.com/HugoRCD/evlog/commit/f39ab30d90af608acb1527a766d4823460dc99bd), [`899464a`](https://github.com/HugoRCD/evlog/commit/899464a6c4a2dcf0a2816ddd39eb74203c4d4a82), [`d7f482a`](https://github.com/HugoRCD/evlog/commit/d7f482aa41ad696db21ba07ffaaa355bf7fd0b56), [`f5d7474`](https://github.com/HugoRCD/evlog/commit/f5d7474232379a3346f2dfa8e23335b4a9bfa44a), [`12852d3`](https://github.com/HugoRCD/evlog/commit/12852d31ad10e990091c6cb1740d201fb9fc95ac), [`ecc3ea6`](https://github.com/HugoRCD/evlog/commit/ecc3ea60db28d7513c515958f127af6a1ec6a0d5), [`f662848`](https://github.com/HugoRCD/evlog/commit/f6628484226c11456611543f0930ef9ad6c9c857), [`4e12ebb`](https://github.com/HugoRCD/evlog/commit/4e12ebbbc33a04d8cc77c7bf09edce418466d804), [`2c20be7`](https://github.com/HugoRCD/evlog/commit/2c20be7620e4eeea1bb31cfbca91af66e60e849e), [`35431c2`](https://github.com/HugoRCD/evlog/commit/35431c2685a10b0448e22fd416a9b37e626ec1e0), [`9e3bd96`](https://github.com/HugoRCD/evlog/commit/9e3bd96d401890ff24001da742848b14ce65a4b7), [`1b0edb8`](https://github.com/HugoRCD/evlog/commit/1b0edb80b080b3c03fc2f60e848191fac2a6a2f7), [`c5e85b0`](https://github.com/HugoRCD/evlog/commit/c5e85b0b121a60b69699b4f6f2fe5831dee62f19), [`5d99391`](https://github.com/HugoRCD/evlog/commit/5d99391638a13bb7ea3a8b98f3ac71e07b9b72cb), [`374abfd`](https://github.com/HugoRCD/evlog/commit/374abfdd01522a7e74d26ecfc8f20c2ae8571e1a), [`2540aa5`](https://github.com/HugoRCD/evlog/commit/2540aa5eb526f9cd25a637cde1bc7115575a280e)]:
  - evlog@2.23.0

## 0.3.0

### Minor Changes

- [#459](https://github.com/HugoRCD/evlog/pull/459) [`161260e`](https://github.com/HugoRCD/evlog/commit/161260ee04f0785483fd668c847053b3dfd3cec6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(cli): add `evlog init` — an interactive setup that reads the project, then wires evlog into an existing Nuxt, Nitro, Next.js, or TanStack Start app

  It runs the same analysis `evlog map` runs and offers only what the project can back up: an error catalog when the same `createError` appears in more than one file, audit actions when sensitive entry points have no trail, the AI SDK and auth integrations when their packages are installed, batching when something actually leaves the process. Offers carry their evidence — "3 repeated errors found" — and the catalogs are seeded with the project's own errors and routes rather than scaffolded from a template

  Development and production destinations are asked for separately, because nobody sends local traffic to Axiom and nobody reads production logs off the box's filesystem. Production takes several destinations at once and fans the event out to each; the generated plugin branches on the environment in one place. Only the filesystem drain is gated to development, and batching wraps the network sends but never the local write

  Config files are patched at the exact AST offsets so comments and formatting survive; existing files are never overwritten, and a drain file that already wires the same destinations is left alone rather than duplicated. Secrets are never prompted for — the adapter's variables are appended to `.env.example`, never `.env`. The run finishes by executing `evlog doctor`, so it answers "did it work" instead of pointing at another command

  Every prompt has a flag, so an agent reproduces exactly what a human just did: `--yes`, `--json`, a non-TTY, or `CI` selects the non-interactive path, and an unknown `--drain` or `--extras` value stops the run rather than silently defaulting. Run from a workspace root, it sets up the apps rather than the root package

  `init` records which options were picked on its telemetry event — framework, destinations, extras, sampling preset, and counts — so the flow can lead with what people use. Every value is an id from the CLI's own catalog behind an allowlist; the service name and anything read out of the user's source are never sent

- [#459](https://github.com/HugoRCD/evlog/pull/459) [`44a33b1`](https://github.com/HugoRCD/evlog/commit/44a33b12c656116dde07dbe81b54191fcde7c38a) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(cli): add `evlog map --baseline` — gates a pull request on regressions against the committed `evlog.map.json` instead of an absolute threshold, which keeps CI honest across releases that move the rules. Compares per check: a requirement going from pass to fail gates, and so does silencing one with a disable comment. New dark entry points are reported without failing (`--min-score` is the bar for new work). Reads a local file or `git:<ref>` — no network, no repository access, so it behaves the same on a private repo. A run that reports a regression leaves the map file untouched rather than ratcheting the baseline down to the worse state

### Patch Changes

- [#454](https://github.com/HugoRCD/evlog/pull/454) [`2f0e98a`](https://github.com/HugoRCD/evlog/commit/2f0e98ae2d2120c7e6a34fb319a3eb50ca6fe6ac) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(cli): detect Nuxt 4 `app/pages` (and `src/pages`) in `evlog map` — pages under the Nuxt 4 default layout were invisible, which could leave a project at 100/100 with zero entry points

## 0.2.0

### Minor Changes

- [#448](https://github.com/HugoRCD/evlog/pull/448) [`8338bf5`](https://github.com/HugoRCD/evlog/commit/8338bf5b58a2d0c11ca0210108a5411bcce39eea) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog map` — a static observability score for your app, Lighthouse-style. It detects your framework (Nuxt, Nitro, Next.js App Router, or TanStack Start), scans every entry point, and scores wide-event coverage: `useLogger()`, request context (`log.set()`), structured errors (`createError({ why, fix })`), audit trails on sensitive routes, and error handling.

  `evlog map` prints the score, which areas of the app it comes from, and the three entry points to fix first with the file, the line, and a docs link for each. `evlog map --all` shows every entry point as a check matrix grouped by directory, and `evlog map <route-or-file>` explains one entry point in full: why it was scanned, why it was flagged sensitive, each rule's verdict, and the shape the handler could take in your framework. `evlog.map.json` is written to the project root (skip with `--no-write`), and `--min-score <n>` gates CI with an explicit pass/fail verdict.

  Coverage is checked by a rule engine rather than a bag of heuristics: each rule has a stable id, a documented weight, and a docs link, and every finding carries the exact file and line it came from. Detection is AST-based, so a locally defined `useLogger()` stub does not count as instrumentation, `log.audit?.deny()` counts as an audit record, wrappers like `withEvlog` count as instrumentation, helpers re-exported through a local module count as evlog's, and a package only counts as sensitive when it is genuinely imported. Every documented way of reaching the request logger is read, including the one that never calls a factory — `req.context.log`, the shape evlog's TanStack Start and Nitro guides use. A rule with nothing to look at reports itself as not applicable instead of passing for free, and an entry point with nothing to instrument — a static page, evlog's own ingest endpoint — is set aside rather than counted as a gap, and left out of the project average instead of lifting it with a free 100.

  The report also suggests going further with evlog features the project has already adopted: promoting an error spelled out identically in several handlers into an entry of your existing catalog, extending an audit trail to a state change it does not cover yet, and installing `evlog/ai` or `evlog/better-auth` when those packages are dependencies. Suggestions are gated on evidence rather than on file names and never change the score, so a `--min-score` gate cannot fail because of one.

  A verdict you disagree with costs one comment instead of your CI gate:

  ```ts
  // evlog-map-disable-next-line wide-event, context -- liveness probe, deliberately silent
  export default defineEventHandler(() => ({ ok: true }));
  ```

  `evlog-map-disable-line` covers the line it trails, and `evlog-map-disable` on its own covers the whole file. Name several rule ids separated by commas or spaces, name none to cover every rule, and put your reason after `--`. The check is then reported as `n/a` with your reason attached, so it costs no score — but it stays visible: the report ends with `○ 2 checks disabled by comment in 1 entry point`, and in the JSON the check carries `"suppressed": true` with `summary.suppressedChecks` for the project total, so a CI job can tell how much of a green score is suppressed.

  `map` is safe to run and covered by tests, but it is early: it ships adapters for four frameworks and its rules are still being refined, so verdicts and scores can move between releases. Pin `@evlog/cli` as a dev dependency when a CI gate depends on the number.

### Patch Changes

- Updated dependencies [[`8f294d1`](https://github.com/HugoRCD/evlog/commit/8f294d17b65e17a77aa40f2be721168be35b61bb)]:
  - evlog@2.22.4

## 0.1.5

### Patch Changes

- Updated dependencies [[`c58ded1`](https://github.com/HugoRCD/evlog/commit/c58ded1f45bfb9b7117489667048f7eee1e83406)]:
  - @evlog/telemetry@0.2.0

## 0.1.4

### Patch Changes

- Updated dependencies [[`73a4d3c`](https://github.com/HugoRCD/evlog/commit/73a4d3c25bbcf528b92e928c9925a48147e87954)]:
  - @evlog/telemetry@0.1.2

## 0.1.3

### Patch Changes

- [`c448a1f`](https://github.com/HugoRCD/evlog/commit/c448a1fbc3c374d6be67ab54786b8d9591d8a73d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Wire a default telemetry ingestion endpoint (`https://telemetry.evlog.cloud/api/telemetry/ingest`) so `evlog` CLI usage data is actually delivered instead of only buffering locally. This only changes _where_ already-consented events go — opt-out (`DO_NOT_TRACK=1`, `EVLOG_TELEMETRY=0`, `evlog telemetry disable`) and the `EVLOG_TELEMETRY_ENDPOINT` override still work exactly as before.

## 0.1.2

### Patch Changes

- Updated dependencies [[`00fadc9`](https://github.com/HugoRCD/evlog/commit/00fadc9573ae8d49b64a5deccd6d2e93ee3ad66b)]:
  - evlog@2.22.3

## 0.1.1

### Patch Changes

- Updated dependencies [[`8f7b5e3`](https://github.com/HugoRCD/evlog/commit/8f7b5e3c933bfd58e910dfa501dbfc0789260cb5)]:
  - evlog@2.22.2

## 0.1.0

### Minor Changes

- [#431](https://github.com/HugoRCD/evlog/pull/431) [`0b90010`](https://github.com/HugoRCD/evlog/commit/0b90010a614ae4e03ec823592ff3a5eec592dc66) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Introduce the evlog CLI (`@evlog/cli`, binary `evlog`). First release ships `evlog doctor` — diagnoses your setup (Node version, evlog install, local `.evlog/logs` sink) with a branded terminal report or `--json` output — plus `evlog telemetry status|enable|disable`. Opt into debug with `--debug` / `EVLOG_CLI_DEBUG=1`. Commands use `defineEvlogCommand` → `{ cli, log, ui }`: `log.step` / `log.finding(cliErrors.X)` for diagnostics, `ui.done` for human/json/exit. Compact case-file on stderr; raw event with `--json --debug`. Workspace detection covers pnpm, bun (`bun.lock` / `bun.lockb`), npm, and yarn.

  `--json`, `--debug`, and telemetry all include an `environment` stage (`development` | `preview` | `production`). Packaged installs (`npx` / `node_modules`) report `production`; workspace builds report `development`. Override with `EVLOG_CLI_ENV` / `EVLOG_TELEMETRY_ENV`, or inherit `VERCEL_ENV`.

  `withTelemetry()` is now generic over citty `ArgsDef`, so root commands with typed flags (e.g. `--debug`) type-check cleanly. `evlog telemetry status` (and any tool using `defineTelemetryCommands`) prints the local data directory path. Telemetry `env.environment` is part of the standard envelope; authors may pass `environment` in `TelemetryOptions`.

### Patch Changes

- Updated dependencies [[`0b90010`](https://github.com/HugoRCD/evlog/commit/0b90010a614ae4e03ec823592ff3a5eec592dc66), [`573f772`](https://github.com/HugoRCD/evlog/commit/573f772cdb0d69425739c389b780119fbb63259e), [`9b2d3d9`](https://github.com/HugoRCD/evlog/commit/9b2d3d94ad0e922942f35cc6b604db7e8b764fa0)]:
  - @evlog/telemetry@0.1.1
  - evlog@2.22.1
