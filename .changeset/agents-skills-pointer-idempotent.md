---
"@evlog/cli": patch
---

`evlog init` and `evlog agents` no longer rewrite `AGENTS.md` on every run when the skills install fails. The evlog block now names the `review-logging-patterns` skill only once the skills are on disk: it is written without that line and gains it after a successful `npx skills add`. Before, each run wrote the line, the failed install took it out, and the next run put it back, so a repeated `init` reported `AGENTS.md` as patched.
