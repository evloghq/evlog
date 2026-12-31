---
"evlog": patch
---

Preserves headers from thrown `HTTPError` instances (such as `Retry-After`) and `event.res.errHeaders` (such as CORS and `Server-Timing`) in the Nitro v3 error handler, and copies handled error headers in the Nitro v2 error handler while keeping `Content-Type: application/json`.
