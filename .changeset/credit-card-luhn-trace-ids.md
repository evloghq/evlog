---
"evlog": patch
---

The `creditCard` redaction built-in no longer masks 16-digit numbers that fail the Luhn checksum, such as order numbers, timestamps and ids. It also leaves trace-correlation fields (`traceId`, `spanId`, `parentSpanId`, `trace_id`, `span_id`, `parent_span_id`, `traceparent`) alone when their value has a trace-id format, so an OpenTelemetry span id made only of digits (about 1 in 1,844) is no longer masked to `****5899`. Explicit `paths` and custom `patterns` still apply to those fields.
