---
"@evlog/cli": patch
---

`evlog map` gives server actions (Next.js server actions, SvelteKit form actions and remote functions) a coverage row of their own, which counts the actions with gaps, instead of listing them under middleware and jobs as running without any logging.
