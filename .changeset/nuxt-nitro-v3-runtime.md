---
"evlog": patch
---

The Nuxt module no longer imports `nitropack/runtime` or h3 v1 on Nitro v3. On Nuxt 5 it registers Nitro v3 versions of its client ingest route, stream discovery route and browser-config plugin, so apps no longer need `nitroLegacy: true` for evlog.
