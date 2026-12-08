---
"evlog": patch
---

The Datadog drain now keeps each log under Datadog's 1 MB per-log limit. Above that limit Datadog truncates or drops the log and still answers `2xx`, so a large wide event could disappear without an error. A log above 1 MB is now sent without its largest wide-event fields, which are named in `evlogDroppedFields` on the log, and the drain warns in the console.
