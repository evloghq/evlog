---
"evlog": minor
---

Exports `getLogger()` across all ALS-backed framework integrations, elevates returned 5xx wide events to `level: 'error'`, and hardens streaming response detection:

- `evlog/next` (both the barrel and `createEvlog()`), `evlog/hono`, `evlog/express`, `evlog/fastify`, `evlog/elysia`, `evlog/nestjs`, `evlog/sveltekit`, `evlog/react-router`, and `evlog/orpc` now export `getLogger()`, matching Nitro/Nuxt's non-throwing `getLogger(event)` convention and avoiding React `rules-of-hooks` warnings in plain helpers.
- Returned HTTP `5xx` responses (status >= 500) now automatically emit at `level: 'error'` across all HTTP framework integrations and Nitro v2/v3 plugins unless the handler explicitly called `log.setLevel()`. Because `error` events survive `log.discard()`, returned `5xx` responses are now retained even when `log.discard()` was called (unless downgraded with `log.setLevel()`). Returned `4xx` responses remain at `info` unless an error or warning was recorded.
- `shouldDeferEmitForResponse()` no longer wraps responses solely because of `transfer-encoding: chunked` (such as proxied or SPA HTML responses) or when `content-encoding` is set, and `bindStreamingResponseLifecycle()` strips the hop-by-hop `transfer-encoding` header from the wrapped response.
