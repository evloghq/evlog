---
"evlog": minor
"@evlog/cli": minor
---

Add the `evlog/polylane` drain adapter for sending wide events directly to [Polylane Telemetry](https://polylane.com/) (`POST https://events.polylane.com/v1/<dataset>`), and register `polylane` as a `--prod-drain` destination in `evlog init`.

Set `POLYLANE_TELEMETRY_TOKEN` (and optionally `POLYLANE_DATASET`, which defaults to `evlog`) and pass `createPolylaneDrain()` to your drain setup:

```ts
import { defineEvlog } from 'evlog'
import { createPolylaneDrain } from 'evlog/polylane'

export default defineEvlog({
  service: 'my-app',
  drain: createPolylaneDrain(),
})
```
