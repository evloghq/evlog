---
"@evlog/signals": patch
---

`defineSignal()` rejects `keep: 0` without a `when` predicate. Set `when` to select which events the signal can evaluate before sampling and redaction.
