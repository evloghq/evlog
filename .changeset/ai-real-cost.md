---
"evlog": minor
---

Record what AI calls really cost. `gen_ai.usage.cost` now holds the charge that AI Gateway, OpenRouter or xAI returns with each response, streams included, with nothing to configure for text generation. Embeddings need `createEvlogIntegration` on the `embed` call. On AI Gateway it is the full charge, fees included.

For providers that report no cost, the `cost` map takes cache and long prompt rates: `'claude-haiku-5.5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, longPrompt: { above: 100_000, input: 0.5, output: 2.5 } }`. Without `cacheRead` and `cacheWrite`, cached tokens keep the `input` rate. A key now matches a model whatever its provider prefix, its version spelling (`5.5` or `5-5`) and its snapshot date, so some requests that had no `gen_ai.usage.estimated_cost` get one.

`evlog logs` session totals keep charges below a millionth of a dollar.
