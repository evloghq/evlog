---
"@evlog/cli": patch
---

`evlog init` works on plain JavaScript apps built with Hono, Express or Fastify. It writes `evlog.config.js` and `evlog.js` (`.mjs` without `"type": "module"`) with imports Node can load, where it used to write TypeScript files that stopped `node server.js` with `ERR_MODULE_NOT_FOUND`. The registration step names your real app file instead of always `src/index.ts`, and uses `require` when your app does.
