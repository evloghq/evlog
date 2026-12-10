---
"evlog": minor
---

`createAuthMiddleware` and `createAuthIdentifier` from `evlog/better-auth` now accept a function that returns the Better Auth instance, or a promise of it, for apps that create Better Auth lazily. The function is called on the first request that needs a session and its result is reused; if it rejects, the next request calls it again.

```ts
// server/middleware/auth-identify.ts, where useAuth() returns Promise<Auth>
const identify = createAuthMiddleware(useAuth, { include: ['/api/**'] })

export default defineEventHandler(async (event) => {
  if (!event.context.log) return
  await identify(event.context.log, event.headers, event.path)
})
```

`createAuthIdentifier` also accepts an H3 v1 `H3Event` without a cast. Its event `context` was typed `{ log?: RequestLogger }`, so a `H3EventContext` without evlog's augmentation failed with TS2345 ("has no properties in common").
