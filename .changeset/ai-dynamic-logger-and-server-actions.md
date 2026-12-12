---
"evlog": minor
"@evlog/cli": patch
---

Adds dynamic logger resolution to `evlog/ai`, cleans up Next.js Server Action events, and addresses follow-up fixes from PR #1348:

- `createAILogger`, `createAIMiddleware`, and `createEvlogIntegration` now accept a resolver function (`() => RequestLogger | undefined`) in addition to a fixed `RequestLogger`. Module-level singleton models and agents can pass `() => useLogger()` and each concurrent request receives an isolated AI accumulator keyed by its active logger.
- `evlog/next` `withEvlog(handler, { operation, source })` now emits clean Server Action wide events (`source: 'server-action'`, optional `operation` inferred from the handler name or option) without phantom HTTP `method: 'UNKNOWN'`, `path: '/'`, or `status: 200` fields.
- Preserves `set.status` overrides in `evlog/elysia` when a handler returns a status-200 `Response`, restores verified peer floors for `@tanstack/start-client-core` (`^1.170.39`), `nitropack` (`^2.13.6`), and `react-router` (`>=7.9.0`), and tightens the `evlog agents` block for Workers and `evlog doctor`.
