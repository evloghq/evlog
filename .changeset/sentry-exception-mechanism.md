---
"evlog": patch
---

Sentry error events sent with `issues: true` now carry `mechanism: { type: 'generic', handled: true }` on the exception, the default the Sentry SDK sets for `captureException`. Issues from evlog now show as handled in Sentry instead of having no handled flag. Grouping does not change.
