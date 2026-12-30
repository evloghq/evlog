---
"@evlog/eve": patch
---

Fields, messages and audits a tool records with `useLogger()` reach the turn again under `eve dev` and `eve eval` on eve 1.7.0 and later. Those versions load the tool's import of `@evlog/eve/logger` outside the extension, so the calls went to a separate state and were dropped without an error.
