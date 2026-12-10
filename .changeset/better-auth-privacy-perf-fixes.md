---
"evlog": minor
---

Adds privacy-first identification, performance fast-paths, Better Auth plugin awareness, and Nitro v3 support to `evlog/better-auth`.

- `minimal: true` emits only `userId` (omitting `user` and `session`), rejects email-shaped user IDs, and skips Better Auth anonymous users (`user.isAnonymous === true`). Use `skipAnonymous` on its own to skip anonymous sessions while keeping full user fields.
- `skipWithoutCredentials` skips `auth.api.getSession()` when a request has no `cookie` or `authorization` header (or pass custom header names such as `['cookie', 'x-api-key']`).
- `skipIfIdentified` (default `true`) skips session resolution when `userId` is already set on the logger by another auth layer.
- `identifyUser` and `createAuthMiddleware` surface `session.impersonatedBy` (admin plugin, also written to `auth.impersonatedBy` in minimal mode), `session.activeOrganizationId`, and `session.activeTeamId` (organization plugin), and infer exact session types from your `auth` instance in `extend` and `onIdentify`.
- Fixes `exclude`/`include` route matching on paths with query strings or full URLs, and adds Nitro v3 (`HTTPEvent`) support to `createAuthIdentifier`.
