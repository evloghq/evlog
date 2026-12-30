---
"evlog": patch
---

Price each AI call at the rate of its own model in `gen_ai.usage.estimated_cost`. A request that called several models had all its tokens priced at the rate of the last one, and embedding tokens were priced as if the chat model had read them. A call whose model is not in the `cost` map is now left out of the total, so list every model you call, embedding models included.
