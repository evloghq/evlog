---
"evlog": patch
---

`signed()` now serializes events with `JSON.stringify` semantics (dropping `undefined` object keys, converting `undefined` array elements to `null`, applying `toJSON`, and sorting keys), so an untouched audit event signed in memory produces the same HMAC signature or hash-chain digest after a JSON round-trip through `createFsDrain()` or another JSON drain.

Before, optional audit fields such as `changes`, `causationId`, `correlationId`, and `prevHash` on the first hash-chain event were signed as `undefined` keys, which JSON serialization dropped on write, causing recomputed signatures and hashes on read-back rows to mismatch. Audit `idempotencyKey` derivation is unchanged.
