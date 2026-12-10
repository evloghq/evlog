---
"evlog": major
---

`evlog/better-auth` defaults to privacy-first ID-only identification (`minimal: true`) and skips session lookups when no credential header is present (`skipWithoutCredentials: true`):

- `identifyUser`, `createAuthMiddleware`, and `createAuthIdentifier` emit only `userId` by default (plus `auth.impersonatedBy` during admin impersonation), omit `user` unless `fields` is passed and `session` unless `session: true`, reject email-shaped IDs, and default `skipAnonymous` to `true`.
- `createAuthMiddleware` and `createAuthIdentifier` skip calling `auth.api.getSession()` when neither `cookie` nor `authorization` is present with a non-empty value, recording `auth: { resolvedIn: 0, identified: false }` and invoking `onAnonymous`.

To keep the 2.x behavior:

```ts
createAuthMiddleware(auth, {
  minimal: false,
  skipWithoutCredentials: false,
})
```
