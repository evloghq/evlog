---
"evlog": patch
---

Fixes a type error in the Nitro v3 plugin's streamed-response path, where the response hook's event was typed as `HTTPEvent` instead of h3's `H3Event`. No runtime change: a streamed response still emits once, when its body ends.
