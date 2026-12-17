---
"@evlog/cli": minor
---

`evlog init` wires SvelteKit apps: it writes `src/hooks.server.ts`, or splices into the one you have where it can and prints the code to paste where it cannot, so evlog's `handle` runs first and its `handleError` records errors before yours runs and leaves the response to yours, both built from `evlog.config.ts`, types `event.locals.log` in `src/app.d.ts`, and offers the `vite` extra. The SvelteKit `evlog.config.ts` picks the local drain with `import.meta.env.DEV`, which type-checks without Node types and stays out of the production build, and a JavaScript project gets `src/hooks.server.js`.
