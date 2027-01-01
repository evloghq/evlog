---
title: Which of your users is eating your AI bill?
description: Your provider's bill names a model, not a person. Find the user and the feature behind the cost with the Vercel AI SDK, evlog and two fields per request.
navigation:
  date: 2026-12-30
  figure: bill
  alt: 'Fifteen slim bars standing in a row on a black surface. One is five times taller than the others and lit from behind.'
seo:
  title: 'Vercel AI SDK cost tracking per user and feature'
---

Your AI bill doubled this month. The provider shows you a total and which model it went to. It charges your API key, so it has never heard of your users.

We built a small study app to see what is missing. Students upload a document, the app gives it a title and a summary, and they ask questions about it. One simulated day, 60 students and 592 AI calls later, the bill was $18.68. Split it three ways:

::bill-split
::

**One student cost more than the other 59 together.** The first two splits, by model and by feature, never hint at it.

## Counting calls would have missed it

user_27 made 42 calls that day. A limit of 50 calls per user would have let every one of them through.

The cost was in the size. This student had uploaded a 120 page textbook. A model does not remember your last question, so the app sent the whole book again with each new one, plus the conversation so far. The question itself was 14 tokens. What went with it was 72,000 and growing:

::question-cost
::

Nobody did anything wrong, and nobody needs to be blocked. We replayed the day and sent at most ten pages of the document with each question. **The bill fell from $18.68 to $10.49**, and the student could still ask all 40.

Picking the right ten pages is real work: you search the document for the pages that match the question, and a bad search gives a bad answer. But now you know it is the work worth doing.

## Two fields and a price list

You get there with one record per request that says who asked, for what, and how many tokens it took. evlog reads the tokens from the [AI SDK](https://ai-sdk.dev). You add the user, the feature and your prices:

```ts [src/chat.ts]
import { generateText } from 'ai'
import { createAILogger } from 'evlog/ai'

const ai = createAILogger(log, {
  cost: { 'claude-haiku-5.5': { input: 0.1, output: 0.5 } },
})

log.set({ user: { id: user.id, plan: user.plan }, feature: 'chat' })

const { text } = await generateText({
  model: ai.wrap('anthropic/claude-haiku-5.5'),
  messages,
})
```

`log` is the logger of the current request, and [your framework's guide](/integrate/frameworks/overview) shows where it comes from. The prices are in dollars per million tokens. Copy them from your provider's price page, because evlog does not know them.

Here is what the last question of user_27 left, shortened. Our test app used a larger model, at $3 and $15:

```json
{
  "path": "/documents/user_27-0/chat",
  "user": { "id": "user_27", "plan": "free" },
  "feature": "chat",
  "chat": { "messages": 79 },
  "ai": {
    "model": "large",
    "inputTokens": 86207,
    "outputTokens": 350,
    "estimatedCost": 0.263871
  }
}
```

Twenty-six cents for one question, on the free plan. If `estimatedCost` is missing in yours, the name in your price list does not match the one in `ai.model`.

## Ask who

On your computer, evlog can keep these records as [files](/integrate/adapters/self-hosted/fs), and [DuckDB](https://duckdb.org) can query them where they are:

```sql
SELECT "user".id AS who, count(*) AS calls, round(sum(ai.estimatedCost), 2) AS dollars
FROM '.evlog/logs/*.jsonl'
WHERE ai IS NOT NULL
GROUP BY who ORDER BY dollars DESC LIMIT 5
```

```txt [Our day]
│ user_27 │    42 │    9.93 │
│ user_22 │    23 │    0.45 │
│ user_34 │    19 │     0.4 │
│ user_2  │    18 │    0.32 │
│ user_44 │    16 │    0.31 │
```

Replace `"user".id` with `feature` or `"user".plan` for the other splits. Once your app is live, ask the same question in [the service that stores your events](/integrate/adapters/overview).

## Where the estimate is wrong

After evlog 2.41, you may not need an estimate. AI Gateway, OpenRouter and xAI send the price of each call with the answer, and evlog records it as `ai.costUsd`. If you call Anthropic or OpenAI directly, there are three cases to know about before you act on the estimate.

- **Two models in one request.** Up to evlog 2.41, all the tokens of a request are priced at the rate of the last model it called. We sent the same text to a large and then a small model: the real cost was 36 cents, the estimate said 10. Later versions price each call at the rate of its own model. A model missing from your price list is left out of the total, so list them all.
- **Cached tokens.** Many providers charge less for text they have just seen. Up to 2.41, evlog counts it at the full price. We sent the same 16,000 tokens twice to Claude Haiku 5.5: the second call cost 9 times less than the estimate. Later versions take a `cacheRead` and a `cacheWrite` price.
- **Prices that depend on length.** Claude Haiku 5.5 costs [five times more](https://platform.claude.com/docs/en/about-claude/pricing#long-context-pricing) once a prompt passes 100,000 tokens. Up to 2.41, the price list holds one price per model, so those requests come out too low. Later versions take the second price as `longPrompt`.

Compare the total with your invoice once a month. The split between users is useful long before the last cent is right.

## Do it before the bill doubles

You cannot split last month's bill, because nobody wrote down who asked. You can split the next one:

```md [Ask your agent]
I want to know which users and features my AI costs come from.

1. Find every place this app calls an AI model. List them with the model each one uses.
2. Set up evlog if it is missing, and wrap each model with createAILogger from evlog/ai.
3. On each of those requests, record the user id, their plan and a short feature name. Never record the prompt or the answer.
4. Put the prices of all models in one file. Look them up on the provider's page and give me the link, do not guess.
5. Check the evlog version. After 2.41, add the cache and long prompt prices to the price file, and use ai.costUsd only for requests where every call reports a charge. Use ai.estimatedCost for the others, and never add the two. Up to 2.41, if one request calls two models, compute the cost from ai.stepsUsage and record that instead.
6. Make a few test requests, then show me the cost per user and per feature.
7. For each feature, tell me what makes one request bigger than another, such as a long document or a long conversation, and how fast it grows.
```

The last step finds your textbook before a student does.

## How we tested

The students are simulated, and we gave one of them the textbook on purpose. The models are stand-ins that count the text they receive, four characters to a token, at $3 and $15 per million for the large one. They cannot tell you whether an answer built on ten pages is as good. The [AI SDK pages](/use-cases/ai-sdk/overview) cover streaming, tools and agents.
