---
"evlog": minor
---

Add `routeField` to the Sentry drain, so errors without a stack group per route instead of per requested path. Set the route template your framework matched on the wide event and name the field: with `createSentryDrain({ issues: true, routeField: 'route' })`, a 500 on `/users/1` and one on `/users/2` open one `GET /users/:id` issue. Logs, metrics and the issue's `evlog` context keep the requested `path`. Without the option nothing changes.
