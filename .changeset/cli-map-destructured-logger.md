---
"@evlog/cli": patch
---

`evlog map` now credits Express and Fastify handlers that destructure the request logger, as in `({ log }, res) => …` or `const { log } = req`.
