---
"evlog": minor
---

Adds `getLogger(event?)`, which returns the request logger of a Nitro or Nuxt request, or `undefined` where `useLogger()` throws: evlog is not installed, or, without `event`, Nitro's async context holds no request. Import it from `evlog`, `evlog/nitro` or `evlog/nitro/v2`. Libraries use it to enrich the request's wide event when one exists and fall back to their own logger otherwise.
