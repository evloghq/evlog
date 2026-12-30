---
"evlog": minor
---

Add `child()` and `withTag()` to the `evlog` entry point, under the names pino and consola use. `child(bindings)` is `createLogger(bindings)`: the bindings start one wide event that accumulates until `emit()`. `withTag(tag)` returns the simple `log` API with the tag bound, so `consola.withTag('checkout')` becomes `withTag('checkout')` and `withTag('checkout').info('cart loaded with %d items', 3)` prints under `[checkout]`.
