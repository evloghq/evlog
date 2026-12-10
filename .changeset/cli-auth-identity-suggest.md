---
"@evlog/cli": patch
---

Fixes the `auth-identity` suggestion in `evlog map` so it prints valid framework-specific Better Auth wiring instead of `defineNitroPlugin(createAuthMiddleware(auth))`.
