---
"evlog": patch
---

A route glob ending in `/**` now also matches its base path: `/mcp/**` matches `/mcp` and `/mcp/` as well as every path below them, and still not `/mcpx`. This applies to `routes`, `include`, `exclude`, `sampling.keep` path conditions and the Better Auth `include`/`exclude`. A request to `/mcp` under `routes: { '/mcp/**': { service: 'mcp' } }` now gets the `mcp` service instead of the default, and an `exclude` such as `/api/_content/**` now skips `/api/_content` too.
