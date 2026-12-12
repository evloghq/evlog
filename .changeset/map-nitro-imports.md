---
"@evlog/cli": patch
---

`evlog map` requires explicit evlog imports in standalone Nitro and checks `why` and `fix` on `createEvlogError()` calls. Nuxt still supports auto-imports. The rule set moves to version 4. Run `evlog map` on your unchanged base branch to regenerate an older baseline before comparing changes.
