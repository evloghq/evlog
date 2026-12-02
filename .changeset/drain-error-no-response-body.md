---
"evlog": patch
---

HTTP drains no longer put the backend's response body in a delivery error. Some backends echo the credential they rejected, such as the OpenTelemetry Collector's `bearertokenauth` answering a wrong token with `401 ... Bearer <token>`, so the token was printed with the `[evlog/<name>] Failed to send events` error. Errors now read `OTLP API error: 401 Unauthorized`, with the status and status text only. To read the body while debugging, set `EVLOG_DRAIN_ERROR_BODY=1` in `process.env` (runtimes without `process`, such as browsers, always leave it out): every HTTP drain then appends its first 200 characters to the error, as before.
