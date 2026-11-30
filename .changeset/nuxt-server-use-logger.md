---
"evlog": patch
---

`useLogger(event)` now accepts the event a Nuxt `nuxt/server` handler (`defineHandler`) receives. It only reads `event.context`, but its type asked for an h3 event's `method` and `path`, so those handlers had to cast.
