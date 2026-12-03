---
"@evlog/cli": minor
---

`evlog init` wires SvelteKit apps: it writes `src/hooks.server.ts`, or splices into the one you have, so evlog's `handle` runs first and its `handleError` records errors before your own runs, both built from `evlog.config.ts`, types `event.locals.log` in `src/app.d.ts`, and offers the `vite` extra.
