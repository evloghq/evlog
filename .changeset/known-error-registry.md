---
"@evlog/signals": minor
---

`knownError()` called without an argument offers every error catalog and `defineError` factory registered when it runs, including those defined by libraries. Passing catalogs explicitly works as before. It needs evlog `3.0.0-beta.6` or later.
