---
"evlog": minor
---

`evlog/toolkit` exports `deliverPendingDrains` and `detectServerlessPlatform`, so an integration outside evlog can send what its pipelines hold before a serverless runtime freezes. `detectServerlessPlatform()` returns `'Vercel'`, `'Netlify'`, `'AWS Lambda'` or `'Cloudflare Workers'`, and `undefined` on a long-lived server. On those platforms, `deliverPendingDrains()` sends the events every pipeline holds now and resolves once they are delivered or dropped. Elsewhere it waits for them on the pipelines' own interval, so call it only on serverless when nothing else keeps the request open:

```ts
import { deliverPendingDrains, detectServerlessPlatform } from 'evlog/toolkit'

if (detectServerlessPlatform()) await deliverPendingDrains()
```
