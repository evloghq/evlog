---
"evlog": minor
"@evlog/cli": minor
---

Adds the `evlog/polylane` drain adapter (`createPolylaneDrain`, `sendToPolylane`, `sendBatchToPolylane`, `toPolylaneEvent`, `resolvePolylaneUrl`) to send wide events to Polylane Telemetry (`https://events.polylane.com/v1/<dataset>`). Set `POLYLANE_TELEMETRY_TOKEN` (and optionally `POLYLANE_DATASET`, `POLYLANE_SERVICE`, or `POLYLANE_ENDPOINT`) to start draining.

The adapter converts `duration` to numeric milliseconds, mirrors `status` to `statusCode`, and synthesizes a headline `message` when none is set while keeping `requestId`, `traceId`, `spanId`, structured errors, and all wide-event attributes intact.

`evlog init` also adds `polylane` as a production destination (`--prod-drain polylane`).
