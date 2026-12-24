---
"@evlog/cli": patch
---

`evlog init` stops before writing anything in an app when the evlog installed there does not export a drain you picked, such as `evlog/loglane` on evlog 2.41.0. It exits 1 with `cli.INIT_DRAIN_NOT_IN_EVLOG` and asks you to update evlog first. Before, it wrote an import that could not be resolved.
