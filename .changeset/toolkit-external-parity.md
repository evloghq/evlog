---
"evlog": minor
---

Exports the remaining internal building blocks so external framework integrations and drain adapters have full parity with built-in ones:

- `evlog/toolkit` now exports `flushPendingDrains`, `bindNodeResponseLifecycle`, `chunkSerialized`, `utf8ByteLength`, `toTraceContextId`, `TRACE_ID_PATTERN`, and `SPAN_ID_PATTERN`.
- `evlog/toolkit/storage` now exports `createSharedEnterWithStorage`, `bindAsyncLocalStorage`, `clearAsyncLocalStorage`, `patchAsyncLocalStorageEnterWith`, `supportsAsyncLocalStorageEnterWith`, and the `AsyncLocalStorageLike` type for split-hook frameworks that bind with `enterWith()`.
- `finish({ error })` in `createMiddlewareLogger()` now accepts `unknown` and records falsy thrown values (`0`, `''`, `null`, `false`, `undefined`) as errors while keeping structured fields on thrown objects.
- `compactStackForStorage()` and `parseStackFrames()` now ignore non-string `stack` values instead of throwing a `TypeError` in development mode.
