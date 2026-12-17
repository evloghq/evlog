---
"evlog": patch
---

`evlog/elysia` supports Elysia 2. The plugin passes hook scopes the way the installed major expects, so Elysia 2 no longer prints the `{ as: scope }` deprecation warning, and `log` stays typed in route handlers on both majors. The `elysia` peer range now accepts Elysia 2 prereleases, so installing next to `elysia@2.0.0-rc.x` no longer fails with a peer conflict.
