---
"evlog": patch
---

`evlog/eve` no longer loses part of a turn that runs in several processes. On serverless, eve can run each step of a turn in a different function invocation, and tool calls, token usage and `useLogger()` fields from the other invocations were missing from the wide event, or the turn emitted no event at all. The hook now saves the turn's record with the eve session, so the turn emits one complete event wherever it ends.
