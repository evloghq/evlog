---
"evlog": minor
---

`evlog/toolkit` now exports `getRedactConfig()`, the redaction policy `initLogger()` resolved, together with `redactEvent()` and `resolveRedactConfig()`. An integration that captures values before setting them, such as a tool's arguments it truncates, redacts them with the app's rules. `getRedactConfig()` returns only the global policy, and `undefined` when `initLogger()` has redaction off. A `redact` option given to one middleware, such as Hono's `evlog({ redact })`, is not included. Guard it: `const config = getRedactConfig()`, then `config ? redactEvent(fields, config) : fields`.
