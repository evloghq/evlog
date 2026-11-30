---
"evlog": minor
---

Adds `getLogger(event)`, which returns the request logger attached to a Nitro, Nuxt or h3 event, or `undefined` when evlog is not installed, where `useLogger(event)` throws. Import it from `evlog`, `evlog/nitro` or `evlog/nitro/v3`. Libraries use it to enrich the request's wide event when one exists and fall back to their own logger otherwise.
