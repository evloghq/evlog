---
"evlog": patch
---

Fix `createDrainPipeline` losing events on Cloudflare Workers when requests overlap a send. One request could start sending events that belonged to later requests, and Workers cancelled that send when the first request ended. The pipeline then stopped delivering without reporting a drop. Each request now sends the buffered events itself when it ends, so overlapping requests make one drain call each instead of sharing a batch.
