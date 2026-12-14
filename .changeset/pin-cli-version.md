---
"evlog": patch
---

The `evlog` command now fetches the `@evlog/cli` version released with your `evlog` version when the CLI is not installed, instead of whatever is latest. The fetch runs outside your lockfile, so a new CLI release no longer reaches projects pinned to an older `evlog`.
