---
"evlog": patch
---

The Datadog drain now sets the root `error.kind`, `error.message` and `error.stack` attributes on `error` and `fatal` events, from the wide event's `error.name`, `error.message` and `error.stack`. Datadog's Error Tracking for Logs only reads these root attributes, so error logs from evlog now show up there. The nested `evlog.error` copy is unchanged, and logs at other levels get no root `error`. `resolveDatadogError(event)` is exported from `evlog/datadog` for custom drains.
