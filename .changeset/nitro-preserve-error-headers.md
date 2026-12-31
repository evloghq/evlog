---
"evlog": patch
---

Preserves headers from thrown `HTTPError` instances (such as `Retry-After`) and `event.res.errHeaders` (such as CORS and `Server-Timing`) in the Nitro v3 error handler, and copies headers attached directly to a handled `H3Error` in the Nitro v2 error handler. Both handlers strip stale `Content-Length` and `Content-Encoding` headers and keep `Content-Type: application/json`.
