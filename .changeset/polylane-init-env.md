---
"@evlog/cli": patch
---

Stop warning about a missing `POLYLANE_DATASET` during `evlog init --prod-drain polylane` when `POLYLANE_TELEMETRY_TOKEN` is already set. `createPolylaneDrain()` defaults the dataset to `evlog`, so only the telemetry token is required.
