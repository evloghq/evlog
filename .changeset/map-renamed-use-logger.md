---
"@evlog/cli": patch
---

`evlog map` now credits `log.set()` when `useLogger` reaches the handler under another name: `export const getRequestLogger = useLogger`, `export { useLogger as getRequestLogger }`, `useLogger: getRequestLogger` in the `createEvlog()` destructuring, or `import { useLogger as getRequestLogger }` in the route. The `context` check used to fail these routes with `no log.set() context accumulation`.
