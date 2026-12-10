---
"@evlog/cli": patch
---

Stop warning about a missing `POLYLANE_DATASET` during `evlog init --prod-drain polylane` when `POLYLANE_TELEMETRY_TOKEN` is already set. `createPolylaneDrain()` defaults the dataset to `evlog`, so setting `POLYLANE_TELEMETRY_TOKEN` (or `POLYLANE_API_KEY`) is sufficient.
