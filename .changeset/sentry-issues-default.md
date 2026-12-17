---
"evlog": major
---

The Sentry drain opens issues by default: `issues` defaults to `true`, so every `error` or `fatal` wide event without a 4xx status also opens a Sentry issue with its stack and the event's trace.

When another Sentry SDK such as `@sentry/node` is loaded (`globalThis.__SENTRY__` is set) and `issues` is unset, the drain sends no issues, so an error is not reported twice, and logs one line per process saying so. `issues: true` sends them anyway.

To keep the 2.x output:

```ts
createSentryDrain({ issues: false })
```
