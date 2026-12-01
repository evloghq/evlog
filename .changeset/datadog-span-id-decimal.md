---
"evlog": patch
---

The Datadog drain now writes `dd.span_id` as the decimal 64-bit value of a W3C span id, the form Datadog correlates logs on. Before, the 16-character hex span id was sent as is, so a log carrying a span id did not link to its trace. `dd.trace_id` is unchanged.
