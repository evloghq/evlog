---
"evlog": minor
"@evlog/cli": patch
---

`include` and `exclude` now add up across config layers instead of being replaced, like `redact.paths`, `redact.patterns` and `sampling.keep`. A Nitro or Nuxt module that passes `exclude: ['/health']` to evlog keeps the routes `evlog.config.ts` already excludes, and a config that extends a preset keeps the preset's routes. A config that relied on its `include` list replacing the preset's now logs the routes of both. `evlog config` credits each route to the file that adds it.
