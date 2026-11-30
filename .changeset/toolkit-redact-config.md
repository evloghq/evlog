---
"evlog": minor
---

`evlog/toolkit` now exports `getRedactConfig()`, the redaction policy `initLogger()` resolved, together with `redactEvent()` and `resolveRedactConfig()`. An integration that captures values before setting them, such as a tool's arguments it truncates, redacts them with the app's rules: `redactEvent(fields, getRedactConfig())`.
