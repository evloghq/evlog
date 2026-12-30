---
"@evlog/cli": minor
---

`evlog map` now scans SvelteKit apps: `+server` handlers, `load` functions, form actions, remote functions, pages and `hooks.server`, crediting handlers that log through `event.locals.log` or `useLogger()`.
