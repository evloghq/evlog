---
"evlog": minor
---

The Sentry drain now warns once per process, in development, when `issues` or `metrics` is unset: both default to `true` in evlog 3, and `metrics: true` sends `durationMs` only. Set them explicitly to silence it: `createSentryDrain({ issues: false, metrics: false })` keeps today's output. `metrics` now also accepts `false`. See [the migration guide](https://www.evlog.dev/reference/migrate-v3#sentry-issues-and-metrics-on-by-default).
