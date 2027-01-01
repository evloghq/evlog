---
"evlog": minor
---

Reuse the request ID from `hono/request-id` in `evlog/hono`. When `app.use(requestId())` runs before `app.use(evlog())`, `event.requestId` and the drain's `request.requestId` now match the `x-request-id` header sent to the client, including when Hono generates the ID or rejects the incoming one. Any middleware that sets `c.set('requestId', id)` before `evlog()` works the same way. Without one, evlog still uses the incoming `x-request-id` header, then a UUID.
