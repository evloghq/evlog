# evlog

## 3.0.0-beta.8

### Patch Changes

- [#1501](https://github.com/evloghq/evlog/pull/1501) [`74b5e89`](https://github.com/evloghq/evlog/commit/74b5e897fbc10b068456820ba1e9c35471d745d5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Preserves headers from thrown `HTTPError` instances (such as `Retry-After`) and `event.res.errHeaders` (such as CORS and `Server-Timing`) in the Nitro v3 error handler, and copies headers attached directly to a handled `H3Error` in the Nitro v2 error handler. Both handlers strip stale `Content-Length` and `Content-Encoding` headers and keep `Content-Type: application/json`.

- [#1498](https://github.com/evloghq/evlog/pull/1498) [`166e6a6`](https://github.com/evloghq/evlog/commit/166e6a6591530bb850c99115ca7a7430767f8d7b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The PostHog drain treats a `userId` or `sessionId` that is only spaces as missing. In `mode: 'events'` the event then falls back to the service name and is sent as anonymous. PostHog rejects a whole `/batch/` request when one of its events has a blank `distinct_id`, so a single blank user id could cost every event in that request.

## 3.0.0-beta.7

### Major Changes

- [#1225](https://github.com/evloghq/evlog/pull/1225) [`2c5f97e`](https://github.com/evloghq/evlog/commit/2c5f97e5efa3dc65b6bac83d7cb24087a2c89d82) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Each `log.audit()` call now records one action as its own event, sent right away through the request's enrichers and drains with its `requestId`, `traceId`, IP and user agent. Before, it set `audit` on the request's wide event, and a second call in the same request merged into the first. The request event no longer carries `audit`, and an audit no longer force-keeps it. Join the two on `requestId`.

  `log.audit()`, `log.audit.deny()` and `audit()` return a promise that resolves once every drain has the record, and never rejects. `await` it to store the record before the response. Without `await`, evlog keeps the runtime alive with `waitUntil`, or the integration waits for it before finishing the request. `audit()` no longer returns the emitted event.

  Audits are recorded on routes excluded by `include` or `exclude`, after `log.discard()`, and after the request event was emitted. In Nuxt and Nitro apps, standalone `audit()` goes through the `evlog:enrich` and `evlog:drain` hooks. An `audit` field set with `log.set()` is no longer an audit record.

- [#1225](https://github.com/evloghq/evlog/pull/1225) [`2c5f97e`](https://github.com/evloghq/evlog/commit/2c5f97e5efa3dc65b6bac83d7cb24087a2c89d82) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `auditOnly(drain)` takes no options: remove `{ await: true }`, since every `log.audit()` call already waits for every drain. The audit store it wraps now receives emails, IPv4 addresses and phone numbers unmasked, while every other drain and stdout still get them masked. Paths, `secrets`, custom patterns, and the credential and card maskers apply to both. Only records made by `log.audit()` and `audit()` in the same process reach it.

  `auditEnricher()` takes only `tenantId`, which fills `audit.tenantId` when the call left it empty. The `bridge` and `overwrite` options are removed: `log.audit()` records the request context itself, and the actor belongs in the call.

- [#1225](https://github.com/evloghq/evlog/pull/1225) [`2c5f97e`](https://github.com/evloghq/evlog/commit/2c5f97e5efa3dc65b6bac83d7cb24087a2c89d82) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Audit records carry an `id`, a UUIDv7 unique per record, in place of `idempotencyKey`. The old key hashed the action, actor, target, outcome and second, so two real actions in the same second shared it. Key audit tables on `audit.id`.

  `log.audit()` takes `tenantId`, stored at `audit.tenantId` instead of `audit.context.tenantId`, `metadata` for free-form detail, and `actor.onBehalfOf` for the user a token, agent or impersonating admin acted for. It also takes `context: { ip, userAgent }`, recorded instead of the first `X-Forwarded-For` entry and the `User-Agent` header, for an app that resolves the client address behind its own proxies. Records also carry `timestamp`, and `version` is `2`. `AuditInput` no longer accepts `version`. `evlog logs` shows an audit event delivered twice once, by its `audit.id`.

### Minor Changes

- [#1482](https://github.com/evloghq/evlog/pull/1482) [`4919df8`](https://github.com/evloghq/evlog/commit/4919df87fbbec4e0984392eef7e82a7ad072e9da) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Record what AI calls really cost. `gen_ai.usage.cost` now holds the charge that AI Gateway, OpenRouter or xAI returns with each response, streams included, with nothing to configure for text generation. Embeddings need `createEvlogIntegration` on the `embed` call. On AI Gateway it is the full charge, fees included.

  For providers that report no cost, the `cost` map takes cache and long prompt rates: `'claude-haiku-5.5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, longPrompt: { above: 100_000, input: 0.5, output: 2.5 } }`. Without `cacheRead` and `cacheWrite`, cached tokens keep the `input` rate. A key now matches a model whatever its provider prefix, its version spelling (`5.5` or `5-5`) and its snapshot date, so some requests that had no `gen_ai.usage.estimated_cost` get one.

  `evlog logs` session totals keep charges below a millionth of a dollar.

- [#1225](https://github.com/evloghq/evlog/pull/1225) [`2c5f97e`](https://github.com/evloghq/evlog/commit/2c5f97e5efa3dc65b6bac83d7cb24087a2c89d82) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds `createAuditLog({ store, retention })`, an audit log kept in your own database. Register `auditLog.drain` and it stores every record `log.audit()` and `audit()` make, with emails and IPs unmasked. `auditLog.list({ tenantId, cursor })` returns one tenant's records newest first, filtered by `action`, `outcome`, `actor` or `target`, with the next cursor and a total. `retention: '30d'` deletes expired records 1,000 per statement, at most once an hour from the drain and without holding up the request, and `auditLog.prune()` deletes them all on demand and resolves to how many it deleted.

  The drain tries a failed write three times, then passes the error and the record to `onError` and returns without throwing, so the drains after it still run. Because each record has a unique `id`, a retried write never stores it twice.

  `sqlAuditStore({ dialect: 'postgres' | 'sqlite', query })` keeps records in an `evlog_audit` table through any driver, and `memoryAuditStore()` keeps them in memory for tests. On Postgres the record column is `json`, so a record holding a NUL character or a lone surrogate is stored exactly as written.

- [#1422](https://github.com/evloghq/evlog/pull/1422) [`b5fbbfa`](https://github.com/evloghq/evlog/commit/b5fbbfa885ac8882ea37dc2d298edc81deb809bc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `child()` and `withTag()` to the `evlog` entry point, under the names pino and consola use. `child(bindings)` is `createLogger(bindings)`: the bindings start one wide event that accumulates until `emit()`. `withTag(tag)` returns the simple `log` API with the tag bound, so `consola.withTag('checkout')` becomes `withTag('checkout')` and `withTag('checkout').info('cart loaded with %d items', 3)` prints under `[checkout]`.

- [#1441](https://github.com/evloghq/evlog/pull/1441) [`8ea53d8`](https://github.com/evloghq/evlog/commit/8ea53d8c7ff57e56f929168b9f1213b821f5d254) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds the `evlog/loglane` drain adapter (`createLoglaneDrain`, `sendToLoglane`, `sendBatchToLoglane`, `toLoglaneEvent`, `resolveLoglaneUrl`) to send wide events to [Loglane](https://loglane.dev), on Loglane Cloud or your own Cloudflare account. Set `LOGLANE_INGEST_TOKEN`, and `LOGLANE_INGEST_URL=https://events.<domain>` when you self-host. `evlog init` offers it as `--prod-drain loglane`.

  It replaces `evlog/polylane`, which is removed along with `--prod-drain polylane`. To move, import `createLoglaneDrain` from `evlog/loglane` instead of `createPolylaneDrain` from `evlog/polylane`, and replace `POLYLANE_TELEMETRY_TOKEN` with a Loglane ingest token in `LOGLANE_INGEST_TOKEN`.

- [#1457](https://github.com/evloghq/evlog/pull/1457) [`57b16f6`](https://github.com/evloghq/evlog/commit/57b16f636cdfb358b736b8b2f9431ef5ab17eb11) Thanks [@valuin](https://github.com/valuin)! - Add `routeField` to the Sentry drain, so errors without a stack group per route instead of per requested path. Set the route template your framework matched on the wide event and name the field: with `createSentryDrain({ issues: true, routeField: 'route' })`, a 500 on `/users/1` and one on `/users/2` open one `GET /users/:id` issue. Logs, metrics and the issue's `evlog` context keep the requested `path`. Without the option nothing changes.

- [#1427](https://github.com/evloghq/evlog/pull/1427) [`e5ead92`](https://github.com/evloghq/evlog/commit/e5ead928e2f129acb42df195224b83fa7574f6b4) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/toolkit` exports `deliverPendingDrains` and `detectServerlessPlatform`, so an integration outside evlog can send what its pipelines hold before a serverless runtime freezes. `detectServerlessPlatform()` returns `'Vercel'`, `'Netlify'`, `'AWS Lambda'` or `'Cloudflare Workers'`, and `undefined` on a long-lived server. On those platforms, `deliverPendingDrains()` sends the events every pipeline holds now and resolves once they are delivered or dropped. Elsewhere it waits for them on the pipelines' own interval, so call it only on serverless when nothing else keeps the request open:

  ```ts
  import {
    deliverPendingDrains,
    detectServerlessPlatform,
  } from "evlog/toolkit";

  if (detectServerlessPlatform()) await deliverPendingDrains();
  ```

- [#1225](https://github.com/evloghq/evlog/pull/1225) [`2c5f97e`](https://github.com/evloghq/evlog/commit/2c5f97e5efa3dc65b6bac83d7cb24087a2c89d82) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds `evlog/webhook` to send audit records to an HTTPS endpoint as signed [Standard Webhooks](https://www.standardwebhooks.com) messages: `createWebhookDrain({ url, secret })` (or `EVLOG_WEBHOOK_URL` and `EVLOG_WEBHOOK_SECRET`), `verifyWebhook(body, headers, secret)` for the receiver, `sendAuditWebhook`, `signWebhook` and `generateWebhookSecret`. Pass two secrets to rotate.

  Adds `relayAudit({ cursor, read, send, save })` to `evlog`, which forwards stored records to a destination in order behind a cursor, for an audit webhook per tenant. `save(next, previous)` receives the position it replaces, to compare-and-set against.

### Patch Changes

- [#1480](https://github.com/evloghq/evlog/pull/1480) [`12fa5a9`](https://github.com/evloghq/evlog/commit/12fa5a9e4a47657bca48d35bd89f9184ef7d33d0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Price each AI call at the rate of its own model in `gen_ai.usage.estimated_cost`. A request that called several models had all its tokens priced at the rate of the last one, and embedding tokens were priced as if the chat model had read them. A call whose model is not in the `cost` map is now left out of the total, so list every model you call, embedding models included.

- [#1478](https://github.com/evloghq/evlog/pull/1478) [`a2402ef`](https://github.com/evloghq/evlog/commit/a2402effe1102b241a780491626a929f406082ec) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Stop sending the `cause` of an `EvlogError` to the client. `EvlogError.toJSON()` included the name and message of `cause`, so `withEvlog` in Next.js, `evlogErrorHandler` in Nitro v3 and any handler that answers with the error itself, such as `res.json(error)`, could show a visitor an internal message like a database address. `toJSON()` now leaves `cause` out, as it already did with `internal`. Wide events still record it, and `error.cause` is unchanged on the server.

- [#1225](https://github.com/evloghq/evlog/pull/1225) [`2c5f97e`](https://github.com/evloghq/evlog/commit/2c5f97e5efa3dc65b6bac83d7cb24087a2c89d82) Thanks [@HugoRCD](https://github.com/HugoRCD)! - On Vercel, Nuxt and Nitro 2 apps now keep the function alive with Vercel's `waitUntil` while request events drain after the response. The Nitro 2 Vercel preset passes no `waitUntil` of its own, so a drain could be cut off when the function froze.

- [#1461](https://github.com/evloghq/evlog/pull/1461) [`f7b3e04`](https://github.com/evloghq/evlog/commit/f7b3e041f06e9ee1c85192347c792cd059db330f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `createDrainPipeline` losing events on Cloudflare Workers when requests overlap a send. One request could start sending events that belonged to later requests, and Workers cancelled that send when the first request ended. The pipeline then stopped delivering without reporting a drop. Each request now sends the buffered events itself when it ends, so overlapping requests make one drain call each instead of sharing a batch.

- [#1413](https://github.com/evloghq/evlog/pull/1413) [`b07eab5`](https://github.com/evloghq/evlog/commit/b07eab56785661bbc499279437293d1fbe53ec1e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Redaction now reaches `Map` and `Set` values. A string `Map` key is matched by `paths` and the `secrets` built-in like an object key, and the value patterns run on `Map` and `Set` values. A secret key written into an error's `message` or `stack`, such as `password=hunter2` or `"token": "abc"`, has its value replaced too, on the error and on every `cause`.

- [#1483](https://github.com/evloghq/evlog/pull/1483) [`f7d1d4d`](https://github.com/evloghq/evlog/commit/f7d1d4d493d3e1defca157fc76ba15c7bc81d42d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Speeds up the scan for secret URL parameters on long strings. Custom `redact.patterns` from the Nitro and Nuxt module options apply when the logger starts from the bundled config, and a second copy of evlog no longer replaces the configuration the Nitro plugin applied. `redact: false` in the module options turns redaction off in production, as it does with `initLogger`.

- [#1412](https://github.com/evloghq/evlog/pull/1412) [`78471e3`](https://github.com/evloghq/evlog/commit/78471e303e5f06b65705f7e4e7f37d38533053d3) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `secrets` built-in now redacts URL parameters inside string values: `?access_token=`, `&password=` and `#token=` keep their name and have their value replaced, so a logged request URL or callback URL no longer carries the token in its query string or fragment.

## 3.0.0-beta.6

### Major Changes

- [#1307](https://github.com/evloghq/evlog/pull/1307) [`15c3978`](https://github.com/evloghq/evlog/commit/15c39783d1992e482cb8664676f1f2116901144b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/better-auth` defaults to privacy-first ID-only identification (`minimal: true`) and skips session lookups when no credential header is present (`skipWithoutCredentials: true`):

  - `identifyUser`, `createAuthMiddleware`, and `createAuthIdentifier` emit only `userId` by default (plus `auth.impersonatedBy` during admin impersonation), omit `user` unless `fields` is passed and `session` unless `session: true`, reject email-shaped IDs, and default `skipAnonymous` to `true`.
  - `createAuthMiddleware` and `createAuthIdentifier` skip calling `auth.api.getSession()` when neither `cookie` nor `authorization` is present with a non-empty value, recording `auth: { resolvedIn: 0, identified: false }` and invoking `onAnonymous`.

  To keep the 2.x behavior:

  ```ts
  createAuthMiddleware(auth, {
    minimal: false,
    skipWithoutCredentials: false,
  });
  ```

- [#1398](https://github.com/evloghq/evlog/pull/1398) [`3d90301`](https://github.com/evloghq/evlog/commit/3d90301a2ef10d43ad83fbbc105060465be4146b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Sentry drain opens issues by default: `issues` defaults to `true`, so every `error` or `fatal` wide event without a 4xx status also opens a Sentry issue with its stack and the event's trace.

  When another Sentry SDK such as `@sentry/node` is loaded (`globalThis.__SENTRY__` is set) and `issues` is unset, the drain sends no issues, so an error is not reported twice, and logs one line per process saying so. `issues: true` sends them anyway.

  To keep the 2.x output:

  ```ts
  createSentryDrain({ issues: false });
  ```

### Minor Changes

- [#1350](https://github.com/evloghq/evlog/pull/1350) [`e7d33bd`](https://github.com/evloghq/evlog/commit/e7d33bd312171f88932c350d9ebc7112fc1089ab) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds dynamic logger resolution to `evlog/ai`, cleans up Next.js Server Action events, and addresses follow-up fixes from PR [#1348](https://github.com/evloghq/evlog/issues/1348):

  - `createAILogger`, `createAIMiddleware`, and `createEvlogIntegration` now accept a resolver function (`() => RequestLogger | undefined`) in addition to a fixed `RequestLogger`. Module-level singleton models and agents can pass `() => useLogger()` and each concurrent request receives an isolated AI accumulator keyed by its active logger.
  - `evlog/next` `withEvlog(handler, { operation, source })` now emits clean Server Action wide events (`source: 'server-action'`, optional `operation` inferred from the handler name or option) without phantom HTTP `method: 'UNKNOWN'`, `path: '/'`, or `status: 200` fields.
  - Preserves `set.status` overrides in `evlog/elysia` when a handler returns a status-200 `Response`, raises peer dependency minimums to verified compatible versions (`@tanstack/start-client-core` from `^1.120.0` to `^1.170.39`, `nitropack` from `^2.10.0` to `^2.13.6`, and `react-router` from `>=7.0.0` to `>=7.9.0`; consumers on older versions should upgrade those dependencies or remain on the previous evlog release), and tightens the `evlog agents` block for Workers and `evlog doctor`.

- [#1383](https://github.com/evloghq/evlog/pull/1383) [`87899d0`](https://github.com/evloghq/evlog/commit/87899d03932b117dfa634b1174d816e16334c0c6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `include` and `exclude` now add up across config layers instead of being replaced, like `redact.paths`, `redact.patterns` and `sampling.keep`. A Nitro or Nuxt module that passes `exclude: ['/health']` to evlog keeps the routes `evlog.config.ts` already excludes, and a config that extends a preset keeps the preset's routes. A config that relied on its `include` list replacing the preset's now logs the routes of both. `evlog config` credits each route to the file that adds it.

- [#1255](https://github.com/evloghq/evlog/pull/1255) [`91eae97`](https://github.com/evloghq/evlog/commit/91eae976dd8de33da0c108b8102f4b34ce079440) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Error catalogs carry what a library needs to define its errors with evlog. An entry takes `data`, sent to the client like `createError({ data })`, and `meta`, kept on the definition for the code that throws or translates the error and never logged or sent. `defineErrorCatalog(prefix, map, { link })` sets the link of every entry that has none. `factory.is(error)` and `catalog.is(error)` narrow a caught error to the entries that built it, with `error.definition` pointing at its factory. `EvlogError#payload` returns the `data` an error was built with, and `formatError(error)` renders status, code, message, why, fix and link as plain text for a model. A templated `message` with a parameter named `data` still receives it, and that value is now also sent to the client as the error's payload.

  Every catalog and `defineError` factory now registers itself when its module is evaluated, shared by every installed copy of evlog, including one on another major. `findErrorDefinition(code)` returns the factory for a code, `listErrorDefinitions()` returns all of them, and `toErrorReference()` turns them into plain objects for a docs page or an `errors.json`. In development, evlog warns when two catalogs with different keys use the same prefix.

- [#1384](https://github.com/evloghq/evlog/pull/1384) [`cd54a00`](https://github.com/evloghq/evlog/commit/cd54a0037f0f31b24d89e64f9677e81a363edaa2) Thanks [@HugoRCD](https://github.com/HugoRCD)! - In development, the pretty output now puts an error record on the terminal tab with the Program Status Protocol (OSC 7501) when an event is at `error` or `fatal` level or has a `5xx` status: `3 errors, last: POST /api/checkout 402 PAYMENT_DECLINED: Card declined`. A terminal that reads the protocol shows it while another tab has focus, and one that does not ignores it. The record is only written when stdout is a terminal, and never under `CI`, `TERM=dumb`, or Vitest.

  `evlog/toolkit` exports what writes it, for an integration that reports to the tab too: `encodeProgramStatus`, `programStatusEnabled`, `errorStatus` and `isErrorWideEvent`.

- [#1352](https://github.com/evloghq/evlog/pull/1352) [`fcd9809`](https://github.com/evloghq/evlog/commit/fcd98090383c69792091db3e0522f6ab879edc01) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Exports `getLogger()` across all ALS-backed framework integrations, elevates returned 5xx wide events to `level: 'error'`, and hardens streaming response detection:

  - `evlog/next` (both the barrel and `createEvlog()`), `evlog/hono`, `evlog/express`, `evlog/fastify`, `evlog/elysia`, `evlog/nestjs`, `evlog/sveltekit`, `evlog/react-router`, and `evlog/orpc` now export `getLogger()`, matching Nitro/Nuxt's non-throwing `getLogger(event)` convention and avoiding React `rules-of-hooks` warnings in plain helpers.
  - Returned HTTP `5xx` responses (status >= 500) now automatically emit at `level: 'error'` across all HTTP framework integrations and Nitro v2/v3 plugins unless the handler explicitly called `log.setLevel()`. Because `error` events survive `log.discard()`, returned `5xx` responses are now retained even when `log.discard()` was called (unless downgraded with `log.setLevel()`). Returned `4xx` responses remain at `info` unless an error or warning was recorded.
  - `shouldDeferEmitForResponse()` no longer wraps responses solely because of `transfer-encoding: chunked` (such as proxied or SPA HTML responses) or when `content-encoding` is set, and `bindStreamingResponseLifecycle()` strips the hop-by-hop `transfer-encoding` header from the wrapped response.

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

- [#1305](https://github.com/evloghq/evlog/pull/1305) [`46357d1`](https://github.com/evloghq/evlog/commit/46357d1c359ac50b0773d6155f6b35037174c640) Thanks [@valuin](https://github.com/valuin)! - Sentry issues opened with `issues: true` now carry the wide event's fields in an `evlog` context: the error's `data`, `why`, `fix` and `cause`, and the request, user and business fields you set. Before, an issue showed only the error's name and message, and the rest was on the log. Fields the issue already carries elsewhere (timestamp, level, service, environment, version, trace and span ids, and `error.stack`) are left out, and `type` shows as `eventType`, or as `evlogType` when the event already has an `eventType` field (`_evlogType` when it has both, and so on). An `error` with its own `toJSON` shows what that method returns, as in the log.

- [#1392](https://github.com/evloghq/evlog/pull/1392) [`2d29668`](https://github.com/evloghq/evlog/commit/2d2966887047a57863ef34c10a7680cdd314a93e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Sentry drain can now send numeric wide-event fields as Sentry metrics with the new `metrics` option. `metrics: true` sends `durationMs`, and a list such as `['durationMs', 'cart.items']` sends the fields you name, each as a `distribution` in a `trace_metric` envelope after the logs. Fields whose name ends in `Ms` get the `millisecond` unit. The option is off by default because Sentry bills metrics separately, and metric failures never fail the batch.

- [#1396](https://github.com/evloghq/evlog/pull/1396) [`c497e56`](https://github.com/evloghq/evlog/commit/c497e5640cd45c0ce89cc7d3aca3875c1b225ee9) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Sentry drain now warns once per process, in development, when `issues` or `metrics` is unset: both default to `true` in evlog 3, and `metrics: true` sends `durationMs` only. Set them explicitly to silence it: `createSentryDrain({ issues: false, metrics: false })` keeps today's output. `metrics` now also accepts `false`. See [the migration guide](https://www.evlog.dev/reference/migrate-v3#sentry-issues-and-metrics-on-by-default).

- [#1399](https://github.com/evloghq/evlog/pull/1399) [`36be02a`](https://github.com/evloghq/evlog/commit/36be02a225c0d92140cd42bd3936a0079b8fa7b6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/sveltekit`: `evlog()` and `createEvlogHooks()` take a `respond` option. With `respond: false`, an `EvlogError` is still recorded on the wide event with its own status, but Kit builds the response, so the message your own `handleError` returns reaches the client and a page navigation gets the error page instead of JSON. The default, `true`, keeps answering an `EvlogError` with structured JSON and the error's status.

- [#1360](https://github.com/evloghq/evlog/pull/1360) [`c1edad2`](https://github.com/evloghq/evlog/commit/c1edad2344eb40a7937c3297b86dd93d32350fef) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Exports the remaining internal building blocks so external framework integrations and drain adapters have full parity with built-in ones:

  - `evlog/toolkit` now exports `flushPendingDrains`, `bindNodeResponseLifecycle`, `chunkSerialized`, `utf8ByteLength`, `toTraceContextId`, `TRACE_ID_PATTERN`, and `SPAN_ID_PATTERN`.
  - `evlog/toolkit/storage` now exports `createSharedEnterWithStorage`, `bindAsyncLocalStorage`, `clearAsyncLocalStorage`, `patchAsyncLocalStorageEnterWith`, `supportsAsyncLocalStorageEnterWith`, and the `AsyncLocalStorageLike` type for split-hook frameworks that bind with `enterWith()`.
  - `finish({ error })` in `createMiddlewareLogger()` now accepts `unknown` and records falsy thrown values (`0`, `''`, `null`, `false`, `undefined`) as errors while keeping structured fields on thrown objects.
  - `compactStackForStorage()` and `parseStackFrames()` now ignore non-string `stack` values instead of throwing a `TypeError` in development mode.

### Patch Changes

- [#1348](https://github.com/evloghq/evlog/pull/1348) [`0c37dde`](https://github.com/evloghq/evlog/commit/0c37dde2186ceaea23b02c9d49b04112858fe48e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fixes five real-world adoption rough edges and expands the agent guidance generated by `evlog agents`:

  - HTTP drains (`httpPost`) now default to `redirect: 'error'` so authorization headers are never forwarded across redirects (override via `redirect` on `HttpPostOptions`).
  - `evlog/next` `withEvlog()` now binds `noopLogger` and keeps structured `EvlogError` JSON serialization when `enabled: false`, so calling `useLogger()` never throws when logging is disabled.
  - `EvlogError#toString()` now checks `NO_COLOR`, `FORCE_COLOR`, and `process.stderr.isTTY` instead of emitting ANSI escape codes unconditionally on the server.
  - `evlog/elysia` now reads `responseValue.status` when a handler returns a `Response` object directly instead of falling back to `200`.
  - Widened optional `peerDependencies` floors (`next`, `react`, `@nuxt/kit`, `effect`, `hono`, `express`, `fastify`, `elysia`, `ai`, and others) so projects on recent minor releases do not get peer warnings or forced upgrades.
  - Updated the `evlog agents` `AGENTS.md` block to cover `log.fork()` for deferred work, `silent: true` vs `enabled: false` in tests, `audit.target.id` hygiene, and invoking the project-installed `evlog` binary.

- [#1382](https://github.com/evloghq/evlog/pull/1382) [`b8555eb`](https://github.com/evloghq/evlog/commit/b8555eb80dffe60a12476aae9504c7671c359f33) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `creditCard` redaction built-in no longer masks 16-digit numbers that fail the Luhn checksum, such as order numbers, timestamps and ids. It also leaves trace-correlation fields (`traceId`, `spanId`, `parentSpanId`, `trace_id`, `span_id`, `parent_span_id`, `traceparent`) alone when their value has a trace-id format, so an OpenTelemetry span id made only of digits (about 1 in 1,844) is no longer masked to `****5899`. Explicit `paths` and custom `patterns` still apply to those fields.

- [#1397](https://github.com/evloghq/evlog/pull/1397) [`caaac21`](https://github.com/evloghq/evlog/commit/caaac219e813074cb1741397d29b164b299949ef) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Datadog drain now detects `git.repository_url` on GitHub Actions (`GITHUB_SERVER_URL` + `GITHUB_REPOSITORY`) and Vercel (`VERCEL_GIT_PROVIDER` + `VERCEL_GIT_REPO_OWNER` + `VERCEL_GIT_REPO_SLUG`), so Datadog's source code integration works without configuration there. The `repositoryUrl` option and `DD_GIT_REPOSITORY_URL` still take precedence.

- [#1395](https://github.com/evloghq/evlog/pull/1395) [`3cd26a5`](https://github.com/evloghq/evlog/commit/3cd26a5e0a1af4136c4113fd428949eef5f0c0a6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Datadog drain no longer sends client errors to Error Tracking. A thrown 404, 401 or validation 400 at `error` level keeps its error status and its `evlog.error`, but no longer gets the root `error.*` attributes, so it no longer opens an Error Tracking issue. The drain also tags logs with `git.commit.sha` (from the event's `commitHash`, or the new `commitSha` option / `DD_GIT_COMMIT_SHA`) and `git.repository_url` (new `repositoryUrl` option / `DD_GIT_REPOSITORY_URL`), so Datadog's source code integration can show code snippets in Error Tracking.

- [#1390](https://github.com/evloghq/evlog/pull/1390) [`43a3425`](https://github.com/evloghq/evlog/commit/43a34257679bb1dbc2e1f9615e0d978f5eca1750) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Datadog drain now sets the root `error.kind`, `error.message` and `error.stack` attributes on `error` and `fatal` events, from the wide event's `error.name`, `error.message` and `error.stack`. Datadog's Error Tracking for Logs only reads these root attributes, so error logs from evlog now show up there. The nested `evlog.error` copy is unchanged, and logs at other levels get no root `error`. `resolveDatadogError(event)` is exported from `evlog/datadog` for custom drains.

- [#1261](https://github.com/evloghq/evlog/pull/1261) [`0ba0b63`](https://github.com/evloghq/evlog/commit/0ba0b638b032cc9008524ca550fb31468fa8e6b8) Thanks [@HugoRCD](https://github.com/HugoRCD)! - HTTP drains no longer put the backend's response body in a delivery error. Some backends echo the credential they rejected, such as the OpenTelemetry Collector's `bearertokenauth` answering a wrong token with `401 ... Bearer <token>`, so the token was printed with the `[evlog/<name>] Failed to send events` error. Errors now read `OTLP API error: 401 Unauthorized`, with the status and status text only. To read the body while debugging, set `EVLOG_DRAIN_ERROR_BODY=1` in `process.env` (runtimes without `process`, such as browsers, always leave it out): every HTTP drain then appends its first 200 characters to the error, as before.

- [#1385](https://github.com/evloghq/evlog/pull/1385) [`219ca50`](https://github.com/evloghq/evlog/commit/219ca501ab5056e9aeabc4e0d5c4a1643954b0cf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/elysia` supports Elysia 2. The plugin passes hook scopes the way the installed major expects, so Elysia 2 no longer prints the `{ as: scope }` deprecation warning, and `log` stays typed in route handlers on both majors. The `elysia` peer range now accepts Elysia 2 prereleases, so installing next to `elysia@2.0.0-rc.x` no longer fails with a peer conflict.

- [#1402](https://github.com/evloghq/evlog/pull/1402) [`076348b`](https://github.com/evloghq/evlog/commit/076348bbf865a4e793456080a1bb2e8ccdb31bcc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/eve` now sends a turn's wide event before the turn moves on when the agent runs on a serverless platform (Vercel, Netlify, AWS Lambda, Cloudflare Workers). Before, a batched drain held the event for `batch.intervalMs` with nothing keeping the function alive, so a frozen or recycled instance could lose it, and evlog warned that events waited longer than `batch.intervalMs`. Session events sent on `session.ended` get the same delivery. Long-running servers keep batching on the drain's own interval.

- [#1349](https://github.com/evloghq/evlog/pull/1349) [`e227615`](https://github.com/evloghq/evlog/commit/e227615bf979f1a371a062eec02df4f26e2c5d2a) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `signed()` now serializes events with `JSON.stringify` semantics (dropping `undefined` object keys, converting `undefined` array elements to `null`, applying `toJSON`, and sorting keys), so an untouched audit event signed in memory produces the same HMAC signature or hash-chain digest after a JSON round-trip through `createFsDrain()` or another JSON drain.

  Before, optional audit fields such as `changes`, `causationId`, `correlationId`, and `prevHash` on the first hash-chain event were signed as `undefined` keys, which JSON serialization dropped on write, causing recomputed signatures and hashes on read-back rows to mismatch. Audit `idempotencyKey` derivation is unchanged.

- [#1381](https://github.com/evloghq/evlog/pull/1381) [`569bf0b`](https://github.com/evloghq/evlog/commit/569bf0b12560b0afd3ef054706896c5196dac83c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Keep fs drain files under `maxSizePerFile`. The size check ran before the append, so a file could overshoot the limit by up to one batch. The drain now rotates to the next suffixed file when the batch would push the current file past the limit. Only a single batch larger than the limit, written to an empty file, still exceeds it.

- [#1250](https://github.com/evloghq/evlog/pull/1250) [`13874cc`](https://github.com/evloghq/evlog/commit/13874ccb56237e042ad5769f595035b47313ec4c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - A route glob ending in `/**` now also matches its base path: `/mcp/**` matches `/mcp` and `/mcp/` as well as every path below them, and still not `/mcpx`. This applies to `routes`, `include`, `exclude`, `sampling.keep` path conditions and the Better Auth `include`/`exclude`. A request to `/mcp` under `routes: { '/mcp/**': { service: 'mcp' } }` now gets the `mcp` service instead of the default, and an `exclude` such as `/api/_content/**` now skips `/api/_content` too.

- [#1353](https://github.com/evloghq/evlog/pull/1353) [`29bd4fe`](https://github.com/evloghq/evlog/commit/29bd4fea331ce01a281afe74931f42cc4996611d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - - Restores `include`/`exclude` filtering (preserving `log.audit()` on filtered handlers), `routes` service overrides (`getServiceForPath`), and plugin `onRequestStart`/`onRequestFinish` lifecycle hooks for `evlog/next` handlers called without a `Request`.
  - Clarifies in `evlog agents` guidance that standalone Cloudflare Workers deferred loggers must record errors with `log.error(error)` and call `log.emit()` in `finally`.

- [#1351](https://github.com/evloghq/evlog/pull/1351) [`9a37c01`](https://github.com/evloghq/evlog/commit/9a37c01896f4b878bb615fca504d42a9a11a06cf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Nitro 2 and 3 honor `redact: false` in production. Omit it to keep production redaction on.

  Nuxt and Nitro preserve drain settings in `runtimeConfig`. For example, `runtimeConfig.evlog.fs.maxFiles` now limits how many files you keep even when you pass `dir` directly or set `EVLOG_FS_DIR`.

- [#1415](https://github.com/evloghq/evlog/pull/1415) [`f5fa461`](https://github.com/evloghq/evlog/commit/f5fa4611f91a4efe7fccf9257e68ef31c67b9447) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Nuxt module no longer imports `nitropack/runtime` or h3 v1 on Nitro v3. On Nuxt 5 it registers Nitro v3 versions of its client ingest route, stream discovery route and browser-config plugin, so apps no longer need `nitroLegacy: true` for evlog.

- [#1375](https://github.com/evloghq/evlog/pull/1375) [`33488a2`](https://github.com/evloghq/evlog/commit/33488a2a3a629aaaac105dcf79568fe3673c0459) Thanks [@onmax](https://github.com/onmax)! - Nuxt 5 apps can install evlog without peer warnings for `@nuxt/kit` or `ofetch`. Only evlog's build needs the `FetchError` type from `ofetch`.

- [#1340](https://github.com/evloghq/evlog/pull/1340) [`4b2cedf`](https://github.com/evloghq/evlog/commit/4b2cedfdc58433fea05ee01deca2a3751b64a820) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `evlog` command now fetches the `@evlog/cli` version released with your `evlog` version when the CLI is not installed, instead of whatever is latest. The fetch runs outside your lockfile, so a new CLI release no longer reaches projects pinned to an older `evlog`.

- [#1304](https://github.com/evloghq/evlog/pull/1304) [`79bac5e`](https://github.com/evloghq/evlog/commit/79bac5ee9c0d1674652b6d9812a78a45732d9321) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The pretty terminal output prints everything under `error:` in one column. The location, the code snippet, `Code`, `Why`, `Fix`, `More`, `Caused by` and the stack were printed against the tree line, with empty tree lines between them. They are now indented under the message, with the snippet's line numbers in the same column and no empty line.

  ```
    ├─ error: Payment failed
    │     at handler (server/api/checkout.post.ts:42)
    │   ❯ 42 ┃   throw createError({ message: 'Payment failed', ... })
    │     Why: Card declined by issuer
    │     Fix: Try a different payment method
    ├─ user: id=usr_123
  ```

- [#1391](https://github.com/evloghq/evlog/pull/1391) [`f425e88`](https://github.com/evloghq/evlog/commit/f425e889d7a87e99cfba0908f545bc220179a920) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Sentry error events sent with `issues: true` now carry `mechanism: { type: 'generic', handled: true }` on the exception, the default the Sentry SDK sets for `captureException`. Issues from evlog now show as handled in Sentry instead of having no handled flag. Grouping does not change.

- [#1351](https://github.com/evloghq/evlog/pull/1351) [`9a37c01`](https://github.com/evloghq/evlog/commit/9a37c01896f4b878bb615fca504d42a9a11a06cf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Vite plugin initializes `evlog/client` before your app starts in development and production. Browser events now follow your console and transport settings from the first call.

## 3.0.0-beta.5

### Minor Changes

- [#1243](https://github.com/evloghq/evlog/pull/1243) [`a5a4e05`](https://github.com/evloghq/evlog/commit/a5a4e056f582a7ed6a38f8c4dc725249ac13eda9) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adds `getLogger(event?)`, which returns the request logger of a Nitro or Nuxt request, or `undefined` where `useLogger()` throws: evlog is not installed, or, without `event`, Nitro's async context holds no request. Import it from `evlog`, `evlog/nitro` or `evlog/nitro/v2`. Libraries use it to enrich the request's wide event when one exists and fall back to their own logger otherwise.

- [#1243](https://github.com/evloghq/evlog/pull/1243) [`a5a4e05`](https://github.com/evloghq/evlog/commit/a5a4e056f582a7ed6a38f8c4dc725249ac13eda9) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The OTLP adapter's semantic convention attributes now include the MCP attributes from the OpenTelemetry GenAI conventions when the wide event carries them as nested fields: `mcp.method.name`, `mcp.session.id`, `mcp.protocol.version`, `mcp.resource.uri`, `gen_ai.operation.name`, `gen_ai.tool.name`, `gen_ai.prompt.name`, `jsonrpc.request.id`, `rpc.status_code` and `error.type`. A field set as `{ mcp: { method: { name: 'tools/call' } } }` now reaches the `'json'` record shape as `mcp.method.name` too.

- [#1243](https://github.com/evloghq/evlog/pull/1243) [`a5a4e05`](https://github.com/evloghq/evlog/commit/a5a4e056f582a7ed6a38f8c4dc725249ac13eda9) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/toolkit` now exports `getRedactConfig()`, the redaction policy `initLogger()` resolved. An integration that captures values before setting them, such as a tool's arguments it truncates, redacts them with the app's rules. `getRedactConfig()` returns only the global policy, and `undefined` when `initLogger()` has redaction off. A `redact` option given to one middleware, such as Hono's `evlog({ redact })`, is not included. Guard it: `const config = getRedactConfig()`, then `config ? redactEvent(fields, config) : fields`.

## 3.0.0-beta.4

### Minor Changes

- [#1154](https://github.com/evloghq/evlog/pull/1154) [`26a564c`](https://github.com/evloghq/evlog/commit/26a564c8ec7367ad5cd0262fe10d1b80b623acd5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog logs --source vercel` reads the linked Vercel project's runtime logs, where evlog prints one JSON line per event, with every view and filter. It reads through the Vercel API-key connector that `logs.vercel.connector` names in `evlog.config.ts`; with none configured it fails with `cli.LOGS_VERCEL_NO_CONNECTOR` and points at `npx evlog setup vercel`. The CLI authenticates with the project's OIDC token from your `vercel login`, so no token goes in an env var, and reads are pinned to the linked project.

  `npx evlog setup vercel` sets it up once: it links the project if needed, lists the team's API-key connectors and asks which one to use, or creates one under a name you give, attaches it to the project, and writes the choice to `evlog.config.ts`. An existing config only gains the setting when it names no connector, and setup prints the lines it added. Without a terminal, pass `--connector vercel/mcp`, or `--connector vercel/evlog --create` to create it; a run with neither stops and lists the team's connectors. `--json` reports the config file and what setup did to it as `config: { file, state }`.

- [#1194](https://github.com/evloghq/evlog/pull/1194) [`e343b43`](https://github.com/evloghq/evlog/commit/e343b438f1b6173bcf36f946d341874cbe36d8da) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/toolkit` exports `redactEvent` and `resolveRedactConfig`, so an integration can redact a value with the same rules as the logger before it shortens or transforms it. Pass the result of `resolveRedactConfig(redact)` to `redactEvent`, which returns a redacted copy:

  ```ts
  import { redactEvent, resolveRedactConfig } from "evlog/toolkit";

  const config = resolveRedactConfig(true);
  const safe = config ? redactEvent({ output }, config) : { output };
  ```

### Patch Changes

- [#1219](https://github.com/evloghq/evlog/pull/1219) [`9a029e9`](https://github.com/evloghq/evlog/commit/9a029e959a9c2ab2d784f5c0466061c2055343d5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `log.set()`, `createLogger()` and `log.emit()` no longer copy-walk their fields when they hold no `Error`. A cheaper check that copies nothing runs first and the full walk only starts when it finds an `Error` or nesting deeper than 16 levels. The output is unchanged.

- [#1222](https://github.com/evloghq/evlog/pull/1222) [`608239c`](https://github.com/evloghq/evlog/commit/608239c317f7fd26f571f964eeaa03025110be2f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Request loggers created by the framework integrations no longer register each emitted event in a global `WeakMap` to track the late `log.set({ gen_ai })` window, and `finish` only copies the context for tail sampling when a `keep` hook or plugin is set. Behavior is unchanged; building a request's wide event costs about a third less CPU.

- [#1179](https://github.com/evloghq/evlog/pull/1179) [`e09968c`](https://github.com/evloghq/evlog/commit/e09968c963e2e2d8c81c575c1166ffb88b413aa7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `EvlogLogsConfig` accepts `source: 'auto' | 'files' | 'vercel'`, the store `evlog logs` reads when no `--source` is passed.

- [#1218](https://github.com/evloghq/evlog/pull/1218) [`04c2720`](https://github.com/evloghq/evlog/commit/04c27202dc90b0dc3cf3b0d6318bcdbb604fffe6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createDrainPipeline` costs less CPU and shorter garbage-collection pauses while its backend falls behind.

  - A push into a full buffer drops the oldest event in constant time. It used to copy the whole buffer: about 5 µs per event at the default `maxBufferSize` of 1,000 and 94 µs at 20,000, against 0.2 µs and 0.4 µs now.
  - The pipeline no longer keeps a lookup table of every held event. With the buffer full, each minor garbage collection took about twice as long as in 2.36.0; it is back to the 2.36.0 duration.

  Which events are delivered or dropped is unchanged.

## 3.0.0-beta.3

### Major Changes

- [#1111](https://github.com/evloghq/evlog/pull/1111) [`c3cf3e1`](https://github.com/evloghq/evlog/commit/c3cf3e1f9145d740961e963b0b8d5dd0db333695) Thanks [@HugoRCD](https://github.com/HugoRCD)! - A second `log.error()` on the same request or job logger now replaces the first error instead of merging into it. Before, the event took the second error's `message` and `code` but kept fields only the first had, such as its `fix` or `cause`, so it described neither error. Fields you set on `error` yourself with `log.set()`, or through the `error()` context argument, are kept.

  To keep both failures, record the earlier one under its own key: `log.set({ receipt: { error } })`.

- [#1002](https://github.com/evloghq/evlog/pull/1002) [`8d0cbde`](https://github.com/evloghq/evlog/commit/8d0cbde8277b31418479be3f8bf4eba7918ceb88) Thanks [@HugoRCD](https://github.com/HugoRCD)! - On macOS and Linux, the file system drain (`evlog/fs`) creates its directories with mode `0700` and its log files with mode `0600`, so only the account that runs the app can read the events. Before, both followed the process umask, usually `0755` and `0644`, which let every account on the machine read them. Windows is unchanged: Node applies only the write bit there, so the files keep the permissions inherited from their folder.

  A directory or file that already exists keeps its mode. Run `chmod -R go= .evlog` to restrict logs written before the upgrade. Another account can no longer open the new files. A log shipper running as its own user should run as the app's account, or receive the events through an HTTP drain. A container running as root that writes into a bind-mounted project on Linux now leaves files your own account cannot read: run it with `--user "$(id -u):$(id -g)"`.

- [#1131](https://github.com/evloghq/evlog/pull/1131) [`8219cdf`](https://github.com/evloghq/evlog/commit/8219cdf6628defe43083a69df65f6363dd8f7144) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The AI block on wide events moves from `ai` to `gen_ai`, for `evlog/ai` and `@evlog/eve`. Fields take the OpenTelemetry GenAI semantic convention names where the conventions define one (`gen_ai.request.model`, `gen_ai.provider.name`, `gen_ai.usage.input_tokens`, `gen_ai.usage.cache_read.input_tokens`, `gen_ai.response.finish_reasons`), and evlog's own fields sit under the same key in snake_case (`gen_ai.calls`, `gen_ai.usage.cost`, `gen_ai.usage.estimated_cost`, `gen_ai.tools[].duration_ms`). `AILogger.getMetadata()` and `onUpdate` return the same shape. eve turn events also carry `gen_ai.conversation.id`, `gen_ai.agent.name` and `gen_ai.operation.name`.

  Migrate queries, dashboards and alerts: `ai.model` becomes `gen_ai.request.model`, `ai.inputTokens` becomes `gen_ai.usage.input_tokens`, `ai.costUsd` becomes `gen_ai.usage.cost`, `ai.estimatedCost` becomes `gen_ai.usage.estimated_cost`, and `ai.finishReason` becomes the array `gen_ai.response.finish_reasons`. The full table is on the AI SDK metadata page. The OTLP drain now sends `gen_ai.usage.cache_write.input_tokens` instead of `gen_ai.usage.cache_creation.input_tokens`.

- [#1038](https://github.com/evloghq/evlog/pull/1038) [`fb90d8a`](https://github.com/evloghq/evlog/commit/fb90d8a57e3752cf720a4c9dd37ad5cd34da9433) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Three optional peer ranges stop at the majors evlog is tested on:

  - `@nestjs/common` and `@nestjs/core` go from `>=11.2.8` to `^11.2.8 || ^12.0.0`.
  - `react-router` goes from `>=7.18.5` to `^7.18.5 || ^8.0.0`.
  - `hono` goes from `>=4.13.12` to `^4.13.12 || ^5.0.0-rc.1`. `evlog/hono` runs on Hono 4 and on the Hono 5 release candidates. Hono 5 calls `app.onError` as middleware, `(c, next)` with the error on `c.error`, so update your own error handler when you move to it.

  NestJS 13, React Router 9 and Hono 6 now produce a peer warning until a release of evlog adds them.

- [#1134](https://github.com/evloghq/evlog/pull/1134) [`6e1b1ac`](https://github.com/evloghq/evlog/commit/6e1b1aca76ba20ed1fad78bf47c49226b8f83afc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Removes the `evlog/eve` entry point. Install `@evlog/eve`, replace `agent/hooks/evlog.ts` (`defineEvlogHook(config)`) with `agent/extensions/evlog.ts` (`export default evlog(config)` from `@evlog/eve`), and import `useLogger` from `@evlog/eve/logger`. The migration guide lists the removed options.

  `evlog/toolkit` adds `onErrorCreated(listener)`, called with every `EvlogError` as it is built, and `createMiddlewareLogger().finish()` accepts `durationMs` for an integration that knows when the work started.

### Minor Changes

- [#1036](https://github.com/evloghq/evlog/pull/1036) [`9663cdd`](https://github.com/evloghq/evlog/commit/9663cdd360c0abd07f8ded504ff243a13ce5e419) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Better Stack adapter now sends a `message`, as Better Stack's own `@logtail/node` client does. Live tail headlines a line with it and Better Stack builds `_pattern` from it, so request events now group by route. An event without `message` gets the headline the pretty console prints, followed by the error message, for example `POST /api/checkout 402 in 104ms Payment failed`. An event with nothing to headline gets no `message`. A `message` already on the event, from a tagged log or `log.set({ message })`, is sent unchanged.

- [#1020](https://github.com/evloghq/evlog/pull/1020) [`a3385c7`](https://github.com/evloghq/evlog/commit/a3385c73a1243ae4284d2ff5fca41da9e67b8704) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/fastify` attaches the request logger to `request.evlog`, typed as `ForkableLogger`, so `request.evlog.set()`, `.fork()` and `.audit()` type-check. Fastify types `request.log` as its own logger, and a module augmentation cannot change the type of an existing property: `request.log.set()` failed with TS2339 even though it worked at runtime, and with `skipLibCheck: false` the published declarations reported TS2717. `request.log` still holds the evlog logger at runtime, so existing code keeps working. On a route that `include` or `exclude` filters out, or with `enabled: false`, `request.evlog` accepts every call and emits nothing. On `@nestjs/platform-fastify`, `evlog/nestjs` sets `request.evlog` the same way.

- [#1110](https://github.com/evloghq/evlog/pull/1110) [`e2ac261`](https://github.com/evloghq/evlog/commit/e2ac2610ae5605469ef7794d7c787d4cdbc11b08) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `errorHandler: false` to the `evlog/nuxt`, `evlog/nitro` and `evlog/nitro/v2` modules. evlog's Nitro error handler is then not registered, so your own Nitro `errorHandler` or the framework's default answers errors. The framework default can include the error's `data`, which carries `why`, `fix` and `link`, for example in development, so set your own `errorHandler` when they must stay private. Errors still reach the wide event. The default is unchanged.

- [#1119](https://github.com/evloghq/evlog/pull/1119) [`854529a`](https://github.com/evloghq/evlog/commit/854529a9206adf0ffa0bc1cf7e308057c3e9089c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Nitro v3, Nitro v2 and Nuxt: the request logger now has `log.fork(label, fn)`, and `useLogger()` works without the event.

  `log.fork()` runs background work under a forked logger, passed to `fn`, that emits its own wide event with `operation` and `_parentRequestId`. The child goes through the `evlog:enrich` and `evlog:drain` hooks like the request event, and is registered with `waitUntil` where the runtime provides one:

  ```ts
  export default defineEventHandler(async (event) => {
    const log = useLogger(event);
    log.fork("send_receipt", async (child) => {
      child.set({ receipt: { sent: true } });
      await sendReceipt();
    });
    return { ok: true };
  });
  ```

  With Nitro's request context turned on (`experimental: { asyncContext: true }` in `nitro.config.ts`, or `nitro.experimental` in `nuxt.config.ts`), `useLogger()` with no argument returns the current request logger, so services can reach it without the event. Without the flag it throws an error that names it. `useLogger(event)` is unchanged and works on every runtime.

- [#1067](https://github.com/evloghq/evlog/pull/1067) [`b8eb0de`](https://github.com/evloghq/evlog/commit/b8eb0deacf2b9b2095e7cbdecc810eb6058ba1c4) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Nuxt and Nitro now run the request hooks of evlog plugins. A plugin listed in `plugins` of `evlog.config.ts` gets `extendLogger` and `onRequestStart` when the request logger is created, and `onRequestFinish` after the wide event is emitted, with the status, duration and error. Before, those apps ran only a plugin's `enrich`, `drain` and `keep`, so a plugin such as `createOtelPlugin()` from `evlog/otel` did nothing there.

  ```ts
  // evlog.config.ts
  import { defineEvlog } from "evlog";
  import { createOtelPlugin } from "evlog/otel";

  export default defineEvlog({ plugins: [createOtelPlugin()] });
  ```

- [#1099](https://github.com/evloghq/evlog/pull/1099) [`3f0ba6b`](https://github.com/evloghq/evlog/commit/3f0ba6b3631a6f008635236dd40b62aaf7632b45) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `evlog/nuxt` module takes `client: false` for server-only apps: `evlog: { client: false }` in `nuxt.config.ts` skips the browser plugin, the client auto-imports (`log`, `setIdentity`, `clearIdentity`, `setMinLevel`) and `runtimeConfig.public.evlog`. The Nitro plugin, the error handler and the server auto-imports (`useLogger`, `log`, `createEvlogError`) stay registered, and `createEvlogError` and `parseError` stay auto-imported in app code. The default, `true`, keeps the current behavior.

- [#1066](https://github.com/evloghq/evlog/pull/1066) [`cc213da`](https://github.com/evloghq/evlog/commit/cc213dafc19c1062e5d1008edba68a8d2a71f2c0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/otel`. `createOtelPlugin()` reads the OpenTelemetry span active when a request starts and sets `traceId` and `spanId` on that request's wide event, so the OTLP drain links the log record to its trace.

  ```ts
  import { createOtelPlugin } from "evlog/otel";

  app.use(evlog({ plugins: [createOtelPlugin()] }));
  ```

  `@opentelemetry/api` is a new optional peer at `>=1.9.0 <2`, which covers apps on OpenTelemetry JS SDK 2 and SDK 3. evlog adds no runtime dependency, and an app that does not import `evlog/otel` does not load `@opentelemetry/api`. The plugin runs on every integration with a `plugins` option, and on Nuxt and Nitro from the `plugins` of `evlog.config.ts`.

- [#1044](https://github.com/evloghq/evlog/pull/1044) [`e1e6dfe`](https://github.com/evloghq/evlog/commit/e1e6dfe36296bb8454e238163343abe60d27e1ea) Thanks [@Mystery01092000](https://github.com/Mystery01092000)! - `createRequestLogger()` now accepts `operation` in its options and puts it on the wide event, so a task, queue worker or cron job can name itself at creation time: `createRequestLogger({ operation: 'billing:sync', requestId })`. It is the same field `log.fork()` sets on a child. Before, the option was not part of `RequestLoggerOptions` and a cast that passed it was silently dropped.

- [#1045](https://github.com/evloghq/evlog/pull/1045) [`2d1e756`](https://github.com/evloghq/evlog/commit/2d1e7565d203604ae77132bbd4428d707c52a17a) Thanks [@Mystery01092000](https://github.com/Mystery01092000)! - Add `sampling.minLevel`, a severity floor for wide events. `initLogger({ sampling: { minLevel: 'warn' } })` drops trace, debug and info wide events before sampling, from request loggers and from standalone `createLogger()` loggers such as jobs and workflows, and a `sampling.keep` rule or `keep` callback cannot bring them back. `error` and `fatal` events, and audit events, always pass this floor (error events still follow `sampling.rates`; fatal events are always kept). It works everywhere `sampling` is accepted: `initLogger()`, `evlog.config.ts`, the Nuxt and Nitro `evlog` options, the Vite plugin and Next.js. The top-level `minLevel` is unchanged and still applies to the `log` API only.

- [#1112](https://github.com/evloghq/evlog/pull/1112) [`cc25f54`](https://github.com/evloghq/evlog/commit/cc25f54107daf42aef9bec7566c432c5f330a70f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/workers`: the logger `withEvlog` passes to the handler now has `log.fork(label, fn)`. Workers has no `useLogger()`, so `fn` receives the forked logger as its argument. The child emits its own wide event with `operation` and `_parentRequestId`, and the fork is registered with `ctx.waitUntil`:

  ```ts
  export default withEvlog(async (request, env, ctx, log) => {
    log.fork("send_receipt", async (child) => {
      child.set({ receipt: { orderId } });
      await sendReceipt(orderId);
    });
    return Response.json({ ok: true });
  });
  ```

  The toolkit's `forkBackgroundLogger` now runs without `storage`, for an integration without `AsyncLocalStorage`, and passes the forked logger to `fn` in every case.

### Patch Changes

- [#1005](https://github.com/evloghq/evlog/pull/1005) [`b1a2570`](https://github.com/evloghq/evlog/commit/b1a25706ed2d9ec1a251c3da957f316710ee4afd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Split adapter batches at each provider's documented per-request limits. A batch above a limit was sent as one request and rejected (usually `413`), and the pipeline dropped it. It is now sent as several requests that each fit:

  - Datadog: 1000 entries and 5 MB uncompressed per request (the byte cap is new).
  - Sentry: 100 logs and 1 MiB of log payload per envelope (the byte cap is new).
  - Axiom: 10,000 events per request.
  - Better Stack: 10 MiB per request.
  - PostHog `mode: 'events'`: request bodies under 20 MB on `/batch/`.

  Batches within the limits send the same single request as before. Retry behavior is unchanged: the drain path keeps its default retries and the pipeline path sends one attempt unless `retries` is set. A single event larger than the limit is still sent on its own, so the provider decides what to do with it.

- [#1060](https://github.com/evloghq/evlog/pull/1060) [`fb3df82`](https://github.com/evloghq/evlog/commit/fb3df82526dc7402c5d0aff663c78dac6721bfc3) Thanks [@orshih6](https://github.com/orshih6)! - `auditDiff` now reports changes to `Date`, `Set`, `Map` and `RegExp` fields as a `replace` (a `Date` is compared by timestamp, so an equal one emits nothing). Patch paths are now valid RFC 6901 JSON Pointers: `~` and `/` in keys are escaped as `~0` and `~1`, and operations on the root value use `''` instead of `'/'`. `redactPaths` still matches keys that contain `/` or `~`.

- [#1042](https://github.com/evloghq/evlog/pull/1042) [`79882a2`](https://github.com/evloghq/evlog/commit/79882a2536fef4df8329817219062b843748adc1) Thanks [@onmax](https://github.com/onmax)! - The `creditCard` built-in no longer masks the digit groups of a UUID. A path such as `/api/orders/00000000-0000-4000-8000-000000000000` used to come out as `/api/orders/****4000-****0000`; it is now left as is. Card numbers written with spaces, hyphens or no separator are still masked to `****1111`.

- [#1103](https://github.com/evloghq/evlog/pull/1103) [`b5ed6cd`](https://github.com/evloghq/evlog/commit/b5ed6cdb6f82f5d5dc9aa2188cf8ed960242fc48) Thanks [@HugoRCD](https://github.com/HugoRCD)! - A custom error's own `toJSON` now decides how its `data` and `internal` fields are logged. A value it rewrites, such as `data: '[REDACTED]'`, is logged as rewritten, and a value it sets to `undefined` is not logged. Before, only a key that `toJSON` left out was hidden, and a rewritten value was logged raw. `EvlogError` is unchanged: logs keep its `internal`.

- [#1101](https://github.com/evloghq/evlog/pull/1101) [`84873d5`](https://github.com/evloghq/evlog/commit/84873d5c1b38d550ff7ef6213f93736b21338adc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `evlog` executable runs from a directory whose `package.json` does not parse. Before, it stopped with `ERR_INVALID_PACKAGE_CONFIG` before reaching the CLI.

- [#1011](https://github.com/evloghq/evlog/pull/1011) [`6ab90fd`](https://github.com/evloghq/evlog/commit/6ab90fd2a824e1ac2234d6266bc50699e3728b48) Thanks [@adelrodriguez](https://github.com/adelrodriguez)! - Type `log.fork()` as always present on the request logger that an integration attaches: `c.get('log')` on Hono, `req.log` on Express and NestJS, `log` in Elysia handlers, `context.get(loggerContext)` on React Router and `context.log` on oRPC. Before, `fork` was optional there, so `c.get('log').fork(...)` failed a strict type check and needed `fork!` or `fork?.`. The new `ForkableLogger` type from `evlog` describes this logger, for example in SvelteKit's `App.Locals`. `useLogger()` still returns `AuditableLogger` with an optional `fork`, because inside `log.fork()` work it returns the forked logger, which has no `fork`.

- [#1108](https://github.com/evloghq/evlog/pull/1108) [`af7f8b4`](https://github.com/evloghq/evlog/commit/af7f8b4d278f51f469d5a4c7b09c56b26b355c2b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix the fs drain losing events when `maxFiles` and `maxSizePerFile` are both set. Once cleanup deleted the day's unsuffixed file (`2026-03-14.jsonl`), the next write recreated it, and because that file sorts oldest, the same cleanup deleted it straight away, so every later event that day was lost. The drain now appends to the day's newest file and rotates to the next index from there.

- [#1117](https://github.com/evloghq/evlog/pull/1117) [`66b1ed7`](https://github.com/evloghq/evlog/commit/66b1ed7063be0f3d50489751f7ade14600033b6d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The AI section of pretty output (`gen_ai.usage`, `gen_ai.tools`, `gen_ai.response`, ...) now loads on demand with the pretty-error formatter, so production bundles no longer contain it: about 3.6 kB minified and 1 kB gzipped less for an app that calls `initLogger()` and `log`. Pretty output is unchanged once it has loaded. An event with `gen_ai` logged in the same tick as `initLogger()` prints as soon as it has, and if the process exits before that, `gen_ai` prints as a plain field.

- [#1116](https://github.com/evloghq/evlog/pull/1116) [`99c6610`](https://github.com/evloghq/evlog/commit/99c66109e60f9e65e7f3f98b7ef089bb06286723) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The pretty-error formatter (the `Why:` / `Fix:` / code-frame block in pretty output) now loads on demand with a dynamic `import()`, so production bundles no longer contain it: about 3.7 kB minified and 600 B gzipped less for an app that calls `initLogger()` and `log`. Pretty output is unchanged once the formatter has loaded. An error logged in the same tick as `initLogger()` prints as soon as it has, and if the process exits before that, it prints with the error message only.

- [#1115](https://github.com/evloghq/evlog/pull/1115) [`bfec97f`](https://github.com/evloghq/evlog/commit/bfec97f4345272b3570e88fe30ba633e6dfa8e59) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Framework entries (`evlog/hono`, `evlog/express`, `evlog/next`, `evlog/nitro`, `evlog/nuxt`, `evlog/workers`, ...) and `evlog/toolkit` no longer load the audit helpers (`withAudit`, `signed`, `auditDiff`, `auditOnly`, `auditEnricher`, `mockAudit`). Without a bundler, each of those entries now loads about 15 kB less from `dist/` (about 5 kB gzipped). `log.audit()` works as before, and the root `evlog` entry still exports every audit helper.

- [#1072](https://github.com/evloghq/evlog/pull/1072) [`9aba917`](https://github.com/evloghq/evlog/commit/9aba91729960585f4e6f2f8279a1d2f344341881) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createDrainPipeline` from `evlog/pipeline`, and the `AuditActor` and `AuditFields` types from `evlog`, show their documentation again in the published types and in editor hovers. Each doc block sat directly on top of another one, so TypeScript attached it to nothing. `createDrainPipeline` gets its description and usage example back, `AuditActor` the meaning of each actor field, and `AuditFields` the description of each reserved audit field.

- [#1035](https://github.com/evloghq/evlog/pull/1035) [`6a5f8ab`](https://github.com/evloghq/evlog/commit/6a5f8ab3a48df514bf946a98398be59b2e33c11d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Nitro plugin (`evlog/nitro` and `evlog/nitro/v2`, so the Nuxt module too) no longer clears a drain that another Nitro plugin set with `initLogger({ drain })`. Nitro does not await plugins, so evlog's plugin finished after a synchronous plugin and reset the global drain. Request events still reached `evlog:drain` hooks, but standalone loggers (`createLogger`, or `createRequestLogger` in a scheduled task or queue worker) drained nowhere. The drain registered before evlog's plugin settles is now kept.

- [#1080](https://github.com/evloghq/evlog/pull/1080) [`beb0f47`](https://github.com/evloghq/evlog/commit/beb0f47bad133744f94a150761fab1adda38b204) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Widen the optional `nitro` peer range so that `nitro@3.0.261103-rc` installs without a peer conflict. Before, npm failed with ERESOLVE and pnpm printed a peer warning when a project used that release candidate with the evlog 3 beta.

- [#1109](https://github.com/evloghq/evlog/pull/1109) [`44ed576`](https://github.com/evloghq/evlog/commit/44ed576432a06628264bb704cd02376dd833f3d5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Nitro v2, Nitro v3 and Nuxt integrations now use the incoming `x-request-id` header as the event's `requestId`, as every other integration does. Before, they ignored it and generated a UUID (or used `cf-ray` on Cloudflare, which is now the fallback when no `x-request-id` is sent).

- [#1098](https://github.com/evloghq/evlog/pull/1098) [`7f6748a`](https://github.com/evloghq/evlog/commit/7f6748a3bd36ce45550e59b48361169de05d5d4b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/nitro` (Nitro 3) now emits a streamed response's wide event (`text/event-stream`, NDJSON, chunked, AI SDK UI streams) once its body ends or the client leaves, instead of when the headers are sent. Fields set with `log.set()` and errors recorded while the body streams now land on the event instead of being dropped with a `log.set() called after the wide event was emitted` warning, and the event keeps the status the response was sent with. This uses h3's `onDispose`, so it needs h3 2.0.1 or later; older Nitro v3 prereleases keep the header-time emit.

- [#1011](https://github.com/evloghq/evlog/pull/1011) [`6ab90fd`](https://github.com/evloghq/evlog/commit/6ab90fd2a824e1ac2234d6266bc50699e3728b48) Thanks [@adelrodriguez](https://github.com/adelrodriguez)! - `log.fork(label, fn)` now runs `fn` on a request that evlog does not log. Before, on an Elysia route that `exclude` or `include` filters out, or with `enabled: false`, `log` had no `fork`, so `log.fork!(...)` threw `log.fork is not a function` and the route answered 500. The work runs and emits no event. With `waitUntil`, evlog registers the work there, as it does on a logged request. If the work throws, evlog reports the error with `console.error` and `log.fork()` still resolves.

- [#1043](https://github.com/evloghq/evlog/pull/1043) [`c87e32f`](https://github.com/evloghq/evlog/commit/c87e32fd1661a30e95f4bba8744231f4c19eeccc) Thanks [@onmax](https://github.com/onmax)! - `parseError()` now keeps the `why`, `fix` and `link` an `Error` carries as its own properties. An error class that sets `fix` on itself and also has a `data` property, even `undefined`, used to come back with `fix: undefined`. Guidance found in the payload still wins.

- [#1061](https://github.com/evloghq/evlog/pull/1061) [`8c313b5`](https://github.com/evloghq/evlog/commit/8c313b51c6436c649a4ab31b63166eb2ecc15bab) Thanks [@evlogai](https://github.com/apps/evlogai)! - Sentry logs now carry the reserved `user.id` attribute when the wide event has a user, the same attribute the official Sentry SDK sets from its user scope. The log item container also carries `version: 2`, as the Sentry logs protocol recommends. Before, the id only appeared under the `userId` key.

- [#1015](https://github.com/evloghq/evlog/pull/1015) [`64bac43`](https://github.com/evloghq/evlog/commit/64bac43b0d5153b41ef01fa56304937643b8f70f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - On Hono, React Router and SvelteKit, a request that evlog does not log now gets a logger that accepts every call and emits nothing, on `c.get('log')`, `context.get(loggerContext)` and `event.locals.log`. This covers a route that `include` or `exclude` filters out, and every route after `initLogger({ enabled: false })`. Before, nothing was attached: `c.get('log').set(...)` threw a `TypeError`, the documented Hono `onError` handler threw as well so the request got no response, and `context.get(loggerContext)` threw in React Router loaders. `log.fork()` still runs its work on these requests. `useLogger()` still throws on them.

## 3.0.0-beta.2

### Major Changes

- [#996](https://github.com/evloghq/evlog/pull/996) [`df6c5a1`](https://github.com/evloghq/evlog/commit/df6c5a1f1db9eb10ddb8e8c3c1b692c68de26c2a) Thanks [@evlogai](https://github.com/apps/evlogai)! - Default redaction now detects credentials by value, not only by key name. Provider tokens are masked wherever they appear, including inside a longer string: GitHub (`ghp_`, `gho_`, `github_pat_` and the other GitHub prefixes), npm, Anthropic, OpenAI, Stripe, Slack and AWS key IDs. Before, a token logged under `apiKey` or inside a sentence passed through unchanged. Now `ghp_` followed by 36 characters is logged as `ghp_***`. A PEM private key block is masked whole and keeps only its header, and the password in a URL is masked: `postgres://user:hunter2@db` becomes `postgres://user:***@db`. The `secrets` key list also covers `apiKey`, `api_key`, `privateKey`, `credentials`, `authorization`, `dsn` and `connectionString`, while `cacheKey` and `idempotencyKey` are left alone. To drop the value detection, list the built-ins you want in `builtins` without `apiKeys`, `privateKey` and `urlPassword`. See the migration guide for the upgrade steps.

### Minor Changes

- [#975](https://github.com/evloghq/evlog/pull/975) [`0d8a0b3`](https://github.com/evloghq/evlog/commit/0d8a0b31dbdf165cb16faf6b644d4a26741783a5) Thanks [@evlogai](https://github.com/apps/evlogai)! - PostHog logs mode now accepts `semanticConventions`, like HyperDX and Sazabi. It defaults to `true`, the v3 OTLP default. To keep the 2.x output, set `recordShape: 'json'` and `semanticConventions: false`.

### Patch Changes

- [#993](https://github.com/evloghq/evlog/pull/993) [`06b7277`](https://github.com/evloghq/evlog/commit/06b72774ac38bd22e84f9262dd5da55372a60355) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Widen the optional `nitro` peer range so that `nitro@3.0.261029-rc` installs without a peer conflict. Before, npm failed with ERESOLVE and pnpm printed a peer warning when a project used the Nitro release candidate with evlog 2.x.

- [#993](https://github.com/evloghq/evlog/pull/993) [`06b7277`](https://github.com/evloghq/evlog/commit/06b72774ac38bd22e84f9262dd5da55372a60355) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Parse stack frames in linear time. A stack line that starts with `at ` and repeats ` (`, which an error message containing a newline puts in the stack, took time that grew with the square of its length: close to 400 ms for a 40,000-character message, and twice that when the line starts with `at async`. The Sentry drain parses stacks in production, and error serialization and pretty output parse them in development, so an error message built from request input could block the event loop. Frames are parsed the same way as before.

- [#993](https://github.com/evloghq/evlog/pull/993) [`06b7277`](https://github.com/evloghq/evlog/commit/06b72774ac38bd22e84f9262dd5da55372a60355) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Escape control characters in pretty output on Node. Before, a value such as a user agent containing `\r\x1b[2K` was written to the terminal as is, so it could erase the line it was printed on and write a fake log line in its place. Field keys and values, the request method and path, error messages and guidance, AI fields and tagged logs now print control characters as `\r`, `\n` and `\u001b`, the way JSON output already shows them, so a multi-line value now prints on one line. Tabs are kept. JSON output is unchanged.

- [#993](https://github.com/evloghq/evlog/pull/993) [`06b7277`](https://github.com/evloghq/evlog/commit/06b72774ac38bd22e84f9262dd5da55372a60355) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Keep request errors in Nitro 3 wide events when an earlier async error hook delays evlog's hook. Emit once without late-write warnings.

## 3.0.0-beta.1

### Major Changes

- [#900](https://github.com/evloghq/evlog/pull/900) [`cd75745`](https://github.com/evloghq/evlog/commit/cd75745575bee294172277f76fcacdef2b59df5c) Thanks [@evlogai](https://github.com/apps/evlogai)! - A logged `EvlogError` carries `code`, `why`, `fix` and `link` once, at the top of `error`. Its `data` is now the payload passed to `createError({ data })` and nothing else, and it is left out when there is none. Before, the logged `data` repeated the guidance fields:

  ```diff
   "error": {
     "name": "EvlogError",
     "message": "Payment failed",
     "code": "PAYMENT_DECLINED",
     "status": 402,
     "why": "Card declined by issuer",
     "fix": "Try another card",
  -  "data": { "retryAfter": 30, "code": "PAYMENT_DECLINED", "why": "Card declined by issuer", "fix": "Try another card" }
  +  "data": { "retryAfter": 30 }
   }
  ```

  This holds when h3 wraps the error too. A drain or saved query that read `error.data.why` should read `error.why`. The HTTP response is unchanged: its `data` still carries the guidance fields, which `parseError()` reads on the client.

- [#936](https://github.com/evloghq/evlog/pull/936) [`bf38917`](https://github.com/evloghq/evlog/commit/bf38917caa720cfbf8328024aeec04004f288237) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/nitro` is the Nitro 3 module, and the nitropack (Nitro 2) module moves to `evlog/nitro/v2`. `evlog/nitro/v3` is removed. Nitro 2 stays supported for all of evlog 3.

  ```diff
   // Nitro 3
  -import evlog from 'evlog/nitro/v3'
  -import { useLogger, createError, evlogErrorHandler } from 'evlog/nitro/v3'
  +import evlog from 'evlog/nitro'
  +import { useLogger, createError, evlogErrorHandler } from 'evlog/nitro'

   // nitropack (Nitro 2)
  -import evlog from 'evlog/nitro'
  -import { useLogger } from 'evlog/nitro'
  +import evlog from 'evlog/nitro/v2'
  +import { useLogger } from 'evlog/nitro/v2'
  ```

  Rewrite the nitropack imports first, then the Nitro 3 ones, so an import is not moved twice. The Nuxt module needs no change: `evlog/nuxt` still runs on Nuxt 4's nitropack.

- [#937](https://github.com/evloghq/evlog/pull/937) [`6387849`](https://github.com/evloghq/evlog/commit/63878495222278d43e1b6d7f4f9ae2153588f110) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The HTTP error body sent by the Nitro, Nuxt and SvelteKit error handlers carries the status in `status` and the text in `message` only. The `statusCode`, `statusText` and `statusMessage` fields are gone: they repeated `status` and `message`. `url`, `error: true` and `data` are unchanged, and `why`, `fix` and `link` stay under `data`.

  ```diff
   {
     "url": "/api/checkout",
     "status": 402,
  -  "statusCode": 402,
  -  "statusText": "Payment failed",
  -  "statusMessage": "Payment failed",
     "message": "Payment failed",
     "error": true,
     "data": { "why": "Card declined", "fix": "Use another card" }
   }
  ```

  `parseError()` already reads `status` and `message`, so client code that goes through it needs no change. A client that read `statusCode` or `statusMessage` from the JSON body should read `status` and `message`. The HTTP status line itself is unchanged.

- [#933](https://github.com/evloghq/evlog/pull/933) [`0e2d709`](https://github.com/evloghq/evlog/commit/0e2d70919a7a5ff357c0d02fc82f7b1e2450dfce) Thanks [@HugoRCD](https://github.com/HugoRCD)! - OTLP records default to the `compact` shape with OpenTelemetry semantic convention attributes. This applies to every drain built on the OTLP encoder: `evlog/otlp`, PostHog (logs and events mode), HyperDX and Sazabi.

  - `recordShape` defaults to `'compact'`: the body is a one-line summary (`POST /api/checkout (500)`) and nested fields become dotted attributes (`user.id`). In PostHog events mode, nested properties are flattened the same way.
  - `semanticConventions` defaults to `true`: records also carry `http.request.method`, `url.path`, `http.response.status_code`, `exception.*` and `gen_ai.*`, and the resource carries `deployment.environment.name`. The evlog field names stay.

  For the same 100 events, the OTLP request shrinks from 151,235 to 140,250 bytes as JSON (2,804 to 2,198 gzipped) and from 76,839 to 63,925 bytes as protobuf.

  To keep the 2.x output:

  ```ts
  createOTLPDrain({ recordShape: "json", semanticConventions: false });
  createPostHogDrain({ recordShape: "json" });
  ```

- [#938](https://github.com/evloghq/evlog/pull/938) [`980c1d0`](https://github.com/evloghq/evlog/commit/980c1d014088f3cdb4d2b4251655a6fb824ac902) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Two optional peer ranges change:

  - `eve` goes from `>=0.30.0` to `>=0.72.0`. `evlog/eve` no longer supports eve releases older than 0.72.
  - `nitro` goes from `^3.0.260311-beta` to `>=3.0.0-0 <4.0.0-0`. The old range did not cover the later dated Nitro 3 betas such as `3.0.260903-beta`, and the new one covers every Nitro 3 beta and release without letting in Nitro 4.

  The open-ended ranges stay open: `@nestjs/common` and `@nestjs/core` (`>=11.2.7`), `react-router` (`>=7.18.4`) and `hono` (`>=4.13.12`) accept new majors. evlog's own tests now run on NestJS 12, React Router 8, eve 0.83 and the latest Nitro 3 beta. `nitropack ^2.13.4` and `h3 ^1.15.11` are unchanged.

- [#929](https://github.com/evloghq/evlog/pull/929) [`2316600`](https://github.com/evloghq/evlog/commit/2316600cb10f3fa9998ac42b9f058d4d5a278327) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Remove the `evlog/browser` entry. It was deprecated in 2.x and re-exported `evlog/http` under other names. Import from `evlog/http` instead:

  ```diff
  - import { createBrowserDrain, createBrowserLogDrain } from 'evlog/browser'
  + import { createHttpDrain, createHttpLogDrain } from 'evlog/http'
  ```

  The types follow the same rename: `BrowserDrainConfig` is `HttpDrainConfig`, `BrowserLogDrainOptions` is `HttpLogDrainOptions`.

- [#930](https://github.com/evloghq/evlog/pull/930) [`96af994`](https://github.com/evloghq/evlog/commit/96af994720ccd1e43b2a6b3a22a5911d0cfacb2c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Remove the deprecated credential aliases. The Axiom and Better Stack drains, and the Nuxt module, read the API key from `apiKey` only.

  | Removed                                                        | Use                                                  |
  | -------------------------------------------------------------- | ---------------------------------------------------- |
  | Axiom `token` option                                           | `apiKey`                                             |
  | `AXIOM_TOKEN` / `NUXT_AXIOM_TOKEN`                             | `AXIOM_API_KEY` / `NUXT_AXIOM_API_KEY`               |
  | Better Stack `sourceToken` option                              | `apiKey`                                             |
  | `BETTER_STACK_SOURCE_TOKEN` / `NUXT_BETTER_STACK_SOURCE_TOKEN` | `BETTER_STACK_API_KEY` / `NUXT_BETTER_STACK_API_KEY` |
  | Nuxt `evlog.axiom.token`                                       | `evlog.axiom.apiKey`                                 |

  A project that still sets only the old name gets the drain's "Missing apiKey" error and sends nothing.

  `applyDeprecatedAlias` is no longer exported from `evlog/toolkit`.

- [#935](https://github.com/evloghq/evlog/pull/935) [`f8024f3`](https://github.com/evloghq/evlog/commit/f8024f30cccc5c1caca23cb169204915f12160bb) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `EvlogError` no longer has the `statusCode`, `statusText` and `statusMessage` getters, deprecated since 2.x. Read `status` for the HTTP status and `message` for the text:

  ```diff
   const error = createError({ message: 'Payment failed', status: 402 })
  -error.statusCode    // 402
  -error.statusMessage // 'Payment failed'
  +error.status        // 402
  +error.message       // 'Payment failed'
  ```

  Reading one of the removed fields now returns `undefined`, and TypeScript reports it. Errors thrown by h3 and Nuxt keep their own `statusCode`, and evlog still reads it from them.

- [#931](https://github.com/evloghq/evlog/pull/931) [`9c74c54`](https://github.com/evloghq/evlog/commit/9c74c54dd125f57f65d299ba7b33f281a455a270) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Remove `createPostHogEventsDrain()` and the `PostHogEventsConfig` type from `evlog/posthog`. Both were deprecated in 2.x. Use the main drain in events mode, which takes the same options:

  ```diff
  - import { createPostHogEventsDrain } from 'evlog/posthog'
  - initLogger({ drain: createPostHogEventsDrain({ eventName: 'server_request' }) })
  + import { createPostHogDrain } from 'evlog/posthog'
  + initLogger({ drain: createPostHogDrain({ mode: 'events', eventName: 'server_request' }) })
  ```

  `PostHogEventsConfig` was an alias of `PostHogConfig`. `sendToPostHogEvents()` and `sendBatchToPostHogEvents()` are unchanged.

- [#900](https://github.com/evloghq/evlog/pull/900) [`cd75745`](https://github.com/evloghq/evlog/commit/cd75745575bee294172277f76fcacdef2b59df5c) Thanks [@evlogai](https://github.com/apps/evlogai)! - `status` is optional on `EvlogError`, on `createError()` options, and on error catalog entries (`defineErrorCatalog`, `defineError`). Core no longer defaults it to 500. An error that never reaches an HTTP response (an agent turn, a job, a cron task, a CLI script) has no `status`, and `toJSON()` and the logged event leave the field out.

  Every HTTP boundary still answers 500 for an error without a `status`. This covers the Nuxt and Nitro error handlers, h3, Next, Hono, Express, Fastify, Elysia, NestJS, SvelteKit and `parseError()`. Code that read `error.status` directly and expected a number needs to handle `undefined`, or read the status the framework sends.

  A non-HTTP error, logged without a status:

  ```json
  {
    "name": "EvlogError",
    "message": "Export job stalled",
    "data": { "why": "No progress for 5 minutes", "fix": "Retry the export" },
    "why": "No progress for 5 minutes",
    "fix": "Retry the export"
  }
  ```

  Before this change the same error also logged `status: 500`. No codemod is needed. Upgrade checklist: check code that reads `error.status` as a number, and any alert or sampling rule that matched on it.

- [#932](https://github.com/evloghq/evlog/pull/932) [`5459485`](https://github.com/evloghq/evlog/commit/5459485199359dd9d664cec6bb46d1ae2d5dc4d3) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createLoggerStorage` is no longer exported from `evlog/toolkit`. Import it from `evlog/toolkit/storage`, which has exported it since 2.x. The main toolkit barrel no longer pulls in `node:async_hooks`, so framework integrations built on it stay edge-safe.

  ```diff
  - import { createLoggerStorage, defineFrameworkIntegration } from 'evlog/toolkit'
  + import { defineFrameworkIntegration } from 'evlog/toolkit'
  + import { createLoggerStorage } from 'evlog/toolkit/storage'
  ```

### Minor Changes

- [#944](https://github.com/evloghq/evlog/pull/944) [`8c66a09`](https://github.com/evloghq/evlog/commit/8c66a09505e004adf6be01a4490c5272ca1e92ac) Thanks [@evlogai](https://github.com/apps/evlogai)! - HyperDX and Sazabi now accept `semanticConventions`, and HyperDX also accepts `recordShape`, so a 2.x user can keep the 2.x output with `recordShape: 'json'` and `semanticConventions: false`. The defaults themselves changed in evloghq/evlog#933: both adapters now send the compact record shape with OpenTelemetry semantic conventions on.

### Patch Changes

- [#910](https://github.com/evloghq/evlog/pull/910) [`5ab0a8d`](https://github.com/evloghq/evlog/commit/5ab0a8d7baed98b2181a2ab75de09fa10ce532ce) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `bearer` redaction built-in now runs before every other built-in, so a Bearer token is masked whole. A token shaped like an IBAN or a card number was partly rewritten first and then no longer matched: `Bearer FR76ABCD123456789012` was logged as `Bearer FR76****012`, and `Bearer 4111111111111111` as `Bearer ****1111`. Both are now `Bearer ***`, and so is a JWT after `Bearer`, which was logged as `Bearer eyJ***.***`.

- [#905](https://github.com/evloghq/evlog/pull/905) [`94748e1`](https://github.com/evloghq/evlog/commit/94748e1b3a643c1768d3bef1b1eceebd3d6a1718) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `log.set()`, `emit()` and the redaction production turns on by default do less work per event. The error check that runs on every `set()` payload no longer allocates when the payload holds no error. Redaction copies a plain event once while it redacts, instead of a `structuredClone` followed by a walk per stage, and skips the built-in patterns on strings none of them can match. Events with a `Date`, a `Map`, a class instance or another value that is not plain JSON still go through the previous path. The event `timestamp` is now one flat string. The concatenated string it replaces made `JSON.stringify` of the event, in a drain or a console line, about three times slower on Node 26. Logged and drained events are unchanged.

- [#907](https://github.com/evloghq/evlog/pull/907) [`7fca2ba`](https://github.com/evloghq/evlog/commit/7fca2bacda2516eb4a1eee91381a29bdf1c81681) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `iban` redaction built-in masks a spaced IBAN whole when `creditCard` is also on, as it is with the default `redact: true`. The card pattern ran first and matched the digits inside it, so `FR76 3000 6000 0112 3456 7890 189` was logged as `FR76 ****3456 7890 189`. It is now `FR76****189`. A `builtins` list runs in a fixed order, whatever order it is written in.

- [#907](https://github.com/evloghq/evlog/pull/907) [`7fca2ba`](https://github.com/evloghq/evlog/commit/7fca2bacda2516eb4a1eee91381a29bdf1c81681) Thanks [@HugoRCD](https://github.com/HugoRCD)! - A cycle in the context passed to `createLogger()` or `createRequestLogger()`, or in the fields passed to `emit()`, is logged as `'[Circular]'`, as it already was for `set()`. It used to overflow the stack when redaction was on, which it is by default in production. An `Error` in that context or in `emit()` fields is now serialized with its `name`, `message` and `stack` instead of being logged as `{}`.

- [#907](https://github.com/evloghq/evlog/pull/907) [`7fca2ba`](https://github.com/evloghq/evlog/commit/7fca2bacda2516eb4a1eee91381a29bdf1c81681) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `log.set()` only merges plain objects. A class instance or a `Date` is now a value: the next `set()` on the same key replaces it. Before, merging into one wrote the new fields into the caller's own object, and a second `Date` on the same key was ignored. `log.set({ account })` followed by `log.set({ account: { plan: 'pro' } })` now logs `{ plan: 'pro' }` and leaves `account` untouched.

- [#902](https://github.com/evloghq/evlog/pull/902) [`7f74e73`](https://github.com/evloghq/evlog/commit/7f74e7301cc418ffc7a6dcb3f88ae0c9f50e71dd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Keep evlog 3's process-wide state apart from evlog 2. `3.0.0-beta.0` still stored its config under the 2.x registry key, so with both majors loaded in one process (for example a dependency still on evlog 2), each copy read and overwrote the other's config, drain and redaction, and the "Multiple major versions of evlog" warning never fired. 3.x now uses its own key and warns when a 2.x copy is also loaded.

## 3.0.0-beta.0

### Major Changes

- [#894](https://github.com/evloghq/evlog/pull/894) [`24ca3e3`](https://github.com/evloghq/evlog/commit/24ca3e3c1fde0e16582abc125019f8995d0a48e4) Thanks [@evlogai](https://github.com/apps/evlogai)! - A logged error carries its HTTP status in `status` only. The `statusCode`, `statusText` and `statusMessage` fields are no longer written into the wide event or the log, on the server or in the browser, so a drain or a query that read them needs to read `status`. The message that `statusText` and `statusMessage` repeated is already logged as `message`.

  An h3 or Nuxt error keeps its own `statusCode` as input: the logger reads it and logs it as `status`.

  The logged error, trimmed to the fields that changed:

  ```json
  {
    "name": "EvlogError",
    "message": "Payment could not be completed",
    "status": 402,
    "data": { "why": "Card declined" }
  }
  ```

  Before this change the same error also logged `statusCode: 402`, `statusText` and `statusMessage`.

  A `toJSON` that leaves a field out now also keeps that field out after a second `set()` on the same key, so a field hidden by `toJSON` is no longer logged through that path.

- [#861](https://github.com/evloghq/evlog/pull/861) [`32ded2c`](https://github.com/evloghq/evlog/commit/32ded2cb572f8184f24a938539eff30f24a1d455) Thanks [@evlogai](https://github.com/apps/evlogai)! - Require Node.js 22 or later. `engines.node` is now `>=22.0.0` (it was `>=18.0.0`, and `>=20.0.0` for `@evlog/signals`). The build target follows the floor, so the published output targets Node 22.

  Nuxt 4.6.1 declares `^22.22.3 || ^24.15.0 || >=26.0.0`, so Nuxt projects should run one of those ranges.

### Patch Changes

- [#880](https://github.com/evloghq/evlog/pull/880) [`a0187db`](https://github.com/evloghq/evlog/commit/a0187db7a500e5a51bcaa98e5f32ca1fe6df42e5) Thanks [@evlogai](https://github.com/apps/evlogai)! - The Sentry drain's `issues` option reads an error's `status`, then the event's `status`, when it decides whether an event is a 4xx. It no longer reads the legacy `statusCode`, so an error that only carries `statusCode` is classified by the event's `status`. Logs and the drained wide event are unchanged.

- [#860](https://github.com/evloghq/evlog/pull/860) [`0baa9e8`](https://github.com/evloghq/evlog/commit/0baa9e8d009e8216ea7d935eec7aca36983c8a21) Thanks [@evlogai](https://github.com/apps/evlogai)! - The published packages no longer ship `.map` files. They pointed to `src/`, which is not part of the package, so they only added to the install size. `evlog` drops from 330 files (about 2.0 MB unpacked) to 178 files (about 865 KB). No runtime or API change.

## 2.37.0

### Minor Changes

- [#1186](https://github.com/evloghq/evlog/pull/1186) [`da8c8c7`](https://github.com/evloghq/evlog/commit/da8c8c78c1bd42bbbe5d86ca4bf3104516b8b579) Thanks [@HugoRCD](https://github.com/HugoRCD)! - More integrations deliver a `createDrainPipeline` drain when the request ends on serverless platforms, and a pipeline warns when a frozen instance left events behind.

  - On Vercel, Express, Fastify, Elysia, NestJS, React Router, oRPC and SvelteKit read the request's `waitUntil` from the Vercel Functions runtime, the one `waitUntil()` from `@vercel/functions` calls, without the package installed. A pipeline drain then sends at request end instead of waiting for `batch.intervalMs`.
  - SvelteKit reads `waitUntil` from `event.platform.context` on the Cloudflare and Netlify adapters.
  - When request-end flushes run but a request finds events older than `batch.intervalMs`, the pipeline warns once with `stale-buffer`: a route without `waitUntil` buffered them and the runtime froze before their batch was sent.

- [#1186](https://github.com/evloghq/evlog/pull/1186) [`da8c8c7`](https://github.com/evloghq/evlog/commit/da8c8c78c1bd42bbbe5d86ca4bf3104516b8b579) Thanks [@HugoRCD](https://github.com/HugoRCD)! - A request-end flush on a serverless platform is bounded, and AWS Lambda delivers before it freezes.

  - `createDrainPipeline({ requestBudget })` caps the drain calls, retries included, that one request-end flush makes on Cloudflare Workers, Vercel, Netlify and AWS Lambda. The default is 10. Events still unsent go to `onDropped` with the new reason `deferred`.
  - A request-end flush skips any retry that would start after the runtime stops the request: the invocation deadline on Vercel, 25 s after the request ends on Workers. Those events go to `onDropped` with the new reason `deadline`. `drain.stats().dropped` counts both reasons.
  - On AWS Lambda, a request with no `waitUntil` delivers what the pipeline holds before the integration returns the response. A function frozen after each of 20 invocations and killed after the last delivered 0 of 20 events; it now delivers 20 of 20.

- [#1165](https://github.com/evloghq/evlog/pull/1165) [`d95d09c`](https://github.com/evloghq/evlog/commit/d95d09ce87fe50736f3921b2a4e281029f8f27ee) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createDrainPipeline` delivers buffered events when the process stops, without a shutdown hook of your own.

  - On Node and Bun, every pipeline that holds events is flushed on `SIGTERM` and `SIGINT`, for up to 400 ms. Then the signal's default exit runs, so the process stops exactly as it would without evlog. When your app has its own listener for that signal, evlog flushes and leaves the exit to it. Buffered events used to be lost on a signal unless you flushed them yourself.
  - On `beforeExit`, when the event loop runs out of work, pending pipelines flush to completion. A script that ends without calling `drain.flush()` no longer loses its last batch.
  - The Nitro `close` hook flushes every pending pipeline, not only the `evlog.config.ts` drain. The Fastify plugin flushes on `onClose` and `EvlogModule` on `onApplicationShutdown`.
  - A `flush()` call that starts while another is still sending now resolves once that delivery is done. It used to resolve at once, because the first call had already taken the events out of the buffer, so `await drain.flush()` before exiting could still lose them.
  - A pipeline with nothing buffered is not tracked, and evlog adds no listener before the first pipeline receives an event.

  `process.exit()` still ends the process without a flush, so keep `await drain.flush()` before it. A `process.on('SIGTERM', () => drain.flush())` listener is no longer needed; it also cancels Node's default exit, so remove it unless your app exits from it.

- [#1176](https://github.com/evloghq/evlog/pull/1176) [`05bd412`](https://github.com/evloghq/evlog/commit/05bd41265116b6fab8fa8122ff0acb3f6c17b971) Thanks [@2648782102](https://github.com/2648782102)! - Jobs and other units of work can drop their own success events, and keep failures. `log.discard()` works on every request logger, and `emit: 'onError'` is added to the Effect `withLogger`.

  - `log.discard()` makes the logger skip the event when the unit succeeds or is interrupted. A later `error()` or `fatal()`, an explicit `setLevel('error')` / `setLevel('fatal')`, or an `audit()` record still emits and bypasses head sampling, so `sampling.rates.error: 0` cannot hide a failure and an audit record is never dropped. `discard()` wins over `sampling.keep` and head sampling only for a run with none of those.
  - `withLogger(action, { emit: 'onError' })` emits on failure. A failure bypasses head sampling, so `sampling.rates.error: 0` cannot drop it. A successful or interrupted run is discarded as with `log.discard()`, so it emits nothing unless it recorded an `error()`, a `fatal()` or an `audit()`.

- [#1150](https://github.com/evloghq/evlog/pull/1150) [`85369bb`](https://github.com/evloghq/evlog/commit/85369bb6602f3bf35d69fddb383a3cd1553ea55b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Every deprecation warning now links to its section of [What's coming in v3](https://www.evlog.dev/reference/migrate-v3), and more of what evlog 3 removes or changes now warns in development:

  - `defineEvlogHook()` and `defineEvlogInstrumentation()` from `evlog/eve`, which evlog 3 replaces with the `@evlog/eve` extension for eve 1.0.
  - `createLoggerStorage` and `applyDeprecatedAlias` imported from `evlog/toolkit`. Import `createLoggerStorage` from `evlog/toolkit/storage`, which does not warn.
  - `createOTLPDrain()` without `recordShape` or `semanticConventions`, and `createPostHogDrain()` without `recordShape`, since evlog 3 changes their defaults to `'compact'` and `true`. Set them to `'json'` and `false` to keep the current output.

  Like the existing warnings, these print once per process and stay silent in production, in tests, and with `EVLOG_NO_DEPRECATION_WARNINGS=1`.

### Patch Changes

- [#1184](https://github.com/evloghq/evlog/pull/1184) [`8199380`](https://github.com/evloghq/evlog/commit/819938098acd0442ceb58648213b609c28d72191) Thanks [@HugoRCD](https://github.com/HugoRCD)! - On Cloudflare Workers, Vercel, Netlify and AWS Lambda, a `createDrainPipeline` drain sends its buffered events when the request ends, instead of after `batch.intervalMs`, and the integration keeps the runtime alive with `waitUntil` until they are delivered or dropped. Before, the timer that sends the batch could die with the request: a Worker sending one event every 1.2 s with a 1 s interval delivered 0 of 21 events.

  - Applies to the middleware integrations, `log.fork()`, standalone loggers created with `waitUntil`, Next's `after()`, and Nitro, including pipelines registered on the `evlog:drain` hook.
  - Concurrent requests on one instance share the batch. A provider pause longer than `retry.maxDelayMs` drops the request's events as `rate-limited` rather than holding the instance.
  - Long-lived servers that expose `waitUntil` (Nitro 3 on Node, `next start`) keep batching until `batch.intervalMs`.
  - A pipeline that holds events past `batch.intervalMs` on one of these platforms, with no request-end flush in the process, logs one warning asking for the platform's `waitUntil`.

- [#1145](https://github.com/evloghq/evlog/pull/1145) [`549e907`](https://github.com/evloghq/evlog/commit/549e907c8ca76f11164ee7aa8136d96f2d7de6bc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - HTTP drains retry only failures that can succeed later, and wait as long as the provider asks.

  - Retried: network errors, timeouts, and `408`, `429`, `502`, `503` and `504` responses, plus Datadog's `500`, which its intake documents as retryable. Any other status, such as a `400` for a malformed payload, is sent once. Inside `createDrainPipeline` a `400` used to cost `retry.maxAttempts` requests before the batch was dropped; it now goes to `onDropped` after one. A plain `500` is no longer retried outside Datadog.
  - `Retry-After` (seconds or an HTTP date) replaces the backoff delay. In `createDrainPipeline`, a `Retry-After` longer than `retry.maxDelayMs` pauses the pipeline and keeps the batch buffered until the delay has passed, where it used to retry after 1 s and 3 s and then drop the batch. `flush()` does not wait out a pause: it hands the buffered events to `onDropped`.
  - Retry delays are jittered, between half and all of the configured backoff.
  - HyperDX, Sazabi and PostHog logs (`mode: 'logs'`) make one request per pipeline attempt, like the other adapters. Against a failing backend, one event cost 9 requests inside a default pipeline; it now costs 3.
  - `httpPost` throws a `DrainDeliveryError` (exported from `evlog/toolkit`) carrying `status`, `retryable`, `retryAfterMs` and the response `headers`. The message is unchanged. A custom drain can throw one with `retryable: false` so the pipeline drops the batch without retrying. Plain errors thrown by a custom drain are retried as before.

- [#1162](https://github.com/evloghq/evlog/pull/1162) [`6ec6f8f`](https://github.com/evloghq/evlog/commit/6ec6f8fbc4904243f8a5643e4f8ef8809fbf655c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The OTLP drain reads the `partialSuccess` an OTLP collector can return with a `2xx`, in JSON and protobuf responses. HyperDX, Sazabi and PostHog logs (`mode: 'logs'`) send through it and get the same handling.

  - When the collector rejected records, the request fails with a `DrainDeliveryError` that is not retried and carries the count in `rejected`. Those records used to be lost without a log line. `sendBatchToOTLP` and `sendToOTLP` now throw in that case instead of resolving.
  - In `createDrainPipeline`, `onDropped` gets the batch with reason `rejected`, and `drain.stats()` counts only the rejected records as dropped and the rest as delivered. A custom drain can do the same by throwing a `DrainDeliveryError` with `retryable: false` and `rejected`.
  - A `partialSuccess` with only an `errorMessage` is logged with `console.warn`.

- [#1145](https://github.com/evloghq/evlog/pull/1145) [`549e907`](https://github.com/evloghq/evlog/commit/549e907c8ca76f11164ee7aa8136d96f2d7de6bc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createDrainPipeline` reports every event it drops.

  - `onDropped(events, error, reason)` gets a third argument: `'buffer-full'`, `'rejected'` (a status such as `400` that no retry fixes), `'retries-exhausted'` or `'rate-limited'` (`flush()` ran during a provider's `Retry-After`). Existing two-argument callbacks keep working.
  - Without `onDropped`, buffer overflow used to drop events with no log line. Every drop is now logged with `console.error`, at most once a minute with the count per reason, and once more on `flush()` for what is left.
  - `drain.stats()` returns `{ delivered, dropped }`, the events delivered and dropped per reason since the pipeline was created.

- [#1145](https://github.com/evloghq/evlog/pull/1145) [`549e907`](https://github.com/evloghq/evlog/commit/549e907c8ca76f11164ee7aa8136d96f2d7de6bc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Sentry drain honours Sentry's rate limits per data category, like the official SDKs.

  - It reads `X-Sentry-Rate-Limits` and `Retry-After` on every response, including accepted ones, and remembers them per DSN.
  - While error events are limited, `issues: true` skips issues without sending them and logs one warning per limit window. The logs keep going out. Before, a burst of 500 errors made 500 issue requests while Sentry was dropping them.
  - While logs are limited, `sendBatchToSentry` rejects without sending, with a `DrainDeliveryError` whose `retryAfterMs` is the remaining delay, so `createDrainPipeline` holds the batch until the limit expires.
  - An issue Sentry rejects (such as a `400`) no longer stops the other issues of the batch. A transient failure still does.

## 2.36.0

### Minor Changes

- [#1036](https://github.com/evloghq/evlog/pull/1036) [`9663cdd`](https://github.com/evloghq/evlog/commit/9663cdd360c0abd07f8ded504ff243a13ce5e419) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Better Stack adapter now sends a `message`, as Better Stack's own `@logtail/node` client does. Live tail headlines a line with it and Better Stack builds `_pattern` from it, so request events now group by route. An event without `message` gets the headline the pretty console prints, followed by the error message, for example `POST /api/checkout 402 in 104ms Payment failed`. An event with nothing to headline gets no `message`. A `message` already on the event, from a tagged log or `log.set({ message })`, is sent unchanged.

- [#1020](https://github.com/evloghq/evlog/pull/1020) [`a3385c7`](https://github.com/evloghq/evlog/commit/a3385c73a1243ae4284d2ff5fca41da9e67b8704) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/fastify` attaches the request logger to `request.evlog`, typed as `ForkableLogger`, so `request.evlog.set()`, `.fork()` and `.audit()` type-check. Fastify types `request.log` as its own logger, and a module augmentation cannot change the type of an existing property: `request.log.set()` failed with TS2339 even though it worked at runtime, and with `skipLibCheck: false` the published declarations reported TS2717. `request.log` still holds the evlog logger at runtime, so existing code keeps working. On a route that `include` or `exclude` filters out, or with `enabled: false`, `request.evlog` accepts every call and emits nothing. On `@nestjs/platform-fastify`, `evlog/nestjs` sets `request.evlog` the same way.

- [#1110](https://github.com/evloghq/evlog/pull/1110) [`e2ac261`](https://github.com/evloghq/evlog/commit/e2ac2610ae5605469ef7794d7c787d4cdbc11b08) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `errorHandler: false` to the `evlog/nuxt`, `evlog/nitro` and `evlog/nitro/v3` modules. evlog's Nitro error handler is then not registered, so your own Nitro `errorHandler` or the framework's default answers errors. The framework default can include the error's `data`, which carries `why`, `fix` and `link`, for example in development, so set your own `errorHandler` when they must stay private. Errors still reach the wide event. The default is unchanged.

- [#1099](https://github.com/evloghq/evlog/pull/1099) [`3f0ba6b`](https://github.com/evloghq/evlog/commit/3f0ba6b3631a6f008635236dd40b62aaf7632b45) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `evlog/nuxt` module takes `client: false` for server-only apps: `evlog: { client: false }` in `nuxt.config.ts` skips the browser plugin, the client auto-imports (`log`, `setIdentity`, `clearIdentity`, `setMinLevel`) and `runtimeConfig.public.evlog`. The Nitro plugin, the error handler and the server auto-imports (`useLogger`, `log`, `createEvlogError`) stay registered, and `createEvlogError` and `parseError` stay auto-imported in app code. The default, `true`, keeps the current behavior.

- [#1044](https://github.com/evloghq/evlog/pull/1044) [`e1e6dfe`](https://github.com/evloghq/evlog/commit/e1e6dfe36296bb8454e238163343abe60d27e1ea) Thanks [@Mystery01092000](https://github.com/Mystery01092000)! - `createRequestLogger()` now accepts `operation` in its options and puts it on the wide event, so a task, queue worker or cron job can name itself at creation time: `createRequestLogger({ operation: 'billing:sync', requestId })`. It is the same field `log.fork()` sets on a child. Before, the option was not part of `RequestLoggerOptions` and a cast that passed it was silently dropped.

- [#1045](https://github.com/evloghq/evlog/pull/1045) [`2d1e756`](https://github.com/evloghq/evlog/commit/2d1e7565d203604ae77132bbd4428d707c52a17a) Thanks [@Mystery01092000](https://github.com/Mystery01092000)! - Add `sampling.minLevel`, a severity floor for wide events. `initLogger({ sampling: { minLevel: 'warn' } })` drops trace, debug and info wide events before sampling, from request loggers and from standalone `createLogger()` loggers such as jobs and workflows, and a `sampling.keep` rule or `keep` callback cannot bring them back. `error` and `fatal` events, and audit events, always pass this floor (error events still follow `sampling.rates`; fatal events are always kept). It works everywhere `sampling` is accepted: `initLogger()`, `evlog.config.ts`, the Nuxt and Nitro `evlog` options, the Vite plugin and Next.js. The top-level `minLevel` is unchanged and still applies to the `log` API only.

### Patch Changes

- [#1005](https://github.com/evloghq/evlog/pull/1005) [`b1a2570`](https://github.com/evloghq/evlog/commit/b1a25706ed2d9ec1a251c3da957f316710ee4afd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Split adapter batches at each provider's documented per-request limits. A batch above a limit was sent as one request and rejected (usually `413`), and the pipeline dropped it. It is now sent as several requests that each fit:

  - Datadog: 1000 entries and 5 MB uncompressed per request (the byte cap is new).
  - Sentry: 100 logs and 1 MiB of log payload per envelope (the byte cap is new).
  - Axiom: 10,000 events per request.
  - Better Stack: 10 MiB per request.
  - PostHog `mode: 'events'`: request bodies under 20 MB on `/batch/`.

  Batches within the limits send the same single request as before. Retry behavior is unchanged: the drain path keeps its default retries and the pipeline path sends one attempt unless `retries` is set. A single event larger than the limit is still sent on its own, so the provider decides what to do with it.

- [#1060](https://github.com/evloghq/evlog/pull/1060) [`fb3df82`](https://github.com/evloghq/evlog/commit/fb3df82526dc7402c5d0aff663c78dac6721bfc3) Thanks [@orshih6](https://github.com/orshih6)! - `auditDiff` now reports changes to `Date`, `Set`, `Map` and `RegExp` fields as a `replace` (a `Date` is compared by timestamp, so an equal one emits nothing). Patch paths are now valid RFC 6901 JSON Pointers: `~` and `/` in keys are escaped as `~0` and `~1`, and operations on the root value use `''` instead of `'/'`. `redactPaths` still matches keys that contain `/` or `~`.

- [#1042](https://github.com/evloghq/evlog/pull/1042) [`79882a2`](https://github.com/evloghq/evlog/commit/79882a2536fef4df8329817219062b843748adc1) Thanks [@onmax](https://github.com/onmax)! - The `creditCard` built-in no longer masks the digit groups of a UUID. A path such as `/api/orders/00000000-0000-4000-8000-000000000000` used to come out as `/api/orders/****4000-****0000`; it is now left as is. Card numbers written with spaces, hyphens or no separator are still masked to `****1111`.

- [#1019](https://github.com/evloghq/evlog/pull/1019) [`2159dcf`](https://github.com/evloghq/evlog/commit/2159dcf190490be6e5448559fdbc40d545bd2f2a) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `defineEvlogHook()` from `evlog/eve` now reads the v27 session events of eve 0.84 and later, eve 1.0 included. Before, it listened for the v26 names, which those versions refuse, so `eve build` failed with `Hook "hooks/evlog.ts" handles "message.received" was removed in session stream version 27`. The hook now registers the v26 names only on eve 0.83 and earlier. A turn now ends on `turn.settled` and a session on `session.ended`. Token usage comes from `usage.recorded`, tool calls from `call.requested` and `call.settled`, approvals and sign-ins from `interaction.opened` and `interaction.settled`, and the user message from `delivery.consumed`. The v26 events of eve 0.30 to 0.83 keep working.

  eve 0.84 moved AI SDK runtime context from the `step.started` instrumentation event to OTel integrations, so `defineEvlogInstrumentation()` only applies before 0.84. On 0.84 and later, add `agent/instrumentation/evlog.ts` exporting `otelIntegration({ runtimeContext: evlogRuntimeContext })`, with `otelIntegration` from `eve/instrumentation/otel`. `evlogRuntimeContext` accepts that input, and returns nothing for a model attempt outside a turn instead of throwing.

- [#1101](https://github.com/evloghq/evlog/pull/1101) [`84873d5`](https://github.com/evloghq/evlog/commit/84873d5c1b38d550ff7ef6213f93736b21338adc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The `evlog` executable runs from a directory whose `package.json` does not parse. Before, it stopped with `ERR_INVALID_PACKAGE_CONFIG` before reaching the CLI.

- [#1030](https://github.com/evloghq/evlog/pull/1030) [`97998c6`](https://github.com/evloghq/evlog/commit/97998c617073481640d9ffd528e7ab4c7ccaf930) Thanks [@OskarLebuda](https://github.com/OskarLebuda)! - Redaction is 2 to 3.7 times faster on typical wide events. A built-in pattern now runs on a string only when the string can match it (long enough, and holding the characters the pattern needs), and plain JSON-shaped events are copied without `structuredClone`. Events holding a `Date`, a `Map`, a class instance or a shared reference still go through `structuredClone`. Redacted output is unchanged.

- [#1011](https://github.com/evloghq/evlog/pull/1011) [`6ab90fd`](https://github.com/evloghq/evlog/commit/6ab90fd2a824e1ac2234d6266bc50699e3728b48) Thanks [@adelrodriguez](https://github.com/adelrodriguez)! - Type `log.fork()` as always present on the request logger that an integration attaches: `c.get('log')` on Hono, `req.log` on Express and NestJS, `log` in Elysia handlers, `context.get(loggerContext)` on React Router and `context.log` on oRPC. Before, `fork` was optional there, so `c.get('log').fork(...)` failed a strict type check and needed `fork!` or `fork?.`. The new `ForkableLogger` type from `evlog` describes this logger, for example in SvelteKit's `App.Locals`. `useLogger()` still returns `AuditableLogger` with an optional `fork`, because inside `log.fork()` work it returns the forked logger, which has no `fork`.

- [#1108](https://github.com/evloghq/evlog/pull/1108) [`af7f8b4`](https://github.com/evloghq/evlog/commit/af7f8b4d278f51f469d5a4c7b09c56b26b355c2b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix the fs drain losing events when `maxFiles` and `maxSizePerFile` are both set. Once cleanup deleted the day's unsuffixed file (`2026-03-14.jsonl`), the next write recreated it, and because that file sorts oldest, the same cleanup deleted it straight away, so every later event that day was lost. The drain now appends to the day's newest file and rotates to the next index from there.

- [#1072](https://github.com/evloghq/evlog/pull/1072) [`9aba917`](https://github.com/evloghq/evlog/commit/9aba91729960585f4e6f2f8279a1d2f344341881) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createDrainPipeline` from `evlog/pipeline`, and the `AuditActor` and `AuditFields` types from `evlog`, show their documentation again in the published types and in editor hovers. Each doc block sat directly on top of another one, so TypeScript attached it to nothing. `createDrainPipeline` gets its description and usage example back, `AuditActor` the meaning of each actor field, and `AuditFields` the description of each reserved audit field.

- [#1035](https://github.com/evloghq/evlog/pull/1035) [`6a5f8ab`](https://github.com/evloghq/evlog/commit/6a5f8ab3a48df514bf946a98398be59b2e33c11d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Nitro plugin (`evlog/nitro` and `evlog/nitro/v3`, so the Nuxt module too) no longer clears a drain that another Nitro plugin set with `initLogger({ drain })`. Nitro does not await plugins, so evlog's plugin finished after a synchronous plugin and reset the global drain. Request events still reached `evlog:drain` hooks, but standalone loggers (`createLogger`, or `createRequestLogger` in a scheduled task or queue worker) drained nowhere. The drain registered before evlog's plugin settles is now kept.

- [#1082](https://github.com/evloghq/evlog/pull/1082) [`c0fa77f`](https://github.com/evloghq/evlog/commit/c0fa77f6cccb3df0f140a15c914c524665daf894) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Widen the optional `nitro` peer range so that `nitro@3.0.261103-rc` and stable Nitro 3 releases such as `nitro@3.0.0` install without a peer conflict. Before, npm failed with ERESOLVE and pnpm printed a peer warning when a project used either with evlog 2.x.

- [#1098](https://github.com/evloghq/evlog/pull/1098) [`7f6748a`](https://github.com/evloghq/evlog/commit/7f6748a3bd36ce45550e59b48361169de05d5d4b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/nitro/v3` now emits a streamed response's wide event (`text/event-stream`, NDJSON, chunked, AI SDK UI streams) once its body ends or the client leaves, instead of when the headers are sent. Fields set with `log.set()` and errors recorded while the body streams now land on the event instead of being dropped with a `log.set() called after the wide event was emitted` warning, and the event keeps the status the response was sent with. This uses h3's `onDispose`, so it needs h3 2.0.1 or later; older Nitro v3 prereleases keep the header-time emit.

- [#1011](https://github.com/evloghq/evlog/pull/1011) [`6ab90fd`](https://github.com/evloghq/evlog/commit/6ab90fd2a824e1ac2234d6266bc50699e3728b48) Thanks [@adelrodriguez](https://github.com/adelrodriguez)! - `log.fork(label, fn)` now runs `fn` on a request that evlog does not log. Before, on an Elysia route that `exclude` or `include` filters out, or with `enabled: false`, `log` had no `fork`, so `log.fork!(...)` threw `log.fork is not a function` and the route answered 500. The work runs and emits no event. With `waitUntil`, evlog registers the work there, as it does on a logged request. If the work throws, evlog reports the error with `console.error` and `log.fork()` still resolves.

- [#1043](https://github.com/evloghq/evlog/pull/1043) [`c87e32f`](https://github.com/evloghq/evlog/commit/c87e32fd1661a30e95f4bba8744231f4c19eeccc) Thanks [@onmax](https://github.com/onmax)! - `parseError()` now keeps the `why`, `fix` and `link` an `Error` carries as its own properties. An error class that sets `fix` on itself and also has a `data` property, even `undefined`, used to come back with `fix: undefined`. Guidance found in the payload still wins.

- [#1094](https://github.com/evloghq/evlog/pull/1094) [`00e127e`](https://github.com/evloghq/evlog/commit/00e127e67d17453fb43865a21f3bf3ae6b52cc4c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Widen the optional `@nestjs/common`, `@nestjs/core`, `elysia`, `effect`, `hono`, and `next` peer ranges so that the patch versions they already accepted install without a peer conflict. The floors are `@nestjs/common`/`@nestjs/core` >=11.2.8, `elysia` >=1.4.31, `effect` ^4.1.2, `hono` >=4.13.17, and `next` >=16.4.5.

- [#1061](https://github.com/evloghq/evlog/pull/1061) [`8c313b5`](https://github.com/evloghq/evlog/commit/8c313b51c6436c649a4ab31b63166eb2ecc15bab) Thanks [@evlogai](https://github.com/apps/evlogai)! - Sentry logs now carry the reserved `user.id` attribute when the wide event has a user, the same attribute the official Sentry SDK sets from its user scope. The log item container also carries `version: 2`, as the Sentry logs protocol recommends. Before, the id only appeared under the `userId` key.

- [#1015](https://github.com/evloghq/evlog/pull/1015) [`64bac43`](https://github.com/evloghq/evlog/commit/64bac43b0d5153b41ef01fa56304937643b8f70f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - On Hono, React Router and SvelteKit, a request that evlog does not log now gets a logger that accepts every call and emits nothing, on `c.get('log')`, `context.get(loggerContext)` and `event.locals.log`. This covers a route that `include` or `exclude` filters out, and every route after `initLogger({ enabled: false })`. Before, nothing was attached: `c.get('log').set(...)` threw a `TypeError`, the documented Hono `onError` handler threw as well so the request got no response, and `context.get(loggerContext)` threw in React Router loaders. `log.fork()` still runs its work on these requests. `useLogger()` still throws on them.

## 2.35.1

### Patch Changes

- [#1007](https://github.com/evloghq/evlog/pull/1007) [`b9a6239`](https://github.com/evloghq/evlog/commit/b9a6239d6196b2db647ea86adbac2ef0a27aa380) Thanks [@danielroe](https://github.com/danielroe)! - Register the Nitro v3 error handler and plugin in the Nuxt module when running on Nitro 3, so error responses keep their status code and JSON content type under Nuxt 5.

## 2.35.0

### Minor Changes

- [#999](https://github.com/evloghq/evlog/pull/999) [`b69c86e`](https://github.com/evloghq/evlog/commit/b69c86e6815741b0f34fbea4dd0db32702358374) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add three opt-in redaction built-ins that detect credentials by value, under any key and inside longer strings. `apiKeys` masks GitHub, npm, Anthropic, OpenAI, Stripe and Slack tokens and AWS access key IDs to their prefix (`ghp_***`), `privateKey` masks a PEM private key block after its header, and `urlPassword` masks the password in a URL (`postgres://app:***@db`). They are off by default, so `redact: true` logs what it did before. `builtins` runs only the names it lists, so add them next to the defaults:

  ```ts
  redact: {
    builtins: ['creditCard', 'email', 'ipv4', 'phone', 'jwt', 'bearer', 'iban', 'secrets', 'apiKeys', 'privateKey', 'urlPassword'],
  }
  ```

### Patch Changes

- [#974](https://github.com/evloghq/evlog/pull/974) [`75389a3`](https://github.com/evloghq/evlog/commit/75389a3c2415aee4bbc003e766a3318b785bab64) Thanks [@evlogai](https://github.com/apps/evlogai)! - Widen the optional `nitro` peer range so that `nitro@3.0.261029-rc` installs without a peer conflict. Before, npm failed with ERESOLVE and pnpm printed a peer warning when a project used the Nitro release candidate with evlog 2.x.

- [#988](https://github.com/evloghq/evlog/pull/988) [`8a0aef6`](https://github.com/evloghq/evlog/commit/8a0aef6c79b20afbcefa074e4b552ce1ccbd72ec) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Parse stack frames in linear time. A stack line that starts with `at ` and repeats ` (`, which an error message containing a newline puts in the stack, took time that grew with the square of its length: close to 400 ms for a 40,000-character message, and twice that when the line starts with `at async`. The Sentry drain parses stacks in production, and error serialization and pretty output parse them in development, so an error message built from request input could block the event loop. Frames are parsed the same way as before.

- [#981](https://github.com/evloghq/evlog/pull/981) [`3446e4a`](https://github.com/evloghq/evlog/commit/3446e4a30477bd149f41d9e27e0450e9484714d4) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Escape control characters in pretty output on Node. Before, a value such as a user agent containing `\r\x1b[2K` was written to the terminal as is, so it could erase the line it was printed on and write a fake log line in its place. Field keys and values, the request method and path, error messages and guidance, AI fields and tagged logs now print control characters as `\r`, `\n` and `\u001b`, the way JSON output already shows them, so a multi-line value now prints on one line. Tabs are kept. JSON output is unchanged.

- [#963](https://github.com/evloghq/evlog/pull/963) [`15b833e`](https://github.com/evloghq/evlog/commit/15b833eca6b799dbc0bdfa2a7bbdcc2c256b3630) Thanks [@onmax](https://github.com/onmax)! - Keep request errors in Nitro 3 wide events when an earlier async error hook delays evlog's hook. Emit once without late-write warnings.

## 2.34.0

### Minor Changes

- [#918](https://github.com/evloghq/evlog/pull/918) [`e3b6ab2`](https://github.com/evloghq/evlog/commit/e3b6ab259a44c7b037056b19e4c41ced153731fa) Thanks [@evlogai](https://github.com/apps/evlogai)! - The `evlog/vite` plugin now reads `evlog.config.ts` from the Vite root, the same file the CLI, Nuxt and Nitro read, so Vite-based apps (TanStack Start, React Router, SvelteKit, Astro) can keep their settings in the shared file. The file is the base and plugin options override it key by key. Only the serializable settings (`service`, `environment`, `enabled`, `pretty`, `silent`, `sampling`, `minLevel`, `stringify`) are read from the file; its functions (`drain`, `enrich`, `keep`, `plugins`) are not injected by the plugin. Without a file, the plugin output is unchanged. A file that fails to load fails the build with its path in the error.

### Patch Changes

- [#946](https://github.com/evloghq/evlog/pull/946) [`c7c5d8c`](https://github.com/evloghq/evlog/commit/c7c5d8c2d611ec1dfdf99998d650db2df1eb6892) Thanks [@evlogai](https://github.com/apps/evlogai)! - `pnpm dlx evlog <command>` and `pnpm dlx @evlog/cli <command>` work on pnpm 11 instead of hanging. pnpm 11 links packages from its global store, so the `evlog` bin in a dlx install could not find the `@evlog/cli` installed next to it and fetched it again, forever. The bin now also looks for `@evlog/cli` from the `node_modules/.bin` folder that launched it. If a fetch it started still lands back on it, it exits with status 1 and suggests `npx --yes @evlog/cli <command>` instead of fetching a third time.

- [#927](https://github.com/evloghq/evlog/pull/927) [`b395334`](https://github.com/evloghq/evlog/commit/b395334d68b5737a0c08b7d4477194c4f140af86) Thanks [@nathanchase](https://github.com/nathanchase)! - The Nitro plugin and the client ingest route no longer throw `Cannot read properties of undefined (reading 'catch')` on every request under Nitro 3. hookable 6 returns `undefined` from `callHook` when no `evlog:drain` hook is registered or every registered hook is synchronous, and evlog now accepts that.

## 2.33.0

### Minor Changes

- [#855](https://github.com/evloghq/evlog/pull/855) [`a45bdd3`](https://github.com/evloghq/evlog/commit/a45bdd3f982677c8b0e7d310ec671789c81bbb76) Thanks [@JustYannicc](https://github.com/JustYannicc)! - Add `evlog/effect` for Effect 4, in beta: its exports and the fields it writes may change in a minor release. Provide `routerLayer(options)` to an `HttpRouter` or `HttpApi` and every request emits one wide event, with the failure read from the `Cause` and the status the client received. Handlers read the event with `yield* EvlogLogger` (or `yield* useLogger<Fields>()` for typed fields), and `withLogger('action')` turns a job, queue message or Durable Object alarm into its own event. Events carry the unit's `traceId` and `spanId` and continue an incoming `traceparent`. `loggerLayer()` folds `Effect.log*` calls into the current event, and `initLoggerLayer(config)` initializes evlog and flushes a pipeline drain on shutdown. The entry point uses no `AsyncLocalStorage`, so it runs on Cloudflare Workers without `nodejs_compat`.

- [#856](https://github.com/evloghq/evlog/pull/856) [`25de5f0`](https://github.com/evloghq/evlog/commit/25de5f09f3e98049508cf0edf76d3dacc3cd2bd8) Thanks [@JustYannicc](https://github.com/JustYannicc)! - Add `issues` to the Sentry drain. With `createSentryDrain({ issues: true })`, `error` and `fatal` wide events are also sent as Sentry error events, so they open issues and trigger issue alerts. Events with a 4xx status (a thrown 404, 401 or validation 400) stay logs and open no issue. Each issue carries the wide event's trace context (`traceId`, `spanId`, `parentSpanId`), the same `trace_id` as its structured log, the error stack as frames, `service` and the configured `tags` as tags, `userId` or `user.id` as the user, and `METHOD /path` or `action` as the transaction. Events without a `traceId` get one generated, shared by the log and the issue. Issues are sent one at a time after the logs and are best-effort: a failed issue request does not fail the batch. The option defaults to `false`, so existing setups keep sending logs only.

- [#872](https://github.com/evloghq/evlog/pull/872) [`8f3ccc7`](https://github.com/evloghq/evlog/commit/8f3ccc707f4032c0bfde4aa1d1c85c1f2ef60749) Thanks [@evlogai](https://github.com/apps/evlogai)! - Warn at runtime when a removed v2 API is used. Each deprecated API now prints one `console.warn` per process, on call, that names the replacement and states that the API is removed in v3. The warning is plain `console.warn` and never goes through evlog's logger or drains. It is silent when `NODE_ENV` is `production` or `test`, under Vitest or Jest, or when `EVLOG_NO_DEPRECATION_WARNINGS=1` (or `true`) is set.

  Covered in this release: `evlog/browser` (use `evlog/http`), `createPostHogEventsDrain()` (use `createPostHogDrain({ mode: 'events' })`), the Axiom `token` option and its `AXIOM_TOKEN` / `NUXT_AXIOM_TOKEN` variables, the Better Stack `sourceToken` option and its `BETTER_STACK_SOURCE_TOKEN` / `NUXT_BETTER_STACK_SOURCE_TOKEN` variables, the Nuxt `evlog.axiom.token` option, and the eve `redactMessage` option. The Axiom and Better Stack alias warnings are no longer printed in production. Types and the `evlog/toolkit` storage re-export are marked `@deprecated` only.

### Patch Changes

- [#875](https://github.com/evloghq/evlog/pull/875) [`aa9e358`](https://github.com/evloghq/evlog/commit/aa9e3588c467a12d9e8a67606a02b4f289e184b2) Thanks [@vasilistotskas](https://github.com/vasilistotskas)! - In the browser, an `Error` inside an event field is now serialized the same way as `log.error(err)`, with `name`, `message`, `stack`, `cause` and fields such as `status` and `statusCode`, instead of being sent as `{}`. This covers the object form of the client `log.info/warn/error/...({ ... })` at any depth, as the server logger already does, so `log.error({ action: 'checkout', error })` keeps both the action and the error. An Error inside an error's own `cause` or `data` is serialized too, an object that defines `toJSON` is left to it, and an event whose level is not logged is not read.

- [#863](https://github.com/evloghq/evlog/pull/863) [`c7e8097`](https://github.com/evloghq/evlog/commit/c7e8097d862b5da5c6ca1e3d3a81a8f68189a19b) Thanks [@evlogai](https://github.com/apps/evlogai)! - Split Datadog log batches into requests of at most 1000 entries. The Logs intake accepts at most 1000 entries per request, but a batch above 1000 (from `batch.size` or a direct `sendBatchToDatadog` call) was sent as one request. It is now sent as several requests of up to 1000 entries each. Batches of 1000 or fewer are unchanged, and retry behavior is unchanged.

- [#865](https://github.com/evloghq/evlog/pull/865) [`7dec758`](https://github.com/evloghq/evlog/commit/7dec75821ad794fd73bf5cd614ff0e1b7b6e3c98) Thanks [@evlogai](https://github.com/apps/evlogai)! - Send Datadog log batches gzip-compressed. The request carries `Content-Encoding: gzip`, as Datadog recommends for the Logs intake, so less data goes over the network. The intake's 5 MB limit applies to the uncompressed payload, so gzip does not raise how much a batch can hold. The payload and the response handling are otherwise unchanged.

- [#892](https://github.com/evloghq/evlog/pull/892) [`6f6b537`](https://github.com/evloghq/evlog/commit/6f6b5372c438f74e19123ef68966630b75ed9fa7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/eve` reports `ai.model` and `ai.provider` again on eve 0.76, which moved the model id from `session.started` to `step.started`. The turn event carries the model of its last step, so a gateway fallback shows the model that served the turn. The `model` option and the `session.started` model are still used when no step reports one.

  Subagent calls are recorded again in `eve.subagents` on eve 0.76, which no longer emits `subagent.*` events. evlog now reads the `subagent-call` and `remote-agent-call` actions and their results: each entry has the subagent name, the tool name, `status` (`called`, `completed` or `failed`), the duration and the error message. The subagent's output is not recorded, and a remote agent is marked `remote: true`. The `ai.tools` entry for a subagent call now measures its duration from the call instead of from the start of the step. Background tasks reported through `task.started` and `task.settled` are not tracked yet.

- [#890](https://github.com/evloghq/evlog/pull/890) [`dccaf5c`](https://github.com/evloghq/evlog/commit/dccaf5c795797d348af5b8620ac268efad4e4798) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix the Nuxt client ingest endpoint (`/api/_evlog/ingest`) answering 500 to a request whose `Origin` is `null`, as sandboxed iframes send, or whose `Referer` is not a URL. It now answers 403, like any other origin that does not match the host.

- [#898](https://github.com/evloghq/evlog/pull/898) [`396f7b1`](https://github.com/evloghq/evlog/commit/396f7b1ae167d3a41f5d93a1c97e8ad02e57b5a2) Thanks [@evlogai](https://github.com/apps/evlogai)! - `log.set()` no longer exposes fields hidden by a `toJSON` method when the same key is set twice. An object whose `toJSON` leaves fields out keeps that `toJSON` on the merged copy, so a second `set()` under the same key does not log the hidden fields.

- [#884](https://github.com/evloghq/evlog/pull/884) [`6e59678`](https://github.com/evloghq/evlog/commit/6e5967869aa1917ec6dd06196c6e055f0efdf180) Thanks [@nathanchase](https://github.com/nathanchase)! - A wide event no longer gets lost when the same plain object is logged as a field and then thrown as an error's `data`, for example `log.warn('failed', { error: payload })` followed by `throw createError({ data: payload })`. evlog used to keep the caller's object in the event and merge the error into it, which made the object contain itself. Redaction then overflowed the stack, and without redaction `JSON.stringify` threw. evlog now copies a plain object before merging into it, so it never writes into an object you passed in. Objects that are never merged into are stored as before, with no copy.

  A `__proto__` key in logged fields, such as one from `JSON.parse` of a request body, is now stored as a field. It used to be merged into `Object.prototype`.

- [#867](https://github.com/evloghq/evlog/pull/867) [`a1467e2`](https://github.com/evloghq/evlog/commit/a1467e299c317184f65d61e5cf38f30458061e7f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix the built-in `email` and `jwt` redaction patterns, which took quadratic time on long strings: a 64 KiB value with no `@` blocked the event loop for about 2 seconds, and redaction is on by default in production. Both patterns now run in linear time, under 15 ms for the same input. Addresses and tokens are masked as before, except that an email local part longer than 64 characters (invalid under RFC 5321) keeps its leading characters.

- [#893](https://github.com/evloghq/evlog/pull/893) [`2edb43d`](https://github.com/evloghq/evlog/commit/2edb43d5eceefce81c8828d193d709a02e6fdd85) Thanks [@HugoRCD](https://github.com/HugoRCD)! - HTTP drains now retry a `408 Request Timeout` response, with the same backoff and attempt limit as `429` and `5xx`. A `408` used to fail the request on the first attempt and drop the batch. This covers every drain built on the shared HTTP client: Axiom, Better Stack, ClickHouse, Datadog, HyperDX, Loki, OTLP, PostHog, Sazabi and Sentry. Other `4xx` responses are still not retried.

- [#880](https://github.com/evloghq/evlog/pull/880) [`a0187db`](https://github.com/evloghq/evlog/commit/a0187db7a500e5a51bcaa98e5f32ca1fe6df42e5) Thanks [@evlogai](https://github.com/apps/evlogai)! - The Sentry drain's `issues` option now reads an error's `status` before its legacy `statusCode` when it decides whether an event is a 4xx. An `EvlogError` carries both, so an error whose two values disagree is classified by `status`. Logs and the drained wide event are unchanged.

- [#864](https://github.com/evloghq/evlog/pull/864) [`1546dfb`](https://github.com/evloghq/evlog/commit/1546dfb181c461f8233086649de320eac04a2222) Thanks [@evlogai](https://github.com/apps/evlogai)! - Split Sentry log batches into envelopes of at most 100 logs. Sentry's log protocol does not allow more than 100 logs per `log` envelope, but a batch above 100 (from `batch.size` or a direct `sendBatchToSentry` call) was sent as one envelope. It is now sent as several envelopes of up to 100 logs each. Batches of 100 or fewer are unchanged.

- [#866](https://github.com/evloghq/evlog/pull/866) [`ca4abc9`](https://github.com/evloghq/evlog/commit/ca4abc9f21727b1e9f3cfbeefa5c8d4f06e0b8dd) Thanks [@evlogai](https://github.com/apps/evlogai)! - Send the evlog SDK identity to Sentry. Every log now carries `sentry.sdk.name` (`evlog`) and `sentry.sdk.version` attributes, which Sentry's log protocol requires on every log, and each envelope header carries an `sdk` field. Logs also carry the event's `span_id` when the event has one, so Sentry can link a log to its span. Existing fields are unchanged, so no setup change is needed.

- [#875](https://github.com/evloghq/evlog/pull/875) [`aa9e358`](https://github.com/evloghq/evlog/commit/aa9e3588c467a12d9e8a67606a02b4f289e184b2) Thanks [@vasilistotskas](https://github.com/vasilistotskas)! - A logged error no longer carries the `data` or `internal` fields that its own `toJSON` leaves out, on the server and in the browser, whether passed as `log.error(err)` or inside an event. Its name, message, stack, cause and status fields are still logged. `EvlogError` keeps `internal`, since its `toJSON` shapes the HTTP response, not the log.

  On the server, an object that defines `toJSON` inside a `log.*({ ... })` event is now serialized by that method even when it holds an `Error`. It used to be copied into a plain object to serialize the Error, which dropped `toJSON` and sent the fields it leaves out.

- [#877](https://github.com/evloghq/evlog/pull/877) [`07177ec`](https://github.com/evloghq/evlog/commit/07177eca97a602dee0b9dcf288cff22fe2c48834) Thanks [@HugoRCD](https://github.com/HugoRCD)! - In the browser, errors are serialized the way the server logger does it: an h3 or Nuxt error that wraps another is logged once instead of repeating its message and stack, and the options object `createError()` keeps as `cause` is dropped. With `pretty: true`, DevTools now receives the logged Error itself, with its stack. On the server, `why`, `fix` and `link` are logged on any error, not only on `EvlogError`.

- [#895](https://github.com/evloghq/evlog/pull/895) [`6203a07`](https://github.com/evloghq/evlog/commit/6203a076bf209118528ae2f562b75bbd73f5fa03) Thanks [@evlogai](https://github.com/apps/evlogai)! - The published packages no longer ship `.map` files. They pointed to `src/`, which is not part of the package, so they only added to the install size. `evlog` drops from 340 files (about 2.09 MB unpacked) to 183 files (about 905 KB). No runtime or API change.

- [#889](https://github.com/evloghq/evlog/pull/889) [`84d31be`](https://github.com/evloghq/evlog/commit/84d31bef0e8f25f6422a250c7de03614ac08ed0d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix the local stream server (`startStreamServer`, `stream: true` in Nuxt and Next.js) accepting browser pages from other sites when no `token` is set. It matched the `Origin` host by prefix, so a page on `https://localhost.example.com` could read the live events, and it never checked `Host`, so a page on a domain that resolves to `127.0.0.1` could too. Without a token, it now accepts a request only when `Host` is `localhost`, `127.0.0.1` or `[::1]` and `Origin`, if sent, names one of them exactly. The Nuxt discovery route `/api/_evlog/stream-info` no longer answers with `Access-Control-Allow-Origin: *`: it allows loopback origins only.

## 2.32.0

### Minor Changes

- [#852](https://github.com/evloghq/evlog/pull/852) [`0f5970d`](https://github.com/evloghq/evlog/commit/0f5970d0e0c17cea249751819b5c521136b3e330) Thanks [@alex-holovach](https://github.com/alex-holovach)! - Add the Sazabi drain adapter (`evlog/sazabi`). It sends wide events to a Sazabi log stream over OTLP/HTTP, reusing the OTLP adapter's encoding. The stream's intake URL carries its key, so configuration is one variable: `SAZABI_INTAKE_URL` (optional `SAZABI_SERVICE_NAME`, falling back to `OTEL_SERVICE_NAME`). `createSazabiDrain()` also accepts `endpoint`, `serviceName`, `resourceAttributes`, `timeout` and `retries`, and an intake URL pasted with its `/v1/logs` suffix is used as is. Records use the compact OTLP shape by default (a one-line summary body and dotted attributes); `recordShape: 'json'` sends the serialized event instead. `sendToSazabi` and `sendBatchToSazabi` send events directly.

### Patch Changes

- [#843](https://github.com/evloghq/evlog/pull/843) [`f3541b1`](https://github.com/evloghq/evlog/commit/f3541b1573a9482abc16f09365ed7076c6bc4f62) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `request.log` on `@nestjs/platform-fastify`. `EvlogModule` now sets the evlog logger on `FastifyRequest.log` before guards, interceptors, pipes, and controllers run, so `request.log.set(...)` no longer throws `TypeError: request.log.set is not a function`. `FastifyRequest.log` is typed as the evlog logger when `evlog/nestjs` is imported.

## 2.31.0

### Minor Changes

- [#807](https://github.com/evloghq/evlog/pull/807) [`7e6282a`](https://github.com/evloghq/evlog/commit/7e6282ad8ad43d440285930b63c6c2ff635282ef) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The Nuxt and Nitro modules (v2 and v3) load `evlog.config.ts` (or `.mts`, `.js`, `.mjs`), the nearest one from the app up to the workspace root, and bundle it into the server. Options passed to the module, or set under the `evlog` key in `nuxt.config.ts`, override the file with the same merge as `extends`. The `drain`, `enrich` and `keep` of the file run next to the `evlog:drain`, `evlog:enrich` and `evlog:emit:keep` hooks, and a drain built with `createDrainPipeline()` is flushed when the server closes. On Nuxt the browser logger takes `enabled`, `pretty` and `minLevel` from the file too, unless the `evlog` key in `nuxt.config.ts` or a `NUXT_PUBLIC_EVLOG_*` variable sets them. `defineEvlogHook()` from `evlog/eve` takes the settings of `evlog.config.ts`, so an Eve agent spreads its config into the hook: `defineEvlogHook({ ...config, message: 'preview' })`. Its logger settings start the logger on the first turn, and `init` still replaces them when given.

- [#805](https://github.com/evloghq/evlog/pull/805) [`7951563`](https://github.com/evloghq/evlog/commit/7951563d3a86335249d08b4c4e55ccd8e92d5ff0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `defineEvlog()` accepts `extends`, another config to build on, such as a preset published to npm. Objects merge key by key with the config winning on each key, lists are replaced except `redact.paths`, `redact.patterns` and `sampling.keep`, which add up, `plugins` merge by `name`, and a config extends one level only. `mergeEvlogConfig()` applies the same merge outside `defineEvlog()`. `EvlogConfig` also takes `map` and `logs`, the settings `evlog map` and `evlog logs` read from `evlog.config.ts`, and `toLoggerConfig()` and `toMiddlewareOptions()` leave them out.

- [#834](https://github.com/evloghq/evlog/pull/834) [`b1880ab`](https://github.com/evloghq/evlog/commit/b1880ab766d1da012795bd11727b7ee6c06ec72c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `log.fork()` returns a promise that resolves once the child event has drained, and never rejects. Await it when a write in the child, such as an audit routed to `auditOnly(sink, { await: true })`, must land before the response. With `waitUntil` set, `log.fork()` registers the child with it when called, so an unawaited fork drains before the runtime stops and `ForkLifecycle.onChildExit` fires after the child's drain. A failure after the child event is emitted, such as a throwing console write, is now logged with `console.error` instead of being dropped. Forks you leave unawaited need `void log.fork(...)` under a `no-floating-promises` lint rule.

- [#836](https://github.com/evloghq/evlog/pull/836) [`f3613ee`](https://github.com/evloghq/evlog/commit/f3613ee77be5f7eceec3d818af2a4307254d01bf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Redact secrets by key name. A new `secrets` built-in, on by default with the other built-ins, replaces the value of any key ending in `password`, `passwd`, `secret` or `token` (case-insensitive, at any depth) with `replacement`. So `password`, `newPassword`, `client_secret` and `accessToken` no longer reach production logs, while counters such as `totalTokens` and `tokensPerSecond` are kept. Values are replaced in full, booleans and `null` are left alone, and listing `builtins` without `'secrets'` turns it off. `evlog config` lists `secrets` among the built-ins.

- [#811](https://github.com/evloghq/evlog/pull/811) [`567bc62`](https://github.com/evloghq/evlog/commit/567bc62ddd87342d20fc7a42745521beb561879d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Apply `sampling.rates` to browser logs received on the client ingest endpoint. Client events previously skipped head sampling entirely, so `info: 0` still sent every client info log to your drains. A sampled-out client event is now dropped before enrichment and draining, with the same defaults as server events: errors and fatal are kept, trace is dropped unless `sampling.rates.trace` is set. If you tuned rates for server traffic only, check that they still fit your client volume.

### Patch Changes

- [#816](https://github.com/evloghq/evlog/pull/816) [`db19fc2`](https://github.com/evloghq/evlog/commit/db19fc241b6521f561e351263e8c7fb780f0dadf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `captureOutput` in `evlog/next/instrumentation` sending evlog's own events to drains a second time: in JSON mode, each wide event printed to stdout came back as a `log.info` event, and error events as `log.error` through stderr. evlog now marks its own writes so the capture passes them through.

- [#810](https://github.com/evloghq/evlog/pull/810) [`d476140`](https://github.com/evloghq/evlog/commit/d476140b5ec8c39380d0582db3ecbb21cc626d0e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix every client log being silently dropped in Nuxt when `minLevel` is not set: the public runtime config turns the unset value into `''`, which no level passed. The client logger now falls back to `'debug'` for any value that is not a valid level.

- [#829](https://github.com/evloghq/evlog/pull/829) [`b49915d`](https://github.com/evloghq/evlog/commit/b49915dd8ce7518ea313ea589f1c92f1ffd10ddc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Stop wide events from repeating an error made with h3's `createError({ statusCode, message })` under `error.cause`. h3 keeps that options object as `cause`, so the event carried the message and status code twice. evlog now drops the `cause` when it only restates fields the error already has, and keeps it when it carries anything else.

- [#816](https://github.com/evloghq/evlog/pull/816) [`db19fc2`](https://github.com/evloghq/evlog/commit/db19fc241b6521f561e351263e8c7fb780f0dadf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix every route returning 500 with `Cannot find package 'evlog'` in a Next.js app built with Turbopack and deployed without `node_modules` (Vercel, `output: 'standalone'`) when root `instrumentation.ts` uses `defineNodeInstrumentation({ ... })`. The gate loaded `evlog/next/instrumentation/create` through a computed `import()` that the build left out of the output file trace. It now imports the module behind `process.env.NEXT_RUNTIME === 'nodejs'`, so Next.js bundles it into the Node.js build and drops it from the Edge build. With webpack, the module used to load unbundled from `node_modules`, where `NEXT_RUNTIME` is unset, so `captureOutput` never applied. It applies now.

- [#830](https://github.com/evloghq/evlog/pull/830) [`d419b9c`](https://github.com/evloghq/evlog/commit/d419b9cd7070bf992adcc7ab977b51cf4a6acdf4) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Stop `evlog/next` from logging "`after` was called outside a request scope" when a streamed response (SSE, NDJSON, AI SDK streams) completes or the client disconnects. A streamed response now registers its `waitUntil` while the handler is still running, and the drain started when the body finishes joins that registration. The same applies to any integration given a `waitUntil` option, such as Hono and Cloudflare Workers.

- [#837](https://github.com/evloghq/evlog/pull/837) [`b3b3b35`](https://github.com/evloghq/evlog/commit/b3b3b35a7cba1bdba7c84e824483048b03bcf92f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Stop Nitro and Nuxt from printing an error a second time when evlog already records it. In production, an unhandled error or a `fatal` one produced both the wide event and Nitro's `[request error] [unhandled]` block with its stack. evlog's error handler now skips Nitro's default logging whenever the request has a wide event. Nitro still logs the error when evlog is disabled, the route is excluded, or the plugin is not registered.

- [#819](https://github.com/evloghq/evlog/pull/819) [`e7c954b`](https://github.com/evloghq/evlog/commit/e7c954bf5adfb3befa4e676342db89eab0ddc85d) Thanks [@evlogai](https://github.com/apps/evlogai)! - Stop Nitro and Nuxt from printing expected `createError` 4xx responses as `[request error] [unhandled]` in production. The wide event already records these errors, so evlog's Nitro error handler now skips Nitro's default logging for `EvlogError` with a status below 500. Server errors and errors that are not from evlog are still logged by Nitro.

- [#821](https://github.com/evloghq/evlog/pull/821) [`6887f13`](https://github.com/evloghq/evlog/commit/6887f13327b617e256115fab2c4872c7ef7e8993) Thanks [@evlogai](https://github.com/apps/evlogai)! - Client events received by the Nuxt and Nitro ingest endpoint are now printed to stdout, the same way server events are. Before, they were only sent to drains, so an app without a drain accepted browser logs with a 204 and they never showed up anywhere. Events still reach your drains, and `silent: true` still suppresses the console output.

- [#838](https://github.com/evloghq/evlog/pull/838) [`94043b1`](https://github.com/evloghq/evlog/commit/94043b18926d10e6ec3823e361c478cc2c1e846a) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Redact client events received by the Nuxt and Nitro ingest endpoint. The route built its own wide event and skipped the global `redact` config, so in production a browser event carrying an email or a card number reached stdout and every drain unmasked, while server events were redacted. Client events now go through the same redaction before enrichers, stdout and drains.

- [#817](https://github.com/evloghq/evlog/pull/817) [`038de6a`](https://github.com/evloghq/evlog/commit/038de6a0c041a16bef228dcb243aac968053228a) Thanks [@evlogai](https://github.com/apps/evlogai)! - Fix the built-in `email` redaction masking pnpm store paths in stack traces. Segments such as `node_modules/.pnpm/h3@1.15.11/...` were rewritten to `h***@***.11`, so drained `error.stack` values lost the package name and version. The email pattern now requires a letters-only top-level domain, so real addresses are still masked as `a***@***.com`.

- [#794](https://github.com/evloghq/evlog/pull/794) [`bd3558d`](https://github.com/evloghq/evlog/commit/bd3558dbcc56965d8ff2d57ff4d2965db7b4280b) Thanks [@evlogai](https://github.com/apps/evlogai)! - Fix custom RegExp `redact.patterns` declared in `nuxt.config.ts` (or Nitro module options) being silently dropped: patterns are now serialized as `{ source, flags }` across the config bridges and rebuilt into RegExp on the server. A pattern object without a `source` field is reported instead of skipped, and a function-valued `redact.replacement` / `redact.transform` in the Nuxt module now prints the same warning the standalone Nitro modules already print.

- [#835](https://github.com/evloghq/evlog/pull/835) [`e02edd1`](https://github.com/evloghq/evlog/commit/e02edd171d9adaac9f04e9e75e021df85ce5c82c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `debug()` to the request logger. `useLogger(event).debug('...')` threw `log.debug is not a function`, though the generated `AGENTS.md` tells agents to use `log.debug()` for step detail. It now records a `debug` entry in `requestLogs` and merges its context, without raising the event level, and the `evlog/vite` plugin strips it from production builds like the global `log.debug()`.

- [#804](https://github.com/evloghq/evlog/pull/804) [`49af75e`](https://github.com/evloghq/evlog/commit/49af75eb53e3bb9bb0642c607328b04d9f0472a0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Nuxt and Nitro apps that set `silent: true` in the module options no longer print `silent mode is enabled but no drain is configured` at startup. The logger starts from those options before the server plugins attach the drain, so the warning fired even with an `evlog:drain` hook. Standalone `initLogger({ silent: true })` without a drain still warns.

- [#826](https://github.com/evloghq/evlog/pull/826) [`670db27`](https://github.com/evloghq/evlog/commit/670db2784f026145a0f44b6130bd641959f0d53c) Thanks [@evlogai](https://github.com/apps/evlogai)! - Stop the Nuxt client transport endpoint from emitting a request wide event for every batch of client logs. A successful `POST /api/_evlog/ingest` (204) no longer adds a server event next to each `source: "client"` event, in drains or on the console. Failed transport requests (4xx and 5xx) still emit, so a broken transport stays visible. A custom `transport.endpoint` is honoured, and an explicit `exclude` pattern still excludes the route.

- [#825](https://github.com/evloghq/evlog/pull/825) [`2bbd392`](https://github.com/evloghq/evlog/commit/2bbd39292bef4e53f3d6bf341687b86145881761) Thanks [@evlogai](https://github.com/apps/evlogai)! - Stop wide events from repeating the whole error under `error.cause` when h3 wraps a thrown error. h3 keeps the original error as `cause` and copies its message and stack, so every error event carried the message, stack and payload twice. evlog now serializes the original error once and keeps the h3 status fields (`statusCode`, `statusMessage`, `data`). A `cause` that is a different error is still kept.

## 2.30.1

### Patch Changes

- [#774](https://github.com/evloghq/evlog/pull/774) [`5ca8bd4`](https://github.com/evloghq/evlog/commit/5ca8bd4fbe481acaf05dd226e5cfc44618dd50c9) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `readFsLogs()` and `tailFsLogs()` from `evlog/fs` now read files the drain wrote with `pretty: true`, assembling each indented event, where they used to skip every line of them as malformed.

- [#778](https://github.com/evloghq/evlog/pull/778) [`88d2c9f`](https://github.com/evloghq/evlog/commit/88d2c9f2254a41e6ff7b744b4cbeac844a6b0023) Thanks [@adelrodriguez](https://github.com/adelrodriguez)! - An `Error` inside an event field is now serialized the same way as `log.error(err)`, with `name`, `message`, `stack`, and `cause`, instead of being written as `{}`. This covers the object form of `log.info/warn/error/...({ ... })` at any depth, and `set()` plus the context argument of the level methods on a request logger.

- [#780](https://github.com/evloghq/evlog/pull/780) [`8fabc14`](https://github.com/evloghq/evlog/commit/8fabc14aff3ca30089fbb246b7747d6cd2907220) Thanks [@simplyzetax](https://github.com/simplyzetax)! - `withEvlog` and `defineWorkerFetch` (`evlog/workers`) keep the type of an annotated `ctx`, so a handler typed with Cloudflare's `ExecutionContext` reaches `ctx.exports`, `ctx.props` and `ctx.passThroughOnException()` without a cast. An unannotated `ctx` is still `WorkerExecutionContext`.

## 2.30.0

### Minor Changes

- [#743](https://github.com/evloghq/evlog/pull/743) [`9000215`](https://github.com/evloghq/evlog/commit/9000215b8053c4cbabf36d9b40205b299abf9184) Thanks [@evlogai](https://github.com/apps/evlogai)! - Add a default export so `import logger from 'evlog'` works like pino and consola: every call prints immediately, with no `initLogger()` needed. It is the bare `log` API under the default slot, so `logger.info('tag', 'message')`, `logger.info('message')` and `logger.info({ event })` all output right away. For wide events with drains and sampling, `initLogger()` and `createLogger()` stay the documented path.

  Running in production without `initLogger()` now warns once on the first emitted event, pointing at `initLogger({ drain })`: without it events carry the default service and environment, skip redaction, and reach no drain. Apps that already call `initLogger()` see no change.

- [#731](https://github.com/evloghq/evlog/pull/731) [`46cad75`](https://github.com/evloghq/evlog/commit/46cad756f1c15bdd6580f53e86b21980242e368a) Thanks [@evlogai](https://github.com/apps/evlogai)! - Add an `enrichTurn` option to `defineEvlogHook()` in `evlog/eve`. It runs once per turn where the turn logger is created, with the eve session in scope, so enrichers can reach `ctx.session.auth` and the session lineage instead of only HTTP-shaped context. Returned fields merge onto the turn event over the built-in `eve`, `agent` and `channel` fields, and stay turn-scoped: they are not carried across turns of the same session. The existing `enrich` option keeps its HTTP-shaped context.

- [#754](https://github.com/evloghq/evlog/pull/754) [`aebed60`](https://github.com/evloghq/evlog/commit/aebed601afce00aeeb4250cf1b075d4504067f5d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog` now ships the `evlog` executable: once evlog is installed, `npx evlog init`, `npx evlog map`, `npx evlog doctor` and `npx evlog agents` are available without adding anything. The executable runs `@evlog/cli` when it is installed and otherwise fetches it with the package manager that launched it (`npx`, `pnpm dlx`, `bunx`, `yarn dlx`), so `evlog` gains no dependency. Add `@evlog/cli` as a dev dependency for a pinned, instant run in CI. `@evlog/cli` now declares `evlog` as a peer dependency instead of a dependency, so a project carries one copy of the logger.

- [#742](https://github.com/evloghq/evlog/pull/742) [`3fc8c1f`](https://github.com/evloghq/evlog/commit/3fc8c1fa7d938c3c504d77061d59c1f84b2765f2) Thanks [@evlogai](https://github.com/apps/evlogai)! - Add `fatal` and `trace` log levels. `log.fatal()` emits an error-level event that sampling always keeps, and `log.trace()` emits a debug-level event that is dropped by default; opt in with `sampling.rates.trace`. Both levels flow through console output, colors, OTLP severity mapping, Datadog status mapping and the ingest validation, and the request logger accepts `fatal()` and `trace()` entries (`trace` never raises the event level, `fatal` escalates it above `error`).

- [#748](https://github.com/evloghq/evlog/pull/748) [`7af9caf`](https://github.com/evloghq/evlog/commit/7af9caf4d3f01328f8056e3218dbb0bdf652c086) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Align the OTLP adapter with the OpenTelemetry exporter specification. `createOTLPDrain()` now reads `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` (used as the full logs URL, without appending `/v1/logs`), `OTEL_EXPORTER_OTLP_LOGS_HEADERS` (merged over `OTEL_EXPORTER_OTLP_HEADERS`) and `OTEL_RESOURCE_ATTRIBUTES`, so a deployment already configured for an OTel SDK needs no evlog-specific variables. A new `compression: 'gzip'` option, also read from `OTEL_EXPORTER_OTLP_[LOGS_]COMPRESSION`, gzips the request body.

  Fix attribute encoding in the OTLP, HyperDX and PostHog adapters: non-integer numbers are sent as `doubleValue` instead of strings, and arrays of a single primitive type as `arrayValue`, so backends can aggregate and filter on them. Malformed or all-zero `traceId` / `spanId` values are kept as attributes instead of being placed in the record's trace fields, where collectors reject them. Events that differ in `version`, `region` or `commitHash` no longer share a resource, and the instrumentation scope carries the evlog version.

- [#750](https://github.com/evloghq/evlog/pull/750) [`5e0d543`](https://github.com/evloghq/evlog/commit/5e0d5437db3db92ba663f26f7a6a11c29376b1e2) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `protocol: 'http/protobuf'` to the OTLP adapter for collectors and gateways that only accept protobuf. The protocol is also read from `OTEL_EXPORTER_OTLP_LOGS_PROTOCOL` and `OTEL_EXPORTER_OTLP_PROTOCOL`. The encoder has no dependencies and is loaded only when selected; it is also exported as `encodeOTLPLogsRequest()` from `evlog/otlp/protobuf`. Integers outside the safe integer range are now sent as `doubleValue` instead of a rounded `intValue`.

- [#749](https://github.com/evloghq/evlog/pull/749) [`11e1d4f`](https://github.com/evloghq/evlog/commit/11e1d4f0c7e3be5d3f3da4a695e3ba713efdbaad) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createTraceContextEnricher()` no longer sets `event.spanId` from an incoming `traceparent`. That span belongs to the caller, so linking the event to it pointed log-to-span correlation one level too high. The id is now recorded as `event.parentSpanId` (and `traceContext.parentSpanId`), and `event.spanId` is left for your tracer to set from the active server span, for example `trace.getActiveSpan()?.spanContext().spanId` with OpenTelemetry. If you relied on the enricher for `spanId` in the OTLP or Datadog adapters, set it from the active span.

  The OTLP adapter's default `json` record shape now sends nested objects as OTLP key-value lists (`kvlistValue`) instead of JSON strings, so collectors and backends can read their fields. The `compact` shape is unchanged.

  A new `semanticConventions: true` option on `createOTLPDrain()` adds OpenTelemetry semantic convention attributes next to the evlog field names: `http.request.method`, `url.path`, `http.response.status_code`, `user_agent.original`, `exception.*` and `gen_ai.*` (model, provider, response id, token usage, finish reasons), plus the `deployment.environment.name` resource attribute. It becomes the default in the next major.

### Patch Changes

- [#725](https://github.com/evloghq/evlog/pull/725) [`543b00f`](https://github.com/evloghq/evlog/commit/543b00fd7410ac3a11783e127ea30f89d4262baf) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Allow Eve agents to disable subagent lifecycle subscriptions with `subagentEvents: false` when those events do not carry hook session context.

- [#764](https://github.com/evloghq/evlog/pull/764) [`24ffe06`](https://github.com/evloghq/evlog/commit/24ffe064e67a9ac46a86f4960ee9015226604457) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Measure `durationMs` before tail-sampling `keep` hooks run, so a hook that awaits I/O no longer inflates the request duration on the emitted event.

- [#741](https://github.com/evloghq/evlog/pull/741) [`fe75141`](https://github.com/evloghq/evlog/commit/fe7514179827cac062a96527d58c651bc1ee4e89) Thanks [@evlogai](https://github.com/apps/evlogai)! - Support printf-style interpolation in `log` messages: `%s`, `%d`, and `%j` in a message string are formatted with the extra arguments, matching node's `util.format` semantics for the supported specifiers. Interpolation applies to the message only, never to field values, and the formatter stays tree-shakeable.

- [#738](https://github.com/evloghq/evlog/pull/738) [`5b4a493`](https://github.com/evloghq/evlog/commit/5b4a49387936a64c5ed7c5ff5b036d9bb0587d7b) Thanks [@jamalkamaladdin](https://github.com/jamalkamaladdin)! - Serialize an `Error` in `error.cause` the same way as the top-level error, with `name`, `message`, `stack` and its metadata fields. A wrapped driver error such as the `pg` error inside a `DrizzleQueryError` no longer reaches drains as `{}`, and a cause chain that loops back emits `[Circular]`.

- [#764](https://github.com/evloghq/evlog/pull/764) [`24ffe06`](https://github.com/evloghq/evlog/commit/24ffe064e67a9ac46a86f4960ee9015226604457) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Write the console line after enrichers run. Fields added in `enrich` (UserAgent, Geo, TraceContext, `@evlog/signals` verdicts, your own plugins) now appear in stdout and in platform logs such as Vercel, not only in drains. Events that neither enrich nor drain are printed as before.

## 2.29.0

### Minor Changes

- [#669](https://github.com/evloghq/evlog/pull/669) [`4debb2d`](https://github.com/evloghq/evlog/commit/4debb2d3301d104ba4196306b0227acc11ac6b8a) Thanks [@evlogai](https://github.com/apps/evlogai)! - Add `prompt` and `output` options to the AI SDK integration. Each one independently captures one direction of the model call: `prompt: true` adds `ai.prompt` (the formatted prompt sent to the first model call) and `output: true` adds `ai.output` (the text generated by the last model call). Both accept `maxLength` truncation and a `transform` hook for redaction. Off by default.

  The pretty console output renders `ai.prompt` and `ai.output` as tree entries (one line per message block, truncated for the terminal). The full text stays in the wide event.

### Patch Changes

- [#660](https://github.com/evloghq/evlog/pull/660) [`07db128`](https://github.com/evloghq/evlog/commit/07db12893f8c3dfa59ce4ca49c83f5c4c4600ae0) Thanks [@evlogai](https://github.com/apps/evlogai)! - Defer global Next.js drains through `after()` and keep them active until asynchronous sends and buffered batches finish.

- [#682](https://github.com/evloghq/evlog/pull/682) [`3a84ba9`](https://github.com/evloghq/evlog/commit/3a84ba9f5f181502dd331db57f7e471b0990ed36) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Preserve error details in global `log.error(Error)` calls, replace circular error metadata with `[Circular]`, and keep `audit()` calls safe when request logging is disabled or excluded. Correct generic logger accessor types and load the Nitro 3 hook declarations during source type checking.

- [#696](https://github.com/evloghq/evlog/pull/696) [`7811f7d`](https://github.com/evloghq/evlog/commit/7811f7d51469245958a16f105289bc4b94293d12) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix Bun crashes and test lifecycle timeouts when importing the Elysia or eve integration by isolating the AsyncLocalStorage capability probe from the caller's context.

## 2.28.1

### Patch Changes

- [#649](https://github.com/evloghq/evlog/pull/649) [`0417784`](https://github.com/evloghq/evlog/commit/0417784dc9e6d3825c10b5d715ff2cb1e7e3acdd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Point the package metadata (`repository`, `bugs`) and README links at the repository's new home, `evloghq/evlog`.

## 2.28.0

### Minor Changes

- [#643](https://github.com/HugoRCD/evlog/pull/643) [`ada6408`](https://github.com/HugoRCD/evlog/commit/ada6408caa7271f7f4a2595dc7f56dd934367052) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `createError({ data })` returns an extra payload to the client, merged into the response body's `data` object next to `code`, `why`, `fix`, and `link`. Those four win on a key collision, and anything the client must never see still goes in `internal`. Read it client-side with `parseError(err).data`.

  The Nitro and Nuxt error handler no longer drops `data` from errors thrown with h3's `createError`. It now follows Nitro's own rule for what it withholds: the message and `data` of an unhandled error are hidden in production, while a deliberate `createError({ status: 500, message })` keeps both. Development returns the error as thrown, as Nitro does.

### Patch Changes

- [`c0a0385`](https://github.com/HugoRCD/evlog/commit/c0a03855d476224039154aee46064a38da008836) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `useLogger()` from `evlog/eve` no longer throws when it cannot reach the current turn's logger. It warns once for that turn and returns a logger that accepts every call and emits nothing, so a tool is never failed by its own instrumentation.

  Turn state is held per process, while an eve turn is durable and can resume in another process after a step boundary. A tool calling `useLogger(ctx)` after such a resume used to throw, which failed the tool itself — a long-running turn could lose real work to a missing log field. Enrichment for that turn is dropped instead, and the warning names the turn so the gap is visible.

- [#644](https://github.com/HugoRCD/evlog/pull/644) [`c2af424`](https://github.com/HugoRCD/evlog/commit/c2af424256789c0b957325455acbc3d14003cf06) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/hono` records errors again in apps that register `app.onError`. Hono hands a thrown error to `onError` at the route's own dispatch level, so the middleware resumed as if the request had succeeded and the failure was emitted as an info event with no `error` field. The wide event now carries the error and the status the handler actually returned.

## 2.27.1

### Patch Changes

- [#633](https://github.com/HugoRCD/evlog/pull/633) [`f030d01`](https://github.com/HugoRCD/evlog/commit/f030d01a6423c3cb7843e33cb8b95d9bbc4b9c12) Thanks [@evlogai](https://github.com/apps/evlogai)! - The Axiom adapter now sends the event's own `timestamp` as Axiom's `_time` via the `timestamp-field` ingest parameter, so batched and retried events keep their original time instead of being stamped at ingest. It also logs partial ingest failures and schema warnings that Axiom's ingest response can carry on a 2xx. The shared HTTP transport now retries `429` responses with backoff alongside `5xx`, which matters for Axiom's rate limits.

## 2.27.0

### Minor Changes

- [#622](https://github.com/HugoRCD/evlog/pull/622) [`1704339`](https://github.com/HugoRCD/evlog/commit/17043394e7bcf8c1603ffb44f0f4952a5be77a31) Thanks [@evlogai](https://github.com/apps/evlogai)! - The `evlog/eve` wide event now records which AI provider (deployment) served each turn. The `ai.model` field continues to carry the gateway slug (e.g. `deepseek/deepseek-v4-flash`), while the new `ai.provider` field reports the resolved provider (e.g. `deepseek`), extracted from the model id eve reports on `session.started`. Cost-per-provider analysis no longer requires cross-referencing the rate card against the model catalogue.

- [#627](https://github.com/HugoRCD/evlog/pull/627) [`72093df`](https://github.com/HugoRCD/evlog/commit/72093df2e658bf307312feaf57cecaf0c2cad19f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Wrapping an adapter drain in `createDrainPipeline` now behaves as documented. Adapter drains swallow delivery failures so they never break a request, which silently disabled the pipeline's `retry` and `onDropped` and stacked the adapter's internal HTTP retries on top of the pipeline's. Drains built with `defineDrain` / `defineHttpDrain` now expose a throwing `raw` variant that performs a single attempt unless retries are explicitly configured, and the pipeline picks it up automatically: `retry` and `onDropped` observe real failures, and one layer owns retrying. A batch dropped with no `onDropped` configured is logged instead of vanishing.

  On serverless runtimes the pipeline no longer strands buffered events. It exposes `settled()`, which resolves once everything buffered so far has been delivered or dropped, and the shared middleware registers it with the runtime's `waitUntil` (Next's `after()`, Workers' `ctx.waitUntil`) so the instance is not frozen while a batch sits in the buffer.

- [#580](https://github.com/HugoRCD/evlog/pull/580) [`c40e0fd`](https://github.com/HugoRCD/evlog/commit/c40e0fd5a60ab094b28bd98aa8ff3b5120784d7f) Thanks [@evlogai](https://github.com/apps/evlogai)! - The `evlog/eve` integration now records how much context each tool result added. `ai.tools[]` gains an `inputTokens` field per tool, measured as the input-token delta between the step that called the tool and the step that consumed its result, so the tool that dominates a turn's context shows up without a manual before/after diff. Parallel tool results in one step share the delta evenly; a result whose delta crosses a compaction or context reset is left unset rather than mis-attributed.

## 2.26.0

### Minor Changes

- [#556](https://github.com/HugoRCD/evlog/pull/556) [`15b292d`](https://github.com/HugoRCD/evlog/commit/15b292d2e824f90738b69ccdfb3ba41da3710f16) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Link PostHog logs to people and session replays, and add a compact OTLP record shape.

  The PostHog adapter now sends `posthogDistinctId` (from `userId`) and `sessionId` as log attributes, which is how PostHog surfaces a log on a person's profile and links it to their session replay. Both sources are configurable and accept dot paths:

  ```ts
  createPostHogDrain({
    distinctIdField: "user.id",
    sessionIdField: "session.id",
  });
  ```

  In `mode: 'events'`, events without a resolvable identity are now sent as anonymous PostHog events (`$process_person_profile: false`) instead of being attributed to a person named after the service. A numeric `userId` is used as the identifier rather than discarded.

  The `otlp`, `posthog`, and `hyperdx` adapters accept a new `recordShape` option. `'compact'` sends a one-line body (`POST /api/checkout (500)`) and flattens nested fields into dotted attributes (`user.id`, `ai.costUsd`) that backends can filter and break down by:

  ```ts
  createOTLPDrain({ recordShape: "compact" });
  ```

  In `mode: 'events'`, `'compact'` flattens the same way, so nested fields become properties the PostHog UI can filter and break down by rather than one opaque object.

  The default stays `'json'` — the whole event in the body, one attribute per top-level field, nested properties untouched — so existing records and the queries built on them are unchanged. `'compact'` becomes the default in the next major.

### Patch Changes

- [`ebed9cf`](https://github.com/HugoRCD/evlog/commit/ebed9cf8936672552ebb2ed125f3722b53c183ba) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Qualify the eve turn `requestId` with its session id.

  eve numbers turns within a session, so `turn_0` is the first turn of every session. Recording it as `requestId` made the field non-unique — every single-turn session produced the same value, which is unusable as a correlation key in a drain. The wide event now reports `<sessionId>:<turnId>`, and `evlogRuntimeContext` stamps the same value on the model-call spans so a trace still joins to the event it belongs to. `eve.sessionId` and `eve.turnId` are unchanged.

## 2.25.0

### Minor Changes

- [#501](https://github.com/HugoRCD/evlog/pull/501) [`16d5323`](https://github.com/HugoRCD/evlog/commit/16d5323efb132fead23643bc002d2411d1f48124) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Cover the eve 0.30 event surface. **`evlog/eve` now requires eve >= 0.30** — the peer range moves from `>=0.24.3`. The eve integration is still beta and its peer floor moves with it, so this ships as a minor; nothing outside `evlog/eve` is affected. Agents on an older eve keep working on the previous evlog — upgrade eve first.

  The wide event now carries what eve started reporting since 0.24:
  - `eve.runtime` — eve version, agent id, model, and the deployed git sha, branch and date, from `session.started`
  - `eve.parent` — parent and root session ids for a subagent run, so a drain can rebuild the delegation tree
  - `eve.authorizations` — connection sign-ins with their outcome, reason and duration; a turn parked on one ends as `eve.phase: 'awaiting-authorization'`
  - `eve.compaction` — how many compactions ran, on which model, and how full the context was when the first one triggered
  - `eve.contextCleared`, `eve.stepFailures` and `eve.failedSteps` — a model call that failed and was retried no longer disappears from a turn that ends up succeeding
  - `ai.costUsd` — the cost eve reports, used in place of the `cost` pricing map when available. `ai.model` falls back to the model reported at session start, so `model` is only needed for dynamic-model agents
  - subagents record `durationMs` and a `started` status

  `message` replaces `redactMessage` with three modes: `'omit'` (default), `'preview'` (text truncated to `messagePreviewLength`, attachments reduced to their type and media type) and `'full'`. Attachment parts were previously not redacted at all. `redactMessage` still works and is deprecated.

  `sessionEvent: true` adds one wide event per session on top of the per-turn ones, rolling up turns, tokens, cost, tools used, compactions and authorizations — one row per conversation, which is what makes tail sampling useful on an agent.

- [#506](https://github.com/HugoRCD/evlog/pull/506) [`f8fb677`](https://github.com/HugoRCD/evlog/commit/f8fb677d5a267d2a25bca52bff2453b5f0c1bdf2) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Close the remaining gaps in the eve integration, and add `defineEvlogInstrumentation()`.

  A wide event and an Agent Runs span describe the same turn, but nothing joined them: you could not jump from a trace in Braintrust, Datadog or the Vercel dashboard to the event in your drain. Export the new definition from `agent/instrumentation.ts` and every model-call span carries `evlog.request_id` and `evlog.session_id`, the values the wide event reports as `requestId` and `eve.sessionId`:

  ```ts
  // agent/instrumentation.ts
  import { defineEvlogInstrumentation } from "evlog/eve";

  export default defineEvlogInstrumentation();
  ```

  Without `setup`, OpenTelemetry export is untouched and eve keeps writing its local traces. `functionId`, `recordInputs`, `recordOutputs` and `traceChannelRequests` pass through to eve.

  Three more of eve's stream events now reach the wide event:
  - `eve.reasoning` — `blocks` and `chars`, the size of the model's thinking. The reasoning text itself is never recorded.
  - `message.responseChars`, and `message.response` once `message` is `'preview'` or `'full'` — the agent's answer, following the same rule as the incoming message.
  - `eve.result` — the structured result of an agent with an output schema.

- [#507](https://github.com/HugoRCD/evlog/pull/507) [`1838d60`](https://github.com/HugoRCD/evlog/commit/1838d609ed41f973a48ebf62dc0557a16117221d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `evlog/eve` records the caller, and composes with another observability backend.

  An agent has exactly one `agent/instrumentation.ts`, and every observability item in eve's registry writes it. `defineEvlogInstrumentation()` owns that file, so it only fits an agent whose instrumentation is evlog's alone. The new `evlogRuntimeContext` contributes evlog's span attributes to instrumentation you already have, the way the other integrations do:

  ```ts
  import { defineInstrumentation } from 'eve/instrumentation'
  import { evlogRuntimeContext } from 'evlog/eve'

  export default defineInstrumentation({
    setup: ({ agentName }) => registerOTel({ serviceName: agentName, spanProcessors: [...] }),
    events: {
      'step.started': input => ({
        runtimeContext: {
          ...evlogRuntimeContext(input),
          posthog_distinct_id: input.session.auth.current?.principalId ?? '',
        },
      }),
    },
  })
  ```

  It returns `undefined` outside a tracked turn, so spreading it adds nothing.

  Turn and session events now carry `eve.caller` with the principal eve resolved at dispatch: `principalId`, `principalType` and `authenticator`. On a multi-user channel that is the dimension you group cost, volume and refusals by, and it was previously unreachable — the enrich hook is HTTP-shaped and exposes no path to the eve session. `subject` and `attributes` are deliberately excluded, since a channel may put a name or an email in them.

### Patch Changes

- [#500](https://github.com/HugoRCD/evlog/pull/500) [`8ffba92`](https://github.com/HugoRCD/evlog/commit/8ffba925f5fedb94cce782aa173011cde0245ace) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Emit a wide event for eve turns that end without `turn.completed` or `turn.failed`.

  A turn cancelled by eve produced no wide event, and its logger, accumulator and session slot stayed in memory for good: LRU eviction skips any session that still has an active turn, so nothing ever reclaimed them. `turn.cancelled` now closes the turn on its own terminal path — status `499`, `eve.phase: 'cancelled'`, level `info`, because cancellation is not a failure in eve's model.

  `session.failed` and `session.completed` flush any turn still open for that session and drop its carried-over context, which also ends the indefinite retention of snapshots for finished sessions.

- [#510](https://github.com/HugoRCD/evlog/pull/510) [`68b05fa`](https://github.com/HugoRCD/evlog/commit/68b05fa1456ee3b7d6cfe9e34abe3175c74cb5d0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The file system drain now detects an unwritable directory reliably.

  The previous check probed with `mkdir({ recursive: true })`, which is a no-op on a directory that already exists and therefore succeeds even when that directory is read-only. A deployment whose log directory already existed still threw on every batch. The probe also ran per call rather than per resolved state, so concurrent batches could each warn.

  The write itself is now the check: once an append fails with `EROFS`, `EACCES` or `EPERM`, the drain is disabled for that directory and warns once. Batches already in flight when that happens still attempt their own append. Any other failure, including a full disk, is reported by the drain as before.

- [#509](https://github.com/HugoRCD/evlog/pull/509) [`2dfde11`](https://github.com/HugoRCD/evlog/commit/2dfde11d5c79a2b119a5c64110dc25d0e2f43656) Thanks [@HugoRCD](https://github.com/HugoRCD)! - The file system drain disables itself when its directory is not writable.

  `createFsDrain()` guarded neither its `mkdir` nor its `appendFile`, so attaching it on a serverless host — where everything outside the temp directory is read-only — threw once per batch for the lifetime of the deployment, and the events went nowhere regardless. Callers had to guess at the environment to avoid it:

  ```ts
  // no longer needed
  const drain = process.env.VERCEL !== "1" ? createFsDrain() : undefined;
  ```

  The drain now disables itself once it observes an `EROFS`, `EACCES` or `EPERM` write failure for that directory, warning a single time, the same way it already disables itself in the Edge runtime. Attach it unconditionally. Any other failure — a full disk, a genuine bug — still propagates.

## 2.24.0

### Minor Changes

- [#495](https://github.com/HugoRCD/evlog/pull/495) [`c739cf8`](https://github.com/HugoRCD/evlog/commit/c739cf87aa2dfbc72dd9d868b688fdf7bed5d8dd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat: publish wide events on a `node:diagnostics_channel`

  New opt-in entry point `evlog/diagnostics`. Call `enableDiagnosticsChannel()` once at startup and every emitted wide event is published on the `evlog.event` channel:

  ```ts
  // server/plugins/evlog-diagnostics.ts
  import { enableDiagnosticsChannel } from "evlog/diagnostics";

  export default defineNitroPlugin(async () => {
    await enableDiagnosticsChannel();
  });
  ```

  A consumer then subscribes by channel name alone, with no evlog import and no entry in `initLogger()`:

  ```ts
  import { subscribe } from "node:diagnostics_channel";

  subscribe("evlog.event", ({ event }) =>
    metrics.timing("http.request", event.durationMs),
  );
  ```

  `subscribeToWideEvents()` is exported for consumers that already depend on evlog and want the payload typed.

  Subscribers receive the same object drains receive — post-audit, post-redaction, post-enrich — and must treat it as read-only. They run synchronously and are not awaited: this is an observation side channel, not a transport. On Cloudflare, Workers forwards every channel message to a Tail Worker, so enabling it gets wide events out of an isolate with no drain and no `waitUntil`.

  Off by default, and free when off — `node:diagnostics_channel` is loaded lazily so it never enters the main bundle graph, and with the channel enabled but unsubscribed the emit path benchmarks identically to having it disabled.

- [#494](https://github.com/HugoRCD/evlog/pull/494) [`44705f7`](https://github.com/HugoRCD/evlog/commit/44705f7bd90ef2d903e9a10beea7a704c724e50e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(core): expose `durationMs` as a number on the wide event

  Request loggers now write `durationMs` (a number, in milliseconds) next to the existing `duration` string. `duration` keeps its current shape — `"12ms"`, `"1.20s"` — and is still what the pretty terminal renders; `durationMs` is the one to query. Backends stop needing a parse step: ClickHouse can `avg()` and `quantile(0.95)()` on a real column, LogQL can do `| json | durationMs > 1000`, and facet-based UIs get a numeric field instead of a string.

  The ClickHouse adapter's default `toClickHouseRow()` maps it to a new `duration_ms` column. Add it to an existing table before upgrading:

  ```sql
  ALTER TABLE evlog_events ADD COLUMN duration_ms Nullable(UInt32) AFTER duration;
  ```

  Durations are measured with a clamped elapsed helper, so a backward wall-clock step (NTP, manual change) during a request can no longer surface a negative `durationMs`, `duration`, or tail-sampling duration.

  `BaseWideEvent` now declares both fields, so `event.durationMs` is typed `number | undefined` in enrichers and drains. Code that read `event.duration` as a number was already wrong at runtime and will now fail to type-check — switch it to `event.durationMs`.

## 2.23.0

### Minor Changes

- [#473](https://github.com/HugoRCD/evlog/pull/473) [`f39ab30`](https://github.com/HugoRCD/evlog/commit/f39ab30d90af608acb1527a766d4823460dc99bd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - refactor: build each adapter's HTTP request once instead of twice — every HTTP adapter (`axiom`, `better-stack`, `datadog`, `otlp`, `sentry`, `posthog` in `events` mode) constructed its URL, headers and body in two places: the `encode()` passed to `defineHttpDrain()` and again inside its standalone `sendBatchTo*` helper. The two copies had already drifted, reporting the same failure under different names (`axiom API error` from the drain, `Axiom API error` from the helper), and Axiom's and Better Stack's `encode()` ignored the deprecated `token` / `sourceToken` aliases the helper honoured. Both paths now share one encoder per adapter and report failures identically. `defineHttpDrain()` accepts an optional `label` for the human-readable name used in error messages, and `sendEncodedDrainRequest()` is exported from `evlog/toolkit` so custom adapters can reuse their own encoder the same way

- [#481](https://github.com/HugoRCD/evlog/pull/481) [`d7f482a`](https://github.com/HugoRCD/evlog/commit/d7f482aa41ad696db21ba07ffaaa355bf7fd0b56) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(clickhouse): add the ClickHouse drain adapter (`evlog/clickhouse`) — `createClickHouseDrain()` inserts wide events over ClickHouse's HTTP interface in `JSONEachRow` format, working with a local instance, a self-managed cluster, and ClickHouse Cloud. The default `evlog_events` schema keeps typed columns for what you filter and aggregate on (`timestamp`, `level`, `service`, `environment`, `request_id`, `trace_id`, `method`, `path`, `status`, …) plus the complete event as JSON in `data`, so adding a field to your events never needs a migration; pass `transform` to target your own schema. Asynchronous inserts are enabled and not awaited by default (`async_insert=1&wait_for_async_insert=0`), so ClickHouse batches server-side instead of creating one MergeTree part per request and draining never blocks on disk writes. Credentials are sent as `X-ClickHouse-User` / `X-ClickHouse-Key` headers rather than query parameters, so they never reach `system.query_log`. Configured via `CLICKHOUSE_ENDPOINT` / `CLICKHOUSE_USER` / `CLICKHOUSE_PASSWORD` / `CLICKHOUSE_DATABASE` / `CLICKHOUSE_TABLE` or overrides, with `sendToClickHouse` / `sendBatchToClickHouse` for direct use. The adapter docs carry the matching `CREATE TABLE`.

- [#465](https://github.com/HugoRCD/evlog/pull/465) [`12852d3`](https://github.com/HugoRCD/evlog/commit/12852d31ad10e990091c6cb1740d201fb9fc95ac) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(datadog): lift `event.traceId` / `event.spanId` into a root `dd` block — Datadog's log-to-trace correlation only reads `dd.trace_id` / `dd.span_id` at the payload root, so the ids `createDefaultEnrichers()` already sets arrived nested under `evlog` and never correlated. The nested copy stays, so `@evlog.*` facets keep working, and `resolveDatadogTraceContext` is exported for custom drains

- [#468](https://github.com/HugoRCD/evlog/pull/468) [`ecc3ea6`](https://github.com/HugoRCD/evlog/commit/ecc3ea60db28d7513c515958f127af6a1ec6a0d5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(core): key request scope, logger config and error identity to a versioned `globalThis` registry — evlog declares 18 optional peers, and pnpm/bun (isolated linker) hash resolved peers into store paths, so two workspaces that resolve `ai` or `zod` differently end up with physically distinct copies of the _same_ evlog version. Each copy used to carry its own `AsyncLocalStorage` (so `useLogger()` threw inside another copy's `withEvlog()`), its own logger configuration (so events emitted through the second copy were silently undrained and unredacted), and its own `EvlogError` class (so `instanceof` downgraded structured errors to bare 500s). All three are now shared per major version. `createLoggerStorage()` takes an optional storage id, and `EvlogError.isEvlogError()` replaces `instanceof` for cross-copy checks

- [#471](https://github.com/HugoRCD/evlog/pull/471) [`4e12ebb`](https://github.com/HugoRCD/evlog/commit/4e12ebbbc33a04d8cc77c7bf09edce418466d804) Thanks [@HugoRCD](https://github.com/HugoRCD)! - refactor: route `evlog/nestjs`, `evlog/react-router` and `evlog/sveltekit` through `defineFrameworkIntegration()` — the three integrations each rebuilt the same request extraction, `crypto.randomUUID()` fallback, `attachForkToLogger()` call and `storage.run()` wrapper by hand instead of using the helper Hono, Express, Elysia, Fastify and oRPC already share. Behaviour is unchanged, but they now inherit anything the helper gains (including `waitUntil` extraction) for free. A new `pickBaseEvlogOptions()` toolkit export becomes the single place listing the `BaseEvlogOptions` fields, replacing the copy in `toMiddlewareOptions()` and the hand-written field list in `evlog/eve` — which silently dropped `waitUntil`, and would have dropped every option added later

- [#476](https://github.com/HugoRCD/evlog/pull/476) [`35431c2`](https://github.com/HugoRCD/evlog/commit/35431c2685a10b0448e22fd416a9b37e626ec1e0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(hono): export `useLogger()` and enable `log.fork()` — Hono was the only framework integration without `useLogger()`, so reaching the request logger from a service or repository meant threading the Hono `Context` down through every call. `import { useLogger } from 'evlog/hono'` now resolves the same logger `c.get('log')` returns, and `c.get('log')` is unchanged — it stays the idiomatic accessor inside route handlers. Attaching AsyncLocalStorage also enables `log.fork()` on Hono, for background work that emits its own wide event correlated by `_parentRequestId`.

  **Cloudflare Workers:** `useLogger()` is backed by `AsyncLocalStorage`, so `evlog/hono` now imports `node:async_hooks`. Workers deployments need the `nodejs_compat` (or `nodejs_als`) compatibility flag in `wrangler.toml`. If you cannot enable it, use `evlog/workers`, which stays free of `node:async_hooks` by design.

- [#480](https://github.com/HugoRCD/evlog/pull/480) [`1b0edb8`](https://github.com/HugoRCD/evlog/commit/1b0edb80b080b3c03fc2f60e848191fac2a6a2f7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(loki): add the Grafana Loki drain adapter (`evlog/loki`) — `createLokiDrain()` pushes wide events to Loki's push API, covering self-hosted single-tenant, multi-tenant (`X-Scope-OrgID`), and Grafana Cloud (instance ID + token as HTTP Basic). Each event is pushed as a JSON log line under a deliberately small label set — `service`, `environment`, `level` by default — so Loki's index stays cheap while everything else (`requestId`, `path`, custom fields) remains queryable with `| json`. Promote extra fields with `labelFields`, add deployment-wide labels with `labels`. Events sharing a label set are grouped into one stream and sorted by timestamp, since Loki rejects out-of-order entries. Configured via `LOKI_ENDPOINT` / `LOKI_API_KEY` / `LOKI_USER` / `LOKI_TENANT_ID` or overrides, with `sendToLoki` / `sendBatchToLoki` for direct use.

- [#474](https://github.com/HugoRCD/evlog/pull/474) [`c5e85b0`](https://github.com/HugoRCD/evlog/commit/c5e85b0b121a60b69699b4f6f2fe5831dee62f19) Thanks [@HugoRCD](https://github.com/HugoRCD)! - refactor(next): run `withEvlog()` through the shared middleware pipeline — `evlog/next` reimplemented the whole request pipeline (route filtering, per-route service, tail sampling, emit, enrich, drain) instead of calling `createMiddlewareLogger`, so it silently drifted from every other integration. Two options declared on `NextEvlogOptions` never did anything: `plugins` was never applied, because Next built no plugin runner at all, and global `sampling.keep` tail conditions were never evaluated — Next only called the user's `keep` callback, and its tail context carried no `duration`, so duration-based keep rules could not match. Both now work. `keep` callbacks also receive `ctx.duration`, and error statuses are derived through the shared `extractErrorStatus`. Next's `after()` is wired as the pipeline's `waitUntil`, so drain work still runs after the response is sent; enrich now runs before the response returns, matching the documented `waitUntil` contract and every other integration — move latency-sensitive work into `drain` if you relied on enrich being deferred

- [#466](https://github.com/HugoRCD/evlog/pull/466) [`5d99391`](https://github.com/HugoRCD/evlog/commit/5d99391638a13bb7ea3a8b98f3ac71e07b9b72cb) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Make emit-time redaction programmable

  `RedactConfig.replacement` now accepts a function, so a replacement can be derived from the value it replaces instead of being a constant — a stable fingerprint keeps requests correlatable without exposing the credential:

  ```ts
  initLogger({
    redact: {
      patterns: [/\/public\/claim\/([A-Za-z0-9._-]{12,})/g],
      replacement: (_match, ctx) =>
        `/public/claim/[tok:${fingerprint(ctx.groups[0])}]`,
    },
  });
  ```

  `RedactConfig.transform` covers policies that cannot be expressed declaratively — conditional on a sibling field, tenant-scoped, or allowlist-shaped. It runs before the declarative stages, so it sees raw values and `paths` / `builtins` / `patterns` still apply to whatever it leaves behind.

  Both run where redaction already runs: after the event is built, before the console write and before any drain. Failures are caught and reported like drain failures — a `replacement` function that throws or returns a non-string falls back to `[REDACTED]` rather than emitting the raw value, and a throwing `transform` is skipped without stopping the event from being logged.

  Function-valued policy cannot survive the build-time config bridges, which serialize to JSON; the Nitro modules now warn instead of dropping it silently.

  Closes [#463](https://github.com/HugoRCD/evlog/issues/463)

- [#470](https://github.com/HugoRCD/evlog/pull/470) [`374abfd`](https://github.com/HugoRCD/evlog/commit/374abfdd01522a7e74d26ecfc8f20c2ae8571e1a) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(core): stop dropping `waitUntil` when a `defineEvlog()` config is passed to middleware — `toMiddlewareOptions()` copied every other `BaseEvlogOptions` field but silently omitted `waitUntil`, so `defineEvlog({ waitUntil })` lost the serverless drain hook on its way to the framework integration and drains were awaited inline instead of being registered with the platform. `evlog/hono` now also picks up `c.executionCtx.waitUntil` on its own, so drains on Cloudflare Workers and Vercel Edge complete after the response is returned with no manual wiring; adapters without an `ExecutionContext` (Node, Bun, Deno) keep draining inline, and an explicit `waitUntil` option still wins

- [#472](https://github.com/HugoRCD/evlog/pull/472) [`2540aa5`](https://github.com/HugoRCD/evlog/commit/2540aa5eb526f9cd25a637cde1bc7115575a280e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - feat(workers): add `withEvlog()` so Cloudflare Workers get the full middleware pipeline — `evlog/workers` was the only integration that never ran `createMiddlewareLogger`, so `include` / `exclude`, per-route `routes` overrides, `redact`, `enrich`, `keep` tail sampling and `plugins` simply had no effect there. Wrap your fetch handler with `withEvlog(handler, options)` and the wide event is emitted for you when the handler returns, with the same option surface every other framework accepts; `ctx.waitUntil` is picked up from the third argument so drains outlive the response, streaming bodies defer the emit until they complete, and `requestId` now honours `x-request-id` before falling back to `cf-ray`. `defineWorkerFetch()` and `createWorkersLogger()` are unchanged and remain the manual-emit path. The entrypoint stays free of `node:async_hooks`, so it still runs without `nodejs_compat`

### Patch Changes

- [#457](https://github.com/HugoRCD/evlog/pull/457) [`899464a`](https://github.com/HugoRCD/evlog/commit/899464a6c4a2dcf0a2816ddd39eb74203c4d4a82) Thanks [@EmilGramDK](https://github.com/EmilGramDK)! - fix(core): redact own enumerable fields only, so getter-only prototype accessors such as `DOMException.code` are never assigned to. A field that still refuses the write now warns instead of throwing, and redaction keeps covering the own fields of class instances.

- [#477](https://github.com/HugoRCD/evlog/pull/477) [`f5d7474`](https://github.com/HugoRCD/evlog/commit/f5d7474232379a3346f2dfa8e23335b4a9bfa44a) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(core): serialize Error instances passed to the client `log.error()` — `name`, `message` and `stack` are non-enumerable, so an `Error` spread into a wide event contributed nothing and the call emitted an event with no error at all. The docs teach `log.error(new Error(...))` for Next.js client components, and the type only accepted a tag pair or a plain object, so the pattern failed to type check as well. Errors now land under `error` with the same shape the server logger stores, including `code`, `status`, `cause` and friends

- [#478](https://github.com/HugoRCD/evlog/pull/478) [`f662848`](https://github.com/HugoRCD/evlog/commit/f6628484226c11456611543f0930ef9ad6c9c857) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(elysia): defer the wide event until a streaming body closes — `evlog/elysia` emitted from `onAfterResponse`, which fires as soon as the response is handed off. For an SSE or chunked body that is long before the stream finishes, so anything the handler set mid-stream (AI token counts, tool calls, final status) was dropped with a post-emit `[evlog]` warning. Streaming responses are now claimed in `mapResponse` and their body wrapped, so the emit waits for the stream to close — the same behaviour Hono, oRPC, SvelteKit, React Router and Next already had ([#321](https://github.com/HugoRCD/evlog/issues/321)). Non-streaming responses are unaffected and still emit immediately.

- [#457](https://github.com/HugoRCD/evlog/pull/457) [`2c20be7`](https://github.com/HugoRCD/evlog/commit/2c20be7620e4eeea1bb31cfbca91af66e60e849e) Thanks [@EmilGramDK](https://github.com/EmilGramDK)! - fix(core): record the same error twice without crashing. A handler that logs the error it then throws hands the same instance to `log.error()` and to the integration's `finish({ error })`; the second merge walked into the caller's own object and threw on any read-only field it carried.

- [#484](https://github.com/HugoRCD/evlog/pull/484) [`9e3bd96`](https://github.com/HugoRCD/evlog/commit/9e3bd96d401890ff24001da742848b14ce65a4b7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - docs: move OTLP and HyperDX into the "Cloud or Self-Hosted" category — both self-host as readily as they run managed, so filing them under `cloud/` alongside Axiom and Datadog was misleading. They join Loki and ClickHouse under `hybrid/`, and each page now splits its setup into explicit self-hosted and managed sections rather than mixing the two. The old `/integrate/adapters/cloud/otlp` and `/integrate/adapters/cloud/hyperdx` URLs 301 to the new locations.

## 2.22.4

### Patch Changes

- [#442](https://github.com/HugoRCD/evlog/pull/442) [`8f294d1`](https://github.com/HugoRCD/evlog/commit/8f294d17b65e17a77aa40f2be721168be35b61bb) Thanks [@lichterspiel](https://github.com/lichterspiel)! - fix(next): thread `redact` through `createInstrumentation().register()` — it previously re-initialised the logger without redaction and locked it, silently disabling `redact` configured for the Next.js instrumentation path

## 2.22.3

### Patch Changes

- [#437](https://github.com/HugoRCD/evlog/pull/437) [`00fadc9`](https://github.com/HugoRCD/evlog/commit/00fadc9573ae8d49b64a5deccd6d2e93ee3ad66b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `nuxt typecheck` failing with `TS2304: Cannot find name 'useLogger'` (and `createEvlogError`) on server routes. `$fetch`'s return-type inference pulls server routes — and their auto-imported globals — into the app tsconfig project's typecheck too, but the Nuxt module only declared these globals for the server project. `useLogger` and `createEvlogError` are now declared for both projects; the server-only `log` export stays scoped to the server project since it shares its global name with the (differently-typed) client `log`.

## 2.22.2

### Patch Changes

- [#438](https://github.com/HugoRCD/evlog/pull/438) [`8f7b5e3`](https://github.com/HugoRCD/evlog/commit/8f7b5e3c933bfd58e910dfa501dbfc0789260cb5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `withEvlog` (Next.js) logging a phantom ERROR at status 500 for every `redirect()`/`notFound()`/`forbidden()`/`unauthorized()` call. These APIs throw an internal Next.js control-flow signal that isn't a real error — `withEvlog` now detects it via `unstable_rethrow` and rethrows it untouched instead of logging and emitting an error event.

## 2.22.1

### Patch Changes

- [#431](https://github.com/HugoRCD/evlog/pull/431) [`573f772`](https://github.com/HugoRCD/evlog/commit/573f772cdb0d69425739c389b780119fbb63259e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Export `evlog/package.json` so tooling (e.g. `evlog doctor`) can resolve the installed version via `require.resolve('evlog/package.json')` under Node's `exports` map.

- [#433](https://github.com/HugoRCD/evlog/pull/433) [`9b2d3d9`](https://github.com/HugoRCD/evlog/commit/9b2d3d94ad0e922942f35cc6b604db7e8b764fa0) Thanks [@TheLiberal](https://github.com/TheLiberal)! - Fix the Nitro v3 response hook breaking every streaming response (SSE, NDJSON, and `transfer-encoding: chunked` — which includes all tRPC v11 `httpBatchStreamLink` traffic). The hook locked the original response body via `getReader()` and assigned the wrapped response to `event.res`, which is a getter-only accessor on h3 v2, producing `Attempted to assign to readonly property` followed by `ReadableStream is locked` and a 500 for the client. Streaming responses now pass through untouched and the wide event is emitted at header time; stream-lifetime metrics are not observable from h3 v2's `onResponse` hook, which cannot replace the outgoing response.

## 2.22.0

### Minor Changes

- [#430](https://github.com/HugoRCD/evlog/pull/430) [`31c251f`](https://github.com/HugoRCD/evlog/commit/31c251f2670ebb5a771e259ee01b802fcc33a99d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/toolkit/storage` for `createLoggerStorage` so edge/Workers integrations can import ALS separately. The main `evlog/toolkit` barrel still re-exports it for compatibility; prefer `evlog/toolkit/storage` when you need to keep `node:async_hooks` out of bundles that do not tree-shake unused exports. Drop the barrel re-export at the next major.

- [#429](https://github.com/HugoRCD/evlog/pull/429) [`1e325b9`](https://github.com/HugoRCD/evlog/commit/1e325b9cdc0567cb5e1937dbd4bf29e6879a97a6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `waitUntil` support to `createMiddlewareLogger` and `defineFrameworkIntegration` so custom framework integrations can defer async drains on Cloudflare Workers and Vercel Edge without blocking the response. Pass `waitUntil` per request (e.g. `ctx.waitUntil.bind(ctx)`) or declare `extractWaitUntil` on the integration manifest.

### Patch Changes

- [#419](https://github.com/HugoRCD/evlog/pull/419) [`1953cfe`](https://github.com/HugoRCD/evlog/commit/1953cfe27e355fe36888985b43017e5ba152b2fc) Thanks [@crtwheel](https://github.com/crtwheel)! - fix: pretty printer shows `[object Object]` for array field values

- [#428](https://github.com/HugoRCD/evlog/pull/428) [`ec13863`](https://github.com/HugoRCD/evlog/commit/ec1386379dd0330a467e4a503f232f486d4f7dfc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(nitro): preserve h3 HTTPError `message` in JSON error responses instead of overwriting it with `statusText`

  ***

## 2.21.0

### Minor Changes

- [#410](https://github.com/HugoRCD/evlog/pull/410) [`30208db`](https://github.com/HugoRCD/evlog/commit/30208db84348e78ec3150cc6bfdf01a7557fd277) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add AI SDK v7 `LanguageModelV4` wrap/middleware support in `evlog/ai`. `createAILogger().wrap()` and `createAIMiddleware()` now use V4-native middleware (`specificationVersion: 'v4'`) while still accepting V3 models (AI SDK upgrades them via `wrapLanguageModel`). `wrap()` is typed against `LanguageModel` from `ai`, so V3, V4, and gateway model strings all type-check on AI SDK v7.

### Patch Changes

- [#409](https://github.com/HugoRCD/evlog/pull/409) [`0fc4e80`](https://github.com/HugoRCD/evlog/commit/0fc4e8080c2b1e1f7da9329de191e1f3ac77ca72) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `createEvlog({ redact })` / `withEvlog` so custom `redact` rules apply to the main Next.js request wide event (console output and drain), not only forked child events.

- [#412](https://github.com/HugoRCD/evlog/pull/412) [`b4d4baf`](https://github.com/HugoRCD/evlog/commit/b4d4baf840e707f4b09d31cb51d6e9a7fb483e45) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix Nuxt auto-import types for `useLogger`, `log`, `parseError`, and related helpers. The Nuxt module now ships explicit type templates that resolve through `evlog` / `evlog/client` package exports instead of Nitro's extensionless `dist/` paths, which typed as `any`.

## 2.20.0

### Minor Changes

- [#404](https://github.com/HugoRCD/evlog/pull/404) [`f5df8ff`](https://github.com/HugoRCD/evlog/commit/f5df8ffd6a564d3d807caa85838dd479102eee25) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add AI SDK v7 compatibility for `evlog/ai`. `createEvlogIntegration()` now implements both v6 hooks (`onToolCallFinish`, `onFinish`) and v7 hooks (`onToolExecutionEnd`, `onEnd`, `onEmbedEnd`, `onAbort`, `onError`). On v7, embeddings are auto-captured via `onEmbedEnd` when telemetry is enabled, and abort/error lifecycle events are written to the wide event. Pass the integration via `telemetry.integrations` (v7) or `experimental_telemetry.integrations` (v6). Exports a new `EvlogTelemetry` type.

- [#399](https://github.com/HugoRCD/evlog/pull/399) [`b1d04d0`](https://github.com/HugoRCD/evlog/commit/b1d04d0ec4d22af3102bc13c252112091fffc8c4) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/eve` with `defineEvlogHook()` for one wide event per agent turn and `useLogger()` in tools (AsyncLocalStorage on `turn.started`; pass `ctx` only when ALS is unavailable) — full drain, enrich, and tail-sampling pipeline. Tracks tool durations (including post-approval resumes), session context carry-over with LRU eviction (`maxSessions`), slim `eve.phase` / `eve.sessionTurns` fields, and compact HITL `approval`. The turn logger is bound via AsyncLocalStorage on `turn.started`; pass `ctx` when ALS is unavailable. Turn state is shared via `globalThis` when eve bundles hooks and tools separately. `finalizeAudit()` no longer crashes on partial `audit` objects missing `actor` fields. Fixes `_auditForceKeep` leaking on force-kept events and skips Nitro runtime probes on Next.js hosts.

### Patch Changes

- [#395](https://github.com/HugoRCD/evlog/pull/395) [`a024f4c`](https://github.com/HugoRCD/evlog/commit/a024f4ce8adc5bf2857fc2d077dfeae4827ef519) Thanks [@HugoRCD](https://github.com/HugoRCD)! - # fix(elysia): support Cloudflare Workers without AsyncLocalStorage.enterWith

  Cloudflare Workers omit native `AsyncLocalStorage.enterWith()`. The Elysia integration now installs a small polyfill on load so `useLogger()` keeps working in typical `wrangler dev` flows. `{ log }` from derive remains the safest option when multiple requests may interleave in the same isolate.

  Closes [#394](https://github.com/HugoRCD/evlog/issues/394)

- [#401](https://github.com/HugoRCD/evlog/pull/401) [`bf5705b`](https://github.com/HugoRCD/evlog/commit/bf5705bcef3f6be9fb2d0a605138cc77a2284058) Thanks [@HugoRCD](https://github.com/HugoRCD)! - # fix(nitro): avoid comment collision when inlining config with `*/` globs

  Nitro's textual `nitro.options.replace` substitution was also rewriting JSDoc that mentioned the inline config token. Route globs containing `*/` (for example `/api/graphs/**/changes`) could terminate block comments early and break production builds with Rolldown parse errors.

  Closes [#397](https://github.com/HugoRCD/evlog/issues/397)

- [#402](https://github.com/HugoRCD/evlog/pull/402) [`4f80f39`](https://github.com/HugoRCD/evlog/commit/4f80f399bddc832af4ce7e610c9ec5425dde8bd2) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix dev pretty output so structured wide events include a timestamp, matching tagged logs.

  Closes [#396](https://github.com/HugoRCD/evlog/issues/396)

- [#399](https://github.com/HugoRCD/evlog/pull/399) [`b1d04d0`](https://github.com/HugoRCD/evlog/commit/b1d04d0ec4d22af3102bc13c252112091fffc8c4) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix stream server mis-detection when co-located with eve dev: return 404 (not SSE 200) for non-root GET paths, and re-bind the turn logger on `actions.requested` so tool handlers can resolve `useLogger()`.

## 2.19.2

### Patch Changes

- [#393](https://github.com/HugoRCD/evlog/pull/393) [`aa394e5`](https://github.com/HugoRCD/evlog/commit/aa394e534102a06d7fbd50d4503636db7214660e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - # fix: type framework loggers as AuditableLogger with required `.audit()`

  `useLogger()`, `c.get('log')`, `req.log`, and other integration surfaces now return `AuditableLogger` instead of `RequestLogger`, so `.audit()` type-checks without optional chaining. Matches runtime behavior from `createRequestLogger()`.

  Closes [#389](https://github.com/HugoRCD/evlog/issues/389)

- [#392](https://github.com/HugoRCD/evlog/pull/392) [`ffdd28f`](https://github.com/HugoRCD/evlog/commit/ffdd28f915dffaa82072da506ca35afd2c0beb30) Thanks [@HugoRCD](https://github.com/HugoRCD)! - # fix: keep Node built-ins out of the main entrypoint bundle

  Non-Node bundlers (Convex, etc.) failed when importing `defineErrorCatalog` from `evlog` because the main bundle transitively referenced `node:crypto` and `pretty-error-snippet.node` (`node:fs`, `node:path`, `node:module`). The audit signer now uses `globalThis.crypto.subtle` only, disk snippet loading is registered from Node-only integration entrypoints instead of `initLogger`, and catalog utilities live in a dedicated `evlog/catalog` subpath backed by a lean `audit-action` module.

  Closes [#387](https://github.com/HugoRCD/evlog/issues/387)

- [#391](https://github.com/HugoRCD/evlog/pull/391) [`467d615`](https://github.com/HugoRCD/evlog/commit/467d615bdaf1ce0bc7caceed2fdc9c50ed654e79) Thanks [@HugoRCD](https://github.com/HugoRCD)! - # fix(nuxt): restore `error.vue` rendering for SSR page errors

  With `evlog/nuxt` installed, every non-API SSR error (404/500) was returned as raw Nitro JSON instead of rendering the framework error page. The Nitro error handler now delegates document/HTML navigations to the next handler in Nitro's chain (Nuxt's `error.vue` renderer) while still serializing JSON for API routes and `EvlogError` responses.

  Closes [#390](https://github.com/HugoRCD/evlog/issues/390)

- [#384](https://github.com/HugoRCD/evlog/pull/384) [`6eb0957`](https://github.com/HugoRCD/evlog/commit/6eb0957d03c69fffbac2390c6e2bc84cf42fbb4b) Thanks [@nadaniels](https://github.com/nadaniels)! - fix(hono): resolve "ReadableStream is locked" error with AI SDK streaming responses

  Using `createUIMessageStreamResponse` or `createAgentUIStreamResponse` from the Vercel AI SDK inside a Hono route would throw `ERR_INVALID_STATE: ReadableStream is locked` when running under `@hono/node-server`.

  **Root cause:** The middleware called `createObservedBody(c.res.body)` (which calls `body.getReader()`, locking the stream) and then relied on Hono's `compose` to update `c.res` with the wrapped response via the middleware return value. However, Hono skips that update when `context.finalized` is already `true` — which is always the case after a route handler returns a `Response`. This left `c.res` pointing at the original response whose body was now locked, so `@hono/node-server`'s subsequent `response.body.getReader()` call threw.

  **Fix:** Explicitly assign `c.res = await finishResponse(c.res, ...)` instead of returning the wrapped response, so `c.res` is always updated regardless of `context.finalized`.

  Closes [#382](https://github.com/HugoRCD/evlog/issues/382)

## 2.19.1

### Patch Changes

- [#379](https://github.com/HugoRCD/evlog/pull/379) [`8ede2c2`](https://github.com/HugoRCD/evlog/commit/8ede2c2d648156b1e6f05ec8fb015100bb6d5560) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Adapter error and deprecation messages now show canonical environment variable names only (`BETTER_STACK_API_KEY`, `AXIOM_API_KEY`, `SENTRY_DSN`, etc.). `NUXT_*` aliases still resolve silently for backward compatibility, but are no longer mentioned in console output or documentation.

  The OTLP adapter now also accepts the shorter `OTLP_ENDPOINT` / `OTLP_HEADERS` env vars as aliases for the standard `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_HEADERS`.

- [#381](https://github.com/HugoRCD/evlog/pull/381) [`6f21121`](https://github.com/HugoRCD/evlog/commit/6f2112127861f31660182e6ebe5b47ef66911301) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix duplicate terminal output when Next.js `captureOutput` is enabled: pretty-print writes use the native stdout handle registered at patch time and passthrough is skipped unless `silent: true`. Next.js dev stacks are source-mapped to original TypeScript (like Nitro) via a Next-only enricher that does not bundle nitropack/youch; stored stacks are compacted in dev (production stacks are kept intact) and useless `.next`/`node:` snippet previews are skipped. The primary `at` line now points at your route/handler file instead of Next `route-modules` internals.

- [#373](https://github.com/HugoRCD/evlog/pull/373) [`4c51970`](https://github.com/HugoRCD/evlog/commit/4c5197095b9717c9f725b52c0796d1b6b62814cc) Thanks [@jmcgoldrick](https://github.com/jmcgoldrick)! - Fix `evlog/nitro/v3` pulling in the optional `h3` peer. The v3 plugin shared a deferred-drain helper from the v2 module, which imports `getHeaders` from `h3`, so the v3 bundle referenced `h3` even though the v3 runtime never uses it. Consumers that don't install `h3` directly (e.g. Nitro v3 / TanStack Start on Vite) failed to build with `"getHeaders" is not exported by "__vite-optional-peer-dep:h3:evlog"`. The helper now lives in an h3-free module, so the v3 path no longer references `h3`.

- [#380](https://github.com/HugoRCD/evlog/pull/380) [`af238a2`](https://github.com/HugoRCD/evlog/commit/af238a24470b39910024b561989170e857244d54) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Split Next.js instrumentation into an Edge-safe gate (`evlog/next/instrumentation`) and a Node-only factory (`evlog/next/instrumentation/create`) so root `instrumentation.ts` no longer pulls the logger, audit, or file-system helpers into the Edge bundle. `defineNodeInstrumentation` now accepts an options object directly (no `import().then()` in user code). Filter known Next.js Edge bundler warnings from `captureOutput` (`CaptureOutputOptions`: `stdout`, `stderr`, `ignore`). The FS adapter warns once and skips writes when `NEXT_RUNTIME` is `edge`.

- [#375](https://github.com/HugoRCD/evlog/pull/375) [`83ec28f`](https://github.com/HugoRCD/evlog/commit/83ec28f98e32809e4a86c16900bead2b7b1a69e3) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix Nitro v2 error responses hanging in Nuxt/Nitro apps after thrown API errors. The Nitro v2 error handler now ends the Node response directly instead of relying on h3 `send()`, so clients receive the expected JSON error response.

- [#376](https://github.com/HugoRCD/evlog/pull/376) [`4c13bb0`](https://github.com/HugoRCD/evlog/commit/4c13bb0043c5acca4bd8e99638740396a557ead0) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Hardening and performance improvements across the package:
  - **Redaction**: path matchers are now precompiled once per resolved config instead of on every event, and case-insensitive leaf lookups are O(1).
  - **Pipeline**: the idle flush scheduling timer is `unref()`'d so it never holds a Node process open on shutdown — call `flush()` to deliver buffered events before exit (unchanged, documented contract). Retry backoff timers stay ref'd so in-flight batches are not dropped mid-retry.
  - **Ingest endpoint**: request bodies are capped at 32KB (413 beyond) and parsed as strict JSON.
  - **Audit**: `stableStringify` guards against circular references in audit `changes` instead of recursing forever; shared (non-circular) references keep stable signatures.
  - **Toolkit**: new `applyDeprecatedAlias` helper to map deprecated config fields onto their replacement with a one-time warning, used by the Axiom and Better Stack adapters.
  - **Vite**: warns when `sourceLocation` is enabled for a production build (source paths embedded in the client bundle).
  - Published packages now declare `engines.node >= 18`.

## 2.19.0

### Minor Changes

- [#356](https://github.com/HugoRCD/evlog/pull/356) [`bb3ec19`](https://github.com/HugoRCD/evlog/commit/bb3ec1932402861fd12bb47633c191cf3c993941) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add optional catalog metadata on `defineAuditCatalog` and `defineAuditAction` entries: `description`, `severity`, `requiresChanges`, `requiresReason`, and `redactPaths`. Metadata is exposed on each factory for introspection, docs, and review tooling.

- [#370](https://github.com/HugoRCD/evlog/pull/370) [`6dc352d`](https://github.com/HugoRCD/evlog/commit/6dc352ddba142ae68735ca932119566ac6074730) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Improve dev terminal error output and introduce a clearer `dev` config API.

  **Presets:** `dev: 'evlog' | 'nitro' | 'both'` — controls Nitro's Youch overlay (`frameworkOverlay`) and how much stack detail evlog prints in the wide event (`prettyError.detail`). Default in pretty dev is `'evlog'` (no Nitro overlay, full evlog error block). `'nitro'` keeps Nitro's stack and prints only message + Why/Fix/link in the wide event. `'both'` shows both full outputs.

  **Explicit object:** `dev: { frameworkOverlay, prettyError: { snippet, stackDepth, compact, detail: 'full' | 'guidance' } }`.

  Other improvements: tighter error blocks by default (`prettyError.compact`), tree spacers, hanging-indent Why/Fix wrapping, `stdout` for error wide events in dev, source-mapped file:line via Nitro `loadStackTrace`, Nitro error hook enrich+drain no longer blocks HTTP responses.

- [#371](https://github.com/HugoRCD/evlog/pull/371) [`0625240`](https://github.com/HugoRCD/evlog/commit/0625240cecf483107550000dfc38ba48359b32bd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add glob path redaction to `RedactConfig.paths`. Single-segment patterns like `password` are shorthand for `**.password` (any nesting depth). Key-name globs (`*_token`) and path globs (`user.*`) are supported. `auditRedactPreset` simplified to path globs.

  ```ts
  initLogger({
    redact: {
      paths: ["password", "*_token", "headers.x-forwarded-for"],
    },
  });
  ```

- [#367](https://github.com/HugoRCD/evlog/pull/367) [`23d616f`](https://github.com/HugoRCD/evlog/commit/23d616ffecd9c2105051297d3ece44dd5542879d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Defer wide-event emit for streaming HTTP responses (SSE, AI SDK UI streams, chunked bodies) until the response body finishes, so `createAILogger()` metadata is included on the same request event instead of triggering post-emit warnings.

  Applies to Next.js `withEvlog`, SvelteKit, Hono, React Router, oRPC, and Nitro/Nuxt integrations. Also merges late `ai` fields onto an emitted event before enrich/drain when metadata arrives in a narrow race window.

  Fixes [#321](https://github.com/HugoRCD/evlog/issues/321)

### Patch Changes

- [#356](https://github.com/HugoRCD/evlog/pull/356) [`bb3ec19`](https://github.com/HugoRCD/evlog/commit/bb3ec1932402861fd12bb47633c191cf3c993941) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `mockAudit()` to capture in-request `log.audit()` events on emit (with finalized `idempotencyKey`). Add `assertAudit()` matcher on the mock result. Type `AuditFields.changes.patch` via new `AuditChanges` export.

- [#369](https://github.com/HugoRCD/evlog/pull/369) [`0c6cb24`](https://github.com/HugoRCD/evlog/commit/0c6cb247cb608083f3fca72ed1d69dc55e34962f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix Nuxt `silent` option not suppressing built-in console output in production builds on evlog 2.11+. The Nuxt module now bakes evlog options into `nitro.options.replace.__EVLOG_CONFIG__` (matching standalone Nitro modules), so the Nitro plugin receives `silent: true` and no longer emits an unenriched log line before your `evlog:drain` hook runs.

- [#359](https://github.com/HugoRCD/evlog/pull/359) [`1b17ff1`](https://github.com/HugoRCD/evlog/commit/1b17ff1d51ebe92c75026d269d31c9b6da25857c) Thanks [@abhishekg999](https://github.com/abhishekg999)! - Fix `evlog/elysia` to capture unmatched routes so Elysia 404 responses emit HTTP events with the correct path and error level.

- [#365](https://github.com/HugoRCD/evlog/pull/365) [`e2806b8`](https://github.com/HugoRCD/evlog/commit/e2806b8e47e78b4c147ec4fc3b1daef47749dac7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix redaction mutating source objects and arrays passed by reference. Wide events are now deep-cloned before redaction, so `log.info({ user })` and `createLogger().emit()` only scrub the emitted copy sent to console and drains.

## 2.18.1

### Patch Changes

- [#340](https://github.com/HugoRCD/evlog/pull/340) [`cfc9322`](https://github.com/HugoRCD/evlog/commit/cfc932289aa5192706c70bb728afebad560a17e5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix a runtime crash on Vercel + Bun + Nitro v3 where every request failed with `bun is unable to write files: ReadOnlyFileSystem`. The Nitro plugin probed `nitro/runtime-config` at runtime to read evlog's config; that module transitively imports the build-only `#nitro/virtual/runtime-config`, which doesn't exist in deployed bundles. On Vercel + Bun the missing virtual triggered Bun's package auto-installer, which tried to write `node_modules/.cache` and crashed on the read-only function filesystem.

  The Nitro modules now bake the evlog config into the bundle as a literal via `nitro.options.replace.__EVLOG_CONFIG__`. The shared config bridge reads that build-time literal first and skips all runtime probing — no `import('nitro/runtime-config')`, no env propagation guesswork. The bridge also exposes the inlined value as a synthetic `{ evlog: <inlined> }` record, so drain adapters resolving `runtimeConfig.evlog.<adapter>` never trigger the probe either.

  For defense-in-depth, the bridge additionally scopes its dynamic-import fallback to the major version declared by the plugin (new internal `setActiveNitroRuntime` helper) — `nitro/runtime-config` for v3, `nitropack/...` for v2 — so standalone use outside a plugin (e.g. adapters called from non-Nitro code) doesn't probe both versions.

  No public-API change.

  Closes [#312](https://github.com/HugoRCD/evlog/issues/312).

## 2.18.0

### Minor Changes

- [#351](https://github.com/HugoRCD/evlog/pull/351) [`ee997b3`](https://github.com/HugoRCD/evlog/commit/ee997b311b4b59cf319c0fbd5efae4a7ac10e30c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/memory` — an in-memory ring buffer drain that works in any runtime, including Cloudflare Workers (workerd) where Node's `fs` module is unavailable.

  ```ts
  import {
    createMemoryDrain,
    readMemoryLogs,
    clearMemoryLogs,
    parseReadMemoryLogsQuery,
  } from "evlog/memory";

  // Wire the drain
  app.use(evlog({ drain: createMemoryDrain() }));

  // Expose a dev-only endpoint — agents can filter via query params
  app.get("/_evlog/logs", (c) =>
    c.json(readMemoryLogs(parseReadMemoryLogsQuery(c.req.query()))),
  );
  ```

  Key features:
  - **Zero runtime dependencies** — pure in-memory, no `fs`, no network
  - **Bounded ring buffer** — configurable `maxEvents` (default `1000`) prevents unbounded memory growth
  - **Named stores** — isolate buffers per service or test suite via the `store` option
  - **Filtering API** — `readMemoryLogs` accepts `since`, `until`, `level`, `filter`, and `limit` options, matching the `readFsLogs` interface
  - **`parseReadMemoryLogsQuery(query)`** — coerce HTTP query-string params (`Record<string, string>`) into typed `ReadMemoryLogsOptions`; works with Hono, h3/Nitro, Express, Fastify, Next.js, Elysia, NestJS
  - **`clearMemoryLogs(store?)`** — reset a store, useful in tests
  - **Environment variables** — `NUXT_EVLOG_MEMORY_STORE` / `EVLOG_MEMORY_STORE`, `NUXT_EVLOG_MEMORY_MAX_EVENTS` / `EVLOG_MEMORY_MAX_EVENTS` (via `resolveAdapterConfig`)
  - **Nuxt module** — `ModuleOptions.axiom` now documents `apiKey` as the canonical field; legacy `token` remains as a deprecated alias until the next major release

  Closes [#349](https://github.com/HugoRCD/evlog/issues/349).

- [#344](https://github.com/HugoRCD/evlog/pull/344) [`5bc3c73`](https://github.com/HugoRCD/evlog/commit/5bc3c73c9ed414b53c616b9f20de8b2b981dc145) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add oRPC integration (`evlog/orpc`) with automatic wide-event logging. Two complementary primitives:
  - `withEvlog(handler)` — wraps `RPCHandler` / `OpenAPIHandler` from `@orpc/server/fetch`. Each matched request becomes one wide event with full pipeline support (drain, enrich, `include`/`exclude`, route-based service overrides, tail sampling). Excluded routes still receive a no-op `context.log` so procedures never crash on missing fields.
  - `evlog()` — procedure-level middleware (`os.use(evlog())`). Tags the wide event with `operation` (procedure path joined with `.`), forwards the request logger as `context.log`, promotes the level to `error` when a procedure throws, and bridges `createError()` / `defineErrorCatalog()` throws to `ORPCError` (code, status, message, plus `why`/`fix`/`link` in `data`).

  ```ts
  import { os } from "@orpc/server";
  import { RPCHandler } from "@orpc/server/fetch";
  import { evlog, withEvlog, type EvlogOrpcContext } from "evlog/orpc";

  const base = os.$context<EvlogOrpcContext>().use(evlog());

  const router = {
    ping: base.handler(({ context }) => {
      context.log.set({ pinged: true });
      return { ok: true };
    }),
  };

  const handler = withEvlog(new RPCHandler(router));

  export default async function fetch(request: Request) {
    const { matched, response } = await handler.handle(request, {
      prefix: "/rpc",
    });
    return matched ? response : new Response("Not Found", { status: 404 });
  }
  ```

  `useLogger()` is exposed for off-context access (utility modules / deep service functions). `EvlogOrpcContext` is the type to plug into `os.$context()` for typed access.

  Closes [#297](https://github.com/HugoRCD/evlog/issues/297).

- [#339](https://github.com/HugoRCD/evlog/pull/339) [`31b6b31`](https://github.com/HugoRCD/evlog/commit/31b6b310b1f0a9d0919888d49664927ad0f2f146) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `log.setLevel(level)` to promote the wide event level explicitly without touching the `error` context.

  `log.error(err)` populates `error: { name, message, stack, ... }` from the thrown value. When you want to mark the event as `error` (or `warn`) while controlling the `error` field yourself — typed error codes, no stack, custom shapes — call `log.setLevel('error' | 'warn' | 'info' | 'debug')` and pair it with `log.set({ error: { code: 'PAYMENT_DECLINED' } })`. The explicit level wins over the level computed from `.error()` / `.warn()`.

  ```ts
  log.setLevel("error");
  log.set({
    error: { code: "PAYMENT_DECLINED", reason: "insufficient_funds" },
  });
  ```

  Closes [#301](https://github.com/HugoRCD/evlog/issues/301).

### Patch Changes

- [#348](https://github.com/HugoRCD/evlog/pull/348) [`6d4d87c`](https://github.com/HugoRCD/evlog/commit/6d4d87c1c4997021501900e0a8a3d4c8f95e7ce5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix `evlog/nitro` and `evlog/nitro/v3` on Windows. The module passed native `path.resolve()` paths to `nitro.options.plugins` and `nitro.options.errorHandler`. Nitro raw-interpolates those into the `#nitro/virtual/plugins` and `#nitro/virtual/error-handler` JS string literals, so Windows backslashes were parsed as escape sequences (`\n`, `\v`, …) and broke module resolution — surfacing as `Cannot find module … imported from '#nitro/virtual/error-handler'`. Paths are now normalized to forward slashes before being handed to Nitro.

  Closes [#345](https://github.com/HugoRCD/evlog/issues/345).

## 2.17.0

### Minor Changes

- [#332](https://github.com/HugoRCD/evlog/pull/332) [`ced6eda`](https://github.com/HugoRCD/evlog/commit/ced6eda8677719bde4c629d8d3692ed7b88a0616) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Tag every drain request with identity headers so receivers can recognize evlog traffic and the originating adapter without parsing the body.
  - `User-Agent: evlog/<version>` on Node / server runtimes (browsers strip `User-Agent`).
  - `X-Evlog-Source: <adapter>` (`axiom`, `datadog`, `otlp`, `posthog`, `sentry`, `better-stack`, `hyperdx`, `client` for browser-originated drains).
  - `httpPost` gains `userAgent?: string | false` and `source?: string` options so custom drains can override or suppress the headers.
  - New exports from `evlog/toolkit`: `EVLOG_VERSION`, `EVLOG_USER_AGENT`, `withEvlogIdentityHeaders`.

  Adapters built with `defineHttpDrain()` automatically forward their `name` as `source`. The legacy `sendBatchTo*` helpers in `evlog/axiom`, `evlog/datadog`, `evlog/otlp`, `evlog/posthog`, `evlog/sentry`, and `evlog/better-stack` pass it explicitly.

- [#325](https://github.com/HugoRCD/evlog/pull/325) [`6b06511`](https://github.com/HugoRCD/evlog/commit/6b06511504e6650b6691c41536d82c503fdbd65e) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add typed error and audit catalogs as a thin layer over `createError` and `defineAuditAction`. Three new primitives, zero runtime registration, zero init step. The whole feature is opt-in: existing `createError({ code, ... })` and `defineAuditAction(...)` call sites keep working unchanged, with no migration required.

  ```ts
  import { defineErrorCatalog, defineAuditCatalog } from "evlog";

  export const billingErrors = defineErrorCatalog("billing", {
    PAYMENT_DECLINED: {
      status: 402,
      message: "Card declined",
      why: "...",
      fix: "...",
      link: "...",
    },
    INSUFFICIENT_FUNDS: {
      status: 402,
      message: ({
        available,
        required,
      }: {
        available: number;
        required: number;
      }) => `Insufficient funds: $${available}/$${required}`,
    },
  });

  export const billingAudit = defineAuditCatalog("billing", {
    INVOICE_REFUND: { target: "invoice" },
    INVOICE_CREATE: { target: "invoice" },
  });

  throw billingErrors.PAYMENT_DECLINED({ cause: stripeErr });
  throw billingErrors.INSUFFICIENT_FUNDS({ available: 5, required: 100 });
  log.audit(billingAudit.INVOICE_REFUND({ actor, target: { id: "inv_889" } }));
  ```

  New API on the main `evlog` entrypoint:
  - `defineError(code, options)` — single-error factory bound to a stable code. Accepts every existing `EvlogError` field plus a `tags` array and an `internal` defaults object. `message` can be either a string or a typed function whose params become required at the call site.
  - `defineErrorCatalog(prefix, map)` — bundle a record of entries under a common prefix. The wire `code` for each entry is `${prefix}.${KEY}` (UPPER_SNAKE_CASE keys preserved). Catalog metadata (`_codes`, `_prefix`) exposed for introspection.
  - `defineAuditCatalog(prefix, map)` — symmetric primitive for audit actions. Each entry produces a thin wrapper around `defineAuditAction` with the prefix and target type pre-applied. Exposes `_actions` and `_prefix`.

  Type-level upgrade (opt-in, zero runtime cost):
  - `RegisteredErrorCatalogs` and `RegisteredAuditCatalogs` interfaces (empty by default, augmentable via `declare module 'evlog'`).
  - New `ErrorCode` and `AuditAction` types derived from registered catalogs.
  - `ErrorOptions.code` and `ParsedError.code` now typed as `ErrorCode | (string & {})` — autocomplete on registered codes everywhere (`createError`, `parseError`, custom helpers) without breaking ad-hoc string usage.

  Catalog factories return regular `EvlogError` instances and `AuditInput` objects respectively, so they integrate transparently with every existing evlog primitive (HTTP serializers, `parseError`, wide event capture, audit pipeline, drains). Catalogs are pure data — package them as npm libraries (one prefix per package), and the typing flows transitively to consumers via the published `.d.ts`. No global init, no proxy, no string-based dispatch helper.

- [#332](https://github.com/HugoRCD/evlog/pull/332) [`ced6eda`](https://github.com/HugoRCD/evlog/commit/ced6eda8677719bde4c629d8d3692ed7b88a0616) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `readFsLogs()` and `tailFsLogs()` to `evlog/fs` so any external Node tool can replay or follow the local NDJSON drain without hooking into the running app. The `fs` adapter has been write-only until now; this closes the loop.

  ```ts
  import { readFsLogs, tailFsLogs } from "evlog/fs";

  // Replay history (ends when the last file is read)
  for await (const event of readFsLogs({
    since: "2026-03-01",
    level: "error",
  })) {
    // ...
  }

  // Live tail (yields existing then keeps yielding new ones — abort via AbortSignal)
  const ac = new AbortController();
  for await (const event of tailFsLogs({ signal: ac.signal })) {
    // ...
  }
  ```

  Both helpers accept `dir`, `since`, `until`, `level`, and a custom `filter` predicate. `tailFsLogs` additionally takes `pollIntervalMs`, `fromEnd`, and `signal`. Files outside the date window are skipped without being opened, malformed lines are silently skipped, and partial-write chunks are reassembled across polls.

  Useful for post-incident triage scripts, Vitest e2e assertions on emitted wide events, replay-to-Axiom backfills, and `grep`-style CLIs that pipe filtered events into `jq`.

- [#332](https://github.com/HugoRCD/evlog/pull/332) [`ced6eda`](https://github.com/HugoRCD/evlog/commit/ced6eda8677719bde4c629d8d3692ed7b88a0616) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add a local Server-Sent Events stream server so any consumer (browser tab, CLI, devtool) can subscribe to live wide events without going through your app's API surface. The server runs in the same Node process on its own ephemeral port; the URL is printed at startup and written to `.evlog/stream.url` for tools to discover.

  Strict opt-in for the framework integrations: the Nuxt module and the Next.js `defineStreamedInstrumentation` helper only boot the server when `stream: true` (or a config object) is passed. `startStreamServer()` itself is always an explicit call — call it from any standalone script or framework wiring that doesn't have a built-in evlog config.

  **Nuxt**

  ```ts [nuxt.config.ts]
  evlog: {
    stream: true,
    // or: stream: { port: 4317, token: process.env.EVLOG_STREAM_TOKEN }
  }
  ```

  **Next.js** — new helper in `evlog/next/stream`:

  ```ts [lib/evlog.ts]
  import { defineStreamedInstrumentation } from "evlog/next/stream";

  export const { register, onRequestError } = defineStreamedInstrumentation({
    service: "my-app",
    stream: true,
  });
  ```

  **Standalone / any framework**:

  ```ts
  import { startStreamServer } from "evlog/stream";

  const server = await startStreamServer();
  // pass server.drain wherever you compose your evlog drain
  ```

  The Nuxt module also registers a tiny `/api/_evlog/stream-info` route that returns the mini-server URL so a same-origin browser tab can discover the ephemeral port.

  API surface in `evlog/stream`:
  - `startStreamServer(options): Promise<StreamServer>` — `node:http` server bound to `127.0.0.1` by default, idempotent, lazy-imports Node-only modules so `evlog/stream` stays edge-friendly for the in-process primitive.
  - `StreamServerOptions`: `port`, `host`, `token`, `heartbeatMs`, `buffer`, `banner`, `urlFileDir`.
  - `StreamServer`: `{ url, port, drain, stream, close }`.
  - Cleans up `.evlog/stream.url` and listeners on `close()` + `SIGINT` / `SIGTERM` / `exit`.

  Wire format is a versioned JSON envelope `{ evlog: "1", type, data }` with frames `hello`, `replay`, `event`, and `ping`.

  **Local-only by design.** The server is in-process — on serverless platforms (Vercel Functions, Cloudflare Workers, AWS Lambda) each invocation is isolated, so a subscriber would only see events from its own isolate. Use a real broker for cross-instance fan-out in those environments.

### Patch Changes

- [#335](https://github.com/HugoRCD/evlog/pull/335) [`fd830a0`](https://github.com/HugoRCD/evlog/commit/fd830a014924863342e5d627c0011123027fc048) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Documentation site restructured into 6 audience-driven categories: **Start → Learn → Integrate → Use Cases → Extend → Reference**. The npm-shipped `README.md` and a single JSDoc `@see` URL have been updated to point to the new locations.

  Old documentation URLs continue to work via 301 redirects defined in `apps/docs/config/redirects.ts`. No public API changed.

  If you bookmarked specific documentation pages, the most common moves are:
  - `/getting-started/*` → `/start/*`
  - `/logging/{simple-logging,wide-events,structured-errors}` → `/learn/*`
  - `/logging/{ai-sdk,better-auth,audit,client-logging}/*` → `/use-cases/*`
  - `/core-concepts/{lifecycle,sampling,typed-fields,redaction}` → `/learn/*`
  - `/core-concepts/{configuration,performance,vite-plugin,best-practices}` → `/reference/*`
  - `/frameworks/*` → `/integrate/frameworks/*`
  - `/adapters/*` → `/integrate/adapters/*`
  - `/build-on-top/*` → `/extend/*`
  - `/enrichers/*` → `/use-cases/enrichers` or `/extend/custom-enrichers`

- [#336](https://github.com/HugoRCD/evlog/pull/336) [`872f150`](https://github.com/HugoRCD/evlog/commit/872f1509884017b8289a958fd5b65582b3d6337d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix wide event never being emitted when the client disconnects mid-request in `evlog/express` and `evlog/nestjs`.

  Both integrations now listen for the underlying socket `close` event in addition to `finish`. When the client aborts before `res.end()` resolves, the wide event is still emitted (with the same `status`, `duration`, and accumulated context) and tagged with `connectionClosed: true` so disconnects are observable in your drain. The first event to fire wins, so successful responses are unaffected.

  For background work that must outlive the HTTP response (resumable streams, post-response usage accounting), continue to use `req.log.fork('label', fn)` — once the request logger has been emitted it is sealed.

  Closes [#305](https://github.com/HugoRCD/evlog/issues/305).

## 2.16.0

### Minor Changes

- [#318](https://github.com/HugoRCD/evlog/pull/318) [`8080662`](https://github.com/HugoRCD/evlog/commit/8080662e0ba2b3746aebf0aa1c5cf89756c3c44d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add an optional `code` field to `createError` / `EvlogError` so structured errors can carry a stable, machine-readable identifier for client branching, dashboards, and future error-catalog tooling. Foundation for an upcoming `defineErrorCatalog` primitive.

  ```ts
  import { createError, parseError } from "evlog";

  throw createError({
    code: "PAYMENT_DECLINED",
    message: "Payment failed",
    status: 402,
    why: "Card declined by issuer",
    fix: "Try a different payment method",
  });

  // Client
  const err = parseError(caught);
  if (err.code === "PAYMENT_DECLINED") retryWithDifferentCard();
  ```

  `code` is public and propagates through every existing serialization path with no breaking change:
  - **HTTP responses** — surfaces under `data.code` via the existing `EvlogError.data` getter (Nitro v2/v3, Next.js, and any framework using `serializeEvlogErrorResponse` get it for free).
  - **`parseError(err)`** — new `code` field on `ParsedError`. Extracted from EvlogError JSON, h3-style `data.code`, and Node-style `Error.code` (e.g. `'ENOENT'`, `'ECONNRESET'`) so existing system errors flow through the same client branch.
  - **Wide events** — copied onto `event.error.code` so drains and dashboards can group, alert, and chart by code without parsing free-text messages.
  - **`toString()`** — renders a `Code:` line for terminal pretty-print.

  Out of scope here (planned next): `defineErrorCatalog` for centralized typed code unions, plus the equivalent for audit actions.

## 2.15.0

### Minor Changes

- [#315](https://github.com/HugoRCD/evlog/pull/315) [`9b3739b`](https://github.com/HugoRCD/evlog/commit/9b3739ba97a1723c56c3f276b1cbea052990a5e5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Refactor core & toolkit into composable building blocks (EVL-155). The internal helpers that powered every built-in adapter, enricher, and framework integration are now public under `evlog/toolkit`, alongside three new factories and a canonical config entry point.

  **This release is fully backwards-compatible.** Every previously-working snippet keeps working — adapter renames ship with deprecated aliases, the dual PostHog factory is kept as a thin wrapper, and the new toolkit primitives are additive. Nothing to migrate.

  ### What's new
  - **`definePlugin()`** — single canonical extension contract. A plugin can opt into any subset of `setup`, `enrich`, `drain`, `keep`, `onRequestStart`, `onRequestFinish`, `onClientLog`, `extendLogger`. Drains and enrichers are now sugar over plugins (`drainPlugin`, `enricherPlugin`).
  - **`defineHttpDrain()`** — adapter factory. Provide `resolve()` (config) and `encode()` (payload); retries, timeouts, batching, and error isolation are handled for you. All 8 built-in adapters (Axiom, OTLP, HyperDX, PostHog, Sentry, Better Stack, Datadog, FS) now use this internally.
  - **`defineEnricher()`** — enricher factory. Provide `compute()`; merge, error isolation, and undefined skipping are handled for you. All 4 built-in enrichers (UserAgent, Geo, RequestSize, TraceContext) now use this internally.
  - **`defineFrameworkIntegration()`** — manifest-mode framework integration. Provide `extractRequest`, `attachLogger`, and an optional `storage`; the helper handles header normalization, request-id generation, ALS, and `log.fork()` attachment. Hono, Express, Fastify, and Elysia now use this internally.
  - **`defineEvlog()`** — canonical config object. One shape that works across `initLogger`, framework middlewares, the Nuxt module, and Workers via `toLoggerConfig` / `toMiddlewareOptions`.
  - **Composers**: `composeEnrichers`, `composeDrains`, `composeKeep`, `composePlugins` for combining multiple extensions with built-in error isolation.
  - **`evlog/toolkit`** is now the public entry point for all building blocks.
  - **`createDefaultEnrichers()`** — shorthand for `composeEnrichers([userAgent, geo, requestSize, traceContext])`.

  ### Standardized naming (additive, with deprecated aliases)

  We've standardized on `apiKey` for any bearer-style secret. The previous names continue to work and emit a one-time deprecation warning:

  | Adapter      | Recommended                       | Still works (deprecated)                    |
  | ------------ | --------------------------------- | ------------------------------------------- |
  | Axiom        | `apiKey` / `AXIOM_API_KEY`        | `token` / `AXIOM_TOKEN`                     |
  | Better Stack | `apiKey` / `BETTER_STACK_API_KEY` | `sourceToken` / `BETTER_STACK_SOURCE_TOKEN` |

  Sentry keeps `dsn` (genuinely different format).

  PostHog's two factories are unified — but the old name is still exported:

  ```ts
  // Recommended
  createPostHogDrain({ mode: "events" });

  // Still works (deprecated, re-routes to the line above)
  createPostHogEventsDrain();
  ```

  These deprecated aliases will be removed in the next **major** release.

  ### Adoption

  Existing code keeps working. To opt into the new primitives:

  ```ts
  import { defineEvlog, defineHttpDrain, definePlugin } from "evlog/toolkit";
  ```

  See [Toolkit Reference](https://evlog.dev/adapters/building-blocks/toolkit) for the complete public API.

### Patch Changes

- [#317](https://github.com/HugoRCD/evlog/pull/317) [`cda80e5`](https://github.com/HugoRCD/evlog/commit/cda80e5d4a99320814194d95e2c61ce6b26437ba) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add end-to-end adapter tests against the real Axiom, PostHog, Sentry, and Better Stack APIs (`pnpm run test:e2e`). They run nightly via a dedicated GitHub Actions workflow plus on PRs labelled `e2e`, so any breaking change on a destination platform is caught within 24 hours instead of in production.

  The Axiom suite does a full round-trip — it ingests events tagged with a unique correlation ID, queries them back via APL, and asserts presence and shape. PostHog/Sentry/Better Stack are smoke-tested (their write APIs don't expose a read path).

  Pure infra: no user-facing API change, no published code change.

## 2.14.1

### Patch Changes

- [#309](https://github.com/HugoRCD/evlog/pull/309) [`3cc3308`](https://github.com/HugoRCD/evlog/commit/3cc33080ab2e18dbe33b5ac67830b2fc7b1d3a07) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Remove `better-auth` from `peerDependencies`. Optional peers still led npm to resolve Better Auth’s peer graph (including `@sveltejs/kit` / Vite), causing `ERESOLVE` for apps that do not use Better Auth ([#299](https://github.com/HugoRCD/evlog/issues/299)). Users of `evlog/better-auth` should keep `better-auth` as a direct dependency (see docs).

- [#298](https://github.com/HugoRCD/evlog/pull/298) [`02c4c03`](https://github.com/HugoRCD/evlog/commit/02c4c033afff95a8b7ce2d6f1e2ee85c5d0234b2) Thanks [@M-Hassan-Raza](https://github.com/M-Hassan-Raza)! - Avoid unnecessary Nitro runtime-config probes when drain adapter overrides or env vars already satisfy the env-backed config fields.

- [#306](https://github.com/HugoRCD/evlog/pull/306) [`570d675`](https://github.com/HugoRCD/evlog/commit/570d675ed70d472ba108cfa9143dcc23e347081c) Thanks [@shubh73](https://github.com/shubh73)! - Detect browser environments for `%c` console styling using `isBrowser()` (window, document, and non–React Native `navigator.product`) so React Native / Metro no longer prints format strings and CSS arguments as literal text when `window` is polyfilled. `isClient()` / `isServer()` are unchanged for existing consumers.

## 2.14.0

### Minor Changes

- [#295](https://github.com/HugoRCD/evlog/pull/295) [`aa9984f`](https://github.com/HugoRCD/evlog/commit/aa9984f50259b292e8d1a2a671b600fcb74844db) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Expose AI SDK execution metadata as a public API on `AILogger`. Three new methods let app code read the same data that gets attached to wide events: `getMetadata()` returns an immutable snapshot of the run (model, provider, tokens, calls, steps, tool calls, cost, finish reason, embeddings), `getEstimatedCost()` returns the dollar cost computed from the configured pricing map, and `onUpdate(cb)` subscribes to incremental snapshots emitted on every step, embedding, error, and integration finish (returns an unsubscribe function). New types `AIMetadata` (alias for `AIEventData`) and `AIMetadataListener` are exported. `model` and `provider` on `AIMetadata` are now optional to reflect early-snapshot reality (e.g. embedding-only runs).

- [#302](https://github.com/HugoRCD/evlog/pull/302) [`7060006`](https://github.com/HugoRCD/evlog/commit/70600062eeafd86bd4e76d30aae3789434ca7f9b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add first-class audit logs as a thin layer over existing evlog primitives. Audit is not a parallel system: it is a typed `audit` field on the wide event plus a few opt-in helpers and drain wrappers. Companies already running evlog can enable audit logs by adding 1 enricher + 1 drain wrapper + `log.audit()`, with zero new sub-exports.

  New API on the main `evlog` entrypoint:
  - `AuditFields` reserved on `BaseWideEvent` (`action`, `actor`, `target`, `outcome`, `reason`, `changes`, `causationId`, `correlationId`, `version`, `idempotencyKey`, `context`, `signature`, `prevHash`, `hash`) plus `AUDIT_SCHEMA_VERSION`.
  - `log.audit(fields)` and `log.audit.deny(reason, fields)` on `RequestLogger` and the return value of `createLogger()`. Sugar over `log.set({ audit })` that also force-keeps the event through tail sampling.
  - Standalone `audit(fields)` for jobs / scripts / CLIs.
  - `withAudit({ action, target, actor? })(fn)` higher-order wrapper that auto-emits `success` / `failure` / `denied` based on the wrapped function's outcome (with `AuditDeniedError` for AuthZ refusals).
  - `defineAuditAction(name, opts)` typed action registry, `auditDiff(before, after)` redact-aware JSON Patch helper, `mockAudit()` test utility (`expectIncludes`, `expectActionCount`, `clear`, `restore`).
  - `auditEnricher({ tenantId?, betterAuth? })` enricher that auto-fills `event.audit.context` (`requestId`, `traceId`, `ip`, `userAgent`, `tenantId`) and optionally bridges `actor` from a session.
  - `auditOnly(drain, { await? })` drain wrapper that filters to events with `event.audit` set, optionally awaiting writes for crash safety. `signed(drain, { strategy: 'hmac' | 'hash-chain', ... })` generic tamper-evidence wrapper with pluggable `state.{load,save}` for hash chains.
  - `auditRedactPreset` strict PII preset composable with existing `RedactConfig`.

  Audit events are always force-kept by tail sampling and get a deterministic `idempotencyKey` derived from `action + actor + target + timestamp` so retries are safe across drains. Schema is OTEL-compatible and the `actor.type === 'agent'` slot carries `model`, `tools`, `reason`, `promptId` for AI agent auditing. No new sub-exports were added.

## 2.13.0

### Minor Changes

- [#280](https://github.com/HugoRCD/evlog/pull/280) [`fa0ee26`](https://github.com/HugoRCD/evlog/commit/fa0ee267a10d65164b4aec6caa64208ce08af291) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/better-auth` integration for automatic user identification from [Better Auth](https://better-auth.com/) sessions.

  **New exports** (`evlog/better-auth`):
  - `identifyUser(log, session, options?)` — sets `userId`, `user`, and `session` fields on a wide event. Returns `true` if identified
  - `createAuthMiddleware(auth, options?)` — framework-agnostic `(log, headers, path?) => Promise<boolean>` with route filtering, timing capture, and lifecycle hooks
  - `createAuthIdentifier(auth, options?)` — Nitro `request` hook factory for standalone Nitro apps
  - `maskEmail(email)` — utility to mask emails for safe logging (`h***@example.com`)
  - `BetterAuthInstance` — reusable type for the auth parameter

  **Features:**
  - `include`/`exclude` route pattern filtering on `createAuthMiddleware`
  - `extend` callback for Better Auth plugin fields (organizations, roles, etc.)
  - `auth.resolvedIn` timing in every wide event
  - `auth.identified` boolean in every wide event
  - `session.userAgent` captured by default
  - `onIdentify`/`onAnonymous` lifecycle hooks
  - `console.warn` in development when session resolution fails

- [#284](https://github.com/HugoRCD/evlog/pull/284) [`861f6d2`](https://github.com/HugoRCD/evlog/commit/861f6d2c4e89ca99ef628484a68d69779acf4056) Thanks [@HugoRCD](https://github.com/HugoRCD)! - `log.set()` concatenates arrays when merging context for the same key. For example, `set({ items: [1, 2] })` followed by `set({ items: [3] })` yields `{ items: [1, 2, 3] }` instead of replacing with `[3]`. Plain objects are still deep-merged recursively; if either the existing or incoming value is not an array, the new value replaces the old one.

  **Breaking change:** Call sites that relied on the last `set` overwriting an array now accumulate elements. To replace a value at emit time, use `emit({ ... })` overrides or a different field name.

## 2.12.0

### Minor Changes

- [#272](https://github.com/HugoRCD/evlog/pull/272) [`2b5c8a4`](https://github.com/HugoRCD/evlog/commit/2b5c8a44de2aaeb38b3c9dbb5883e90f88b607b7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add AI SDK telemetry integration (`createEvlogIntegration`), cost estimation, and enriched embedding capture. `createEvlogIntegration()` implements the AI SDK's `TelemetryIntegration` interface to capture per-tool execution timing/success/errors and total generation wall time. Cost estimation computes `ai.estimatedCost` from a user-provided pricing map. `captureEmbed` now accepts model ID, dimensions, and batch count for richer embedding observability.

- [#271](https://github.com/HugoRCD/evlog/pull/271) [`583fab4`](https://github.com/HugoRCD/evlog/commit/583fab4ccd739bb735ad8e816d3bb397f6d08144) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add auto-redaction (PII protection) with smart partial masking, enabled by default in production (`NODE_ENV === 'production'`). Built-in patterns (credit card, email, IPv4, phone, JWT, Bearer, IBAN) use context-preserving masks (e.g. `****1111`, `a***@***.com`) instead of flat `[REDACTED]`. Disabled in development for full debugging visibility. Fine-tune with `paths`, `patterns`, and `builtins`, or opt out with `redact: false`. Custom patterns use the configurable `replacement` string. Redaction runs before console output and before any drain sees the data.

- [#269](https://github.com/HugoRCD/evlog/pull/269) [`037dc81`](https://github.com/HugoRCD/evlog/commit/037dc8115001de081c0b524320cafc414346c25c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/http` as the canonical HTTP ingest drain (`createHttpDrain`, `createHttpLogDrain`, `HttpDrainConfig`). Deprecate `evlog/browser`; it re-exports the same API and will be removed in the next **major** release.

- [#266](https://github.com/HugoRCD/evlog/pull/266) [`3898a3f`](https://github.com/HugoRCD/evlog/commit/3898a3f0972d21e21cded7dcdcb33e47869002cd) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `minLevel` for a deterministic severity threshold on the global `log` API and client `initLog`, plus `setMinLevel()` for runtime toggling in the browser. Orthogonal to probabilistic `sampling.rates`; request wide events from `useLogger` / `createLogger().emit()` are unchanged. Includes `isLevelEnabled()` helper and wiring for Nuxt, Vite, and Next.js.

  **2026-04-11** — Playground: interactive panel to try client `minLevel` / `setMinLevel` and trigger logs per level.

### Patch Changes

- [#270](https://github.com/HugoRCD/evlog/pull/270) [`79cb4a4`](https://github.com/HugoRCD/evlog/commit/79cb4a4e6a9300df2758f62ad1dda4794f9b4f05) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add an [AWS Lambda](https://www.evlog.dev/frameworks/aws-lambda) guide to the documentation site (`initLogger` once, `createLogger` per invocation, manual `emit`).

## 2.11.1

### Patch Changes

- [#261](https://github.com/HugoRCD/evlog/pull/261) [`08cab7b`](https://github.com/HugoRCD/evlog/commit/08cab7b8e3e7d9e8179cf7add784349acd3632ea) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix Nuxt `evlog` options not reaching the Nitro plugin in dev: the Nuxt module now mirrors standalone Nitro by setting `process.env.__EVLOG_CONFIG` during `nitro:config`. When `enabled` is `false`, the Nitro plugins still attach a no-op request logger so `useLogger(event)` does not throw.

## 2.11.0

### Minor Changes

- [#249](https://github.com/HugoRCD/evlog/pull/249) [`72d7d6e`](https://github.com/HugoRCD/evlog/commit/72d7d6e57c9341fb2a1df78c3f80588ca50b08f5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `internal` to `createError` / `ErrorOptions`: backend-only context stored on `EvlogError`, included in wide events via `log.error()`, never serialized in HTTP responses or `toJSON()` ([EVL-140](https://linear.app/evlog/issue/EVL-140)).

- [#251](https://github.com/HugoRCD/evlog/pull/251) [`19ae4a9`](https://github.com/HugoRCD/evlog/commit/19ae4a98e0da89c4b1ea0e00f32e238927da1fbb) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add Datadog Logs HTTP drain adapter (`evlog/datadog`): `createDatadogDrain()`, `sendToDatadog` / `sendBatchToDatadog`, env vars `DD_API_KEY` / `NUXT_DATADOG_*` / `DD_SITE`, and intake URL for all Datadog sites. Maps wide events with a short `message` line, full payload under `evlog`, severity `status`, and recursive `httpStatusCode` renaming so HTTP `status` fields never clash with Datadog’s reserved severity ([EVL-144](https://linear.app/evlog/issue/EVL-144)).

### Patch Changes

- [#245](https://github.com/HugoRCD/evlog/pull/245) [`c96967b`](https://github.com/HugoRCD/evlog/commit/c96967bdff5b4e5d423f59cea436cd57cb281b57) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Fix Nitro server builds on strict Worker presets (e.g. `cloudflare-durable`) by avoiding Rollup-resolvable literals for `nitro/runtime-config` in published dist. Centralize runtime config access in an internal bridge (`__EVLOG_CONFIG` first, then dynamic `import()` with computed module specifiers for Nitro v3 and nitropack). Add regression tests for dist output and a `cloudflare-durable` production build using the compiled plugin.

- [#242](https://github.com/HugoRCD/evlog/pull/242) [`24c9a80`](https://github.com/HugoRCD/evlog/commit/24c9a80289561584f6b302a5e1b5419b8aac7401) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Export `createError`, `createEvlogError`, `EvlogError`, and `parseError` from `evlog/nitro/v3` so Nitro v3 apps can use the documented single import path alongside `useLogger` ([#241](https://github.com/HugoRCD/evlog/issues/241)).

- [#247](https://github.com/HugoRCD/evlog/pull/247) [`730c984`](https://github.com/HugoRCD/evlog/commit/730c984c16bf1543da6525caa6aa5ca788f64306) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Align `evlogErrorHandler` with TanStack Start’s `createMiddleware().server()` types: widen `next()` to sync-or-async results, match `RequestServerFn` return typing via `RequestServerResult`, and declare an optional peer on `@tanstack/start-client-core` for accurate declarations ([#235](https://github.com/HugoRCD/evlog/issues/235), [EVL-142](https://linear.app/evlog/issue/EVL-142)).

## 2.10.0

### Minor Changes

- [#225](https://github.com/HugoRCD/evlog/pull/225) [`3d1dcd4`](https://github.com/HugoRCD/evlog/commit/3d1dcd4678da83c05e754623b7443426231565ab) Thanks [@izadoesdev](https://github.com/izadoesdev)! - Add HyperDX drain adapter (`evlog/hyperdx`) for OTLP/HTTP ingest, with defaults aligned to [HyperDX OpenTelemetry documentation](https://hyperdx.io/docs/install/opentelemetry) (`https://in-otel.hyperdx.io`, `authorization` header). Includes docs site and `review-logging-patterns` skill updates.

- [#232](https://github.com/HugoRCD/evlog/pull/232) [`767ba27`](https://github.com/HugoRCD/evlog/commit/767ba2702c5e8c254360c315c76491128bd54169) Thanks [@MrLightful](https://github.com/MrLightful)! - Add configurable `credentials` (`RequestCredentials`, default `same-origin`) for the client log transport and browser drain `fetch` calls. The Nuxt module forwards `transport.credentials` into `runtimeConfig.public.evlog` so client `initLog()` receives it.

### Patch Changes

- [#228](https://github.com/HugoRCD/evlog/pull/228) [`4385dbc`](https://github.com/HugoRCD/evlog/commit/4385dbc6551577388123b77bcfaf3d709897ee08) Thanks [@shubh73](https://github.com/shubh73)! - Resolve Nitro runtime config in drain adapters via dynamic `import()` (Cloudflare Workers and other runtimes without `require`). Cache Nitro module namespaces after first load to avoid repeated imports on every drain. Fix HyperDX drain to `await` `resolveAdapterConfig()` so env/runtime config is applied when using `createHyperDXDrain()` without inline overrides.

- [#188](https://github.com/HugoRCD/evlog/pull/188) [`e3ebe9f`](https://github.com/HugoRCD/evlog/commit/e3ebe9faeac8bce7091ba9a8d90b31e8d66e4f43) Thanks [@mnismt](https://github.com/mnismt)! - Add `defineNodeInstrumentation()` for Next.js root `instrumentation.ts`: gate on `NEXT_RUNTIME === 'nodejs'`, cache the dynamic `import()` of `lib/evlog` between `register` and `onRequestError`, and export `NextInstrumentationRequest` / `NextInstrumentationErrorContext` types.

## 2.9.0

### Minor Changes

- [#212](https://github.com/HugoRCD/evlog/pull/212) [`96c47cd`](https://github.com/HugoRCD/evlog/commit/96c47cd3adfbaf0e6c53db9be55b45f652dfbdb8) Thanks [@MrLightful](https://github.com/MrLightful)! - Add React Router middleware integration (`evlog/react-router`) with automatic wide-event logging, drain, enrich, and tail sampling support

### Patch Changes

- [#220](https://github.com/HugoRCD/evlog/pull/220) [`b0c26d5`](https://github.com/HugoRCD/evlog/commit/b0c26d5eacb2382402a0ab99744650796ea52be7) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(nitro): make `evlogErrorHandler` compatible with TanStack Start's `createMiddleware().server()` API

  `evlogErrorHandler` now accepts both `(next)` and `({ next })` signatures, so `createMiddleware().server(evlogErrorHandler)` works directly without a wrapper in all TanStack Start versions.

- [#215](https://github.com/HugoRCD/evlog/pull/215) [`31cb4ab`](https://github.com/HugoRCD/evlog/commit/31cb4ab903c969107a368cb5a9629eff6fe0c63b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - fix(nitro): always create logger in request hook so `useLogger()` works in server middleware

  Previously, calling `useLogger(event)` inside a Nuxt server middleware would throw `"Logger not initialized"` because the Nitro plugin skipped logger creation for routes not matching `include` patterns. Since middleware runs for every request, this made it impossible to use `useLogger` there.

  The `shouldLog` filtering is now evaluated at emit time instead of creation time — the logger is always available on `event.context.log`, but events for non-matching routes are silently discarded.

- [#218](https://github.com/HugoRCD/evlog/pull/218) [`453a548`](https://github.com/HugoRCD/evlog/commit/453a5483d1a7b2db7979edbc306cd9b9584e9f40) Thanks [@benhid](https://github.com/benhid)! - fix(parseError): respect `.status` / `.statusCode` on Error instances instead of hardcoding 500

  Frameworks like NestJS attach HTTP status directly on Error subclasses (e.g. `BadRequestException` has `.status = 400`). Previously, `parseError()` ignored these properties and always returned 500 for any `Error` instance without a `data` property. Now uses `extractErrorStatus()` to extract the correct status.

- [#219](https://github.com/HugoRCD/evlog/pull/219) [`79f811d`](https://github.com/HugoRCD/evlog/commit/79f811dab02717470ed5f178b5c944a395dc4025) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Improve TanStack Start documentation with route filtering, pipeline (batching & retry), tail sampling sections, Vite plugin callout, and TanStack Router vs TanStack Start disambiguation

## 2.8.0

### Minor Changes

- [#196](https://github.com/HugoRCD/evlog/pull/196) [`abda28c`](https://github.com/HugoRCD/evlog/commit/abda28cc00b6276a59c2cf9dcfca295f4d7b878c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/ai` integration for AI SDK v6+ observability.
  - `createAILogger(log)` returns an `AILogger` with `wrap()` and `captureEmbed()`
  - Model middleware captures token usage, tool calls, finish reason, and streaming metrics
  - Supports `generateText`, `streamText`, `generateObject`, `streamObject`, and `ToolLoopAgent`
  - Accumulates data across multi-step agent runs (steps, models, tokens)
  - String model IDs resolved via `gateway()` with full autocompletion
  - Gateway provider parsing extracts actual provider and model name
  - Streaming metrics: `msToFirstChunk`, `msToFinish`, `tokensPerSecond`
  - Cache tokens (`cacheReadTokens`, `cacheWriteTokens`) and reasoning tokens tracked
  - Error capture from failed model calls and stream error chunks
  - `captureEmbed()` for embedding calls (`embed`, `embedMany`)
  - `ai` is an optional peer dependency

- [#189](https://github.com/HugoRCD/evlog/pull/189) [`d92fb46`](https://github.com/HugoRCD/evlog/commit/d92fb46b2d272dca0de73a0ffedda746304f57b6) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `evlog/vite` plugin for build-time DX enhancements in any Vite-based framework.
  - Zero-config auto-initialization via Vite `define` (no `initLogger()` needed)
  - Build-time `log.debug()` stripping in production builds (default)
  - Source location injection (`__source: 'file:line'`) for object-form log calls
  - Opt-in auto-imports for `log`, `createEvlogError`, `parseError`
  - Client-side logger injection via `transformIndexHtml`
  - New `evlog/client` public entrypoint
  - Nuxt module gains `strip` and `sourceLocation` options (no breaking changes)

### Patch Changes

- [#197](https://github.com/HugoRCD/evlog/pull/197) [`3601d30`](https://github.com/HugoRCD/evlog/commit/3601d303c122509a8f665f20e8275248e6e6e7f5) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add retry with exponential backoff to all HTTP drain adapters and improve timeout error messages.
  - Transient failures (timeouts, network errors, 5xx) are retried up to 2 times with exponential backoff (200ms, 400ms)
  - `AbortError` timeout errors now display a clear message: `"Axiom request timed out after 5000ms"` instead of the cryptic `"DOMException [AbortError]: This operation was aborted"`
  - New `retries` option on all adapter configs (Axiom, OTLP, Sentry, PostHog, Better Stack)
  - 4xx client errors are never retried

## 2.7.0

### Minor Changes

- [#175](https://github.com/HugoRCD/evlog/pull/175) [`aa18840`](https://github.com/HugoRCD/evlog/commit/aa18840459b4adced2747f70ebe0fed394348195) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add file system drain adapter (`evlog/fs`) to write wide events as NDJSON files to the local file system with date-based rotation, size-based rotation, automatic cleanup, and `.gitignore` generation

- [#174](https://github.com/HugoRCD/evlog/pull/174) [`a77a69a`](https://github.com/HugoRCD/evlog/commit/a77a69a11caf350e190d0e9eae743c904a86cf4c) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add `silent` option to suppress console output while still passing events to drains, fix drain pipeline to prevent double-draining in framework integrations, and add central configuration reference page to docs

### Patch Changes

- [#178](https://github.com/HugoRCD/evlog/pull/178) [`2b26ed2`](https://github.com/HugoRCD/evlog/commit/2b26ed2682cd98b21a5a64a44e6f3337018bae3c) Thanks [@ruisaraiva19](https://github.com/ruisaraiva19)! - Use request `originalUrl` for correct path extraction in NestJS and Express integrations (`evlog/nestjs`, `evlog/express`)

- [#172](https://github.com/HugoRCD/evlog/pull/172) [`d87d1e0`](https://github.com/HugoRCD/evlog/commit/d87d1e03ae47b913338f6d73bd7ed874316e749b) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Remove `@sveltejs/kit` optional peer dependency that caused `ERESOLVE` failures in non-SvelteKit projects (e.g. Nuxt 4) due to transitive `vite@^8.0.0` requirement

## 2.6.0

### Minor Changes

- [#169](https://github.com/HugoRCD/evlog/pull/169) [`e38787f`](https://github.com/HugoRCD/evlog/commit/e38787f08ea63bbff4ba2fea10945b2f9af94ef5) Thanks [@OskarLebuda](https://github.com/OskarLebuda)! - Add `evlog/toolkit` entrypoint exposing building blocks for custom framework integrations (`createMiddlewareLogger`, `extractSafeHeaders`, `createLoggerStorage`, `extractErrorStatus`)

### Patch Changes

- [#164](https://github.com/HugoRCD/evlog/pull/164) [`d84b032`](https://github.com/HugoRCD/evlog/commit/d84b03277d20cce649e4711db2e6bedbafd3f0f4) Thanks [@oritwoen](https://github.com/oritwoen)! - Fix browser DevTools pretty printing to use CSS `%c` formatting instead of ANSI escape codes (fixes Firefox rendering), share CSS color constants between standalone and client loggers, and escape `%` in dynamic values to prevent format string injection

- [#166](https://github.com/HugoRCD/evlog/pull/166) [`5f45b3f`](https://github.com/HugoRCD/evlog/commit/5f45b3ff01d2f73dbd92de14e384608541002bd3) Thanks [@schplitt](https://github.com/schplitt)! - Fix Nitro v3 error handler registration and update to Nitro v3 beta

## 2.5.0

### Minor Changes

- [`d7b06fa`](https://github.com/HugoRCD/evlog/commit/d7b06faba5704aa97fe1b9a46628be974a1b8a37) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add default condition to subpath exports for CJS compatibility and fix OTLP batch grouping by resource identity

## 2.4.1

### Patch Changes

- [`8ade245`](https://github.com/HugoRCD/evlog/commit/8ade2455ecc8f8da37e71fe19b7302dfb1563d69) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Restore useLogger() JSDoc for IntelliSense and remove unused RequestLogger import from Fastify adapter

## 2.4.0

### Minor Changes

- [#141](https://github.com/HugoRCD/evlog/pull/141) [`91f8ceb`](https://github.com/HugoRCD/evlog/commit/91f8cebe3d00efcd1b9fc8795b2b272a17b8258d) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add NestJS integration (`evlog/nestjs`) with Express-compatible middleware, `useLogger()` via AsyncLocalStorage, and full pipeline support (drain, enrich, keep)

- [#142](https://github.com/HugoRCD/evlog/pull/142) [`866b286`](https://github.com/HugoRCD/evlog/commit/866b28687cd9cae2dfe347c5831a3c62648906ef) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add SvelteKit integration (`evlog/sveltekit`) with handle hook, error handler, `useLogger()`, and `createEvlogHooks()` for automatic wide-event logging, drain, enrich, and tail sampling support

## 2.3.0

### Minor Changes

- [#135](https://github.com/HugoRCD/evlog/pull/135) [`e3e53a2`](https://github.com/HugoRCD/evlog/commit/e3e53a2dac958e0ede9dffb70623f90ff800c0bc) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add Elysia plugin integration (`evlog/elysia`) with automatic wide-event logging, drain, enrich, and tail sampling support

## 2.2.0

### Minor Changes

- [#134](https://github.com/HugoRCD/evlog/pull/134) [`2f92513`](https://github.com/HugoRCD/evlog/commit/2f9251346384eef42cc209919ae367aee6054845) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add Express middleware integration (`evlog/express`) with automatic wide-event logging, drain, enrich, and tail sampling support

- [#132](https://github.com/HugoRCD/evlog/pull/132) [`e8d68ac`](https://github.com/HugoRCD/evlog/commit/e8d68acf7e6ef44ad4ee44aff2decc4a4885d73f) Thanks [@HugoRCD](https://github.com/HugoRCD)! - Add Hono middleware integration (`evlog/hono`) for automatic wide-event logging in Hono applications, with support for `drain`, `enrich`, and `keep` callbacks

## 2.1.0

### Minor Changes

- [`f6cba9b`](https://github.com/HugoRCD/evlog/commit/f6cba9b39a84e88ae44eef8ea167e6baa3a43e51) Thanks [@HugoRCD](https://github.com/HugoRCD)! - bump version
