---
"evlog": patch
---

Keep fs drain files under `maxSizePerFile`. The size check ran before the append, so a file could overshoot the limit by up to one batch. The drain now rotates to the next suffixed file when the batch would push the current file past the limit. Only a single batch larger than the limit, written to an empty file, still exceeds it.
