---
"@evlog/cli": minor
---

`evlog map` scans Elysia apps. It reads routes registered with `app.get()`, `app.post()` and the other verb methods, route options after the handler included, and `app.route('METHOD', '/path', handler)`. A handler counts as instrumented when it uses `log` from the route context or `useLogger()` from `evlog/elysia`. A `prefix` on `new Elysia()` and `.group()` are not resolved, and `evlog init` does not wire Elysia yet.
