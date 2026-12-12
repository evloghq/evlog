---
"evlog": patch
"@evlog/cli": patch
---

- Restores `include`/`exclude` filtering (preserving `log.audit()` on filtered handlers), `routes` service overrides (`getServiceForPath`), and plugin `onRequestStart`/`onRequestFinish` lifecycle hooks for `evlog/next` handlers called without a `Request`.
- Clarifies in `evlog agents` guidance that standalone Cloudflare Workers deferred loggers must record errors with `log.error(error)` and call `log.emit()` in `finally`.
