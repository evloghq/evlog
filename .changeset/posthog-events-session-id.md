---
"evlog": patch
---

In `mode: 'events'`, the PostHog drain now sends the session id as the `$session_id` property, so the event links to its session replay. The `sessionId` property is still sent as before.
