---
"@evlog/eve": patch
---

On Vercel, Netlify, and AWS Lambda, a turn's event now leaves a batched drain the host app owns before `turn.settled` returns. Before, an agent whose app initialised evlog with a pipeline drain, and whose mount passed none, left the event in the batch for `batch.intervalMs` with nothing keeping the function up, so a frozen or recycled instance lost it. Long-lived servers keep batching on the drain's own interval. The `evlog` peer range is now `^3.0.0-beta.7`, the first release whose `evlog/toolkit` exports `deliverPendingDrains` and `detectServerlessPlatform`. Upgrade evlog with `pnpm add evlog@beta`.
