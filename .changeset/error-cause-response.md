---
"evlog": patch
---

Stop sending the `cause` of an `EvlogError` to the client. `EvlogError.toJSON()` included the name and message of `cause`, so `withEvlog` in Next.js, `evlogErrorHandler` in Nitro v3 and any handler that answers with the error itself, such as `res.json(error)`, could show a visitor an internal message like a database address. `toJSON()` now leaves `cause` out, as it already did with `internal`. Wide events still record it, and `error.cause` is unchanged on the server.
