---
"evlog": patch
---

Speeds up the scan for secret URL parameters on long strings. Custom `redact.patterns` from the Nitro and Nuxt module options apply when the logger starts from the bundled config, and a second copy of evlog no longer replaces the configuration the Nitro plugin applied. `redact: false` in the module options turns redaction off in production, as it does with `initLogger`.
