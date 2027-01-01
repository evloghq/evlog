---
"evlog": patch
---

The PostHog drain treats a `userId` or `sessionId` that is only spaces as missing. In `mode: 'events'` the event then falls back to the service name and is sent as anonymous. PostHog rejects a whole `/batch/` request when one of its events has a blank `distinct_id`, so a single blank user id could cost every event in that request.
