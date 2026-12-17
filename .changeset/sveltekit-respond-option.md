---
"evlog": minor
---

`evlog/sveltekit`: `evlog()` and `createEvlogHooks()` take a `respond` option. With `respond: false`, an `EvlogError` is still recorded on the wide event with its own status, but Kit builds the response, so the message your own `handleError` returns reaches the client and a page navigation gets the error page instead of JSON. The default, `true`, keeps answering an `EvlogError` with structured JSON and the error's status.
