---
"evlog": minor
"@evlog/cli": minor
---

Adds the `evlog/loglane` drain adapter (`createLoglaneDrain`, `sendToLoglane`, `sendBatchToLoglane`, `toLoglaneEvent`, `resolveLoglaneUrl`) to send wide events to [Loglane](https://loglane.dev), on Loglane Cloud or your own Cloudflare account. Set `LOGLANE_INGEST_TOKEN`, and `LOGLANE_INGEST_URL=https://events.<domain>` when you self-host. `evlog init` offers it as `--prod-drain loglane`.

It replaces `evlog/polylane`, which is removed along with `--prod-drain polylane`. To move, import `createLoglaneDrain` from `evlog/loglane` instead of `createPolylaneDrain` from `evlog/polylane`, and replace `POLYLANE_TELEMETRY_TOKEN` with a Loglane ingest token in `LOGLANE_INGEST_TOKEN`.
