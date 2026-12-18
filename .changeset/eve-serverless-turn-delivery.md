---
"evlog": patch
---

`evlog/eve` now sends a turn's wide event before the turn moves on when the agent runs on a serverless platform (Vercel, Netlify, AWS Lambda, Cloudflare Workers). Before, a batched drain held the event for `batch.intervalMs` with nothing keeping the function alive, so a frozen or recycled instance could lose it, and evlog warned that events waited longer than `batch.intervalMs`. Session events sent on `session.ended` get the same delivery. Long-running servers keep batching on the drain's own interval.
