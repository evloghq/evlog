---
"evlog": patch
---

Nitro 2 and 3 honor `redact: false` in production. Omit it to keep production redaction on.

Nuxt and Nitro preserve drain settings in `runtimeConfig`. For example, `runtimeConfig.evlog.fs.maxFiles` now limits how many files you keep even when you pass `dir` directly or set `EVLOG_FS_DIR`.
