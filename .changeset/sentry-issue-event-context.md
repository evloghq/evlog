---
"evlog": minor
---

Sentry issues opened with `issues: true` now carry the wide event's fields in an `evlog` context: the error's `data`, `why`, `fix` and `cause`, and the request, user and business fields you set. Before, an issue showed only the error's name and message, and the rest was on the log. Fields the issue already carries elsewhere (timestamp, level, service, environment, version, trace and span ids, and `error.stack`) are left out, and `type` shows as `eventType`, or as `evlogType` when the event already has an `eventType` field (`_evlogType` when it has both, and so on). An `error` with its own `toJSON` shows what that method returns, as in the log.
