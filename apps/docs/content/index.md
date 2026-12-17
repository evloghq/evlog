---
title: evlog | Observability for you and your agents
description: evlog is a TypeScript observability library that records one wide event per request. See what happened in production and catch missing logs before you merge.
navigation: false
seo:
  title: "evlog: TypeScript observability library for wide events"
  description: "evlog is a TypeScript observability library built on wide events, with structured errors, audit logs and drains. Debug production with your agents."
---

evlog is a TypeScript observability library built on [wide events](/learn/wide-events): each request or job emits one structured event with the context you added along the way. It also covers [structured errors](/learn/structured-errors), [audit logs](/use-cases/audit/overview), AI SDK tracing, sampling, redaction and [drains](/extend/drain-pipeline) to Axiom, Sentry, OpenTelemetry and more, with integrations for Nuxt, Next.js, SvelteKit, Nitro, TanStack Start, Hono, Express, NestJS and [other frameworks](/integrate/frameworks/overview).

“Where’s my order? I never heard back.” The chat returned `200 OK` and the assistant promised a ticket. Support can’t find it.

## Did the assistant open a ticket?

Each handler adds the order ID to its own [wide event](/learn/wide-events) with `log.set()`. Search for `ord_8812` to see what happened:

- `GET /api/tracking` returned `200`. The depot needs an apartment number.
- `POST /api/tickets` returned `403`. The bot has read-only access.
- `POST /api/assistant` returned `200`. The assistant said “I’ve opened a ticket.”
- Two hours later, `POST /api/tickets` returned `201`. Support opened ticket #421.

The ticket handler supplies `why` and `fix` in [a structured error](/learn/structured-errors) with `createError()`. Enable output capture and [trace tool calls](/use-cases/ai-sdk/overview) to compare the reply with the failed `openTicket` call.

The role handler recorded the change with `log.audit()`. Search the [audit trail](/use-cases/audit/overview) for `bot_7` to see who changed its role from editor to viewer. Support can now ask the customer for the missing apartment number without asking them to repeat the whole story.

## Who else did this affect?

Configure [drains](/extend/drain-pipeline) to send errors to Sentry Logs and save events locally. Filter the local files by workspace and actor with [`evlog logs`](/cli/logs). In this example, the bot accounts for 17 of 19 logged denials.

Use [Signals](/use-cases/signals/overview) to ask a model which replies promised a ticket after the tool failed. A `keep` threshold of `0.8` preserves a positive verdict with `0.93` confidence even if [sampling](/learn/sampling) would drop the chat.

## Would you catch this on a new route?

[Run `evlog map` in CI](/cli/ci) to flag missing audit logs on a new bulk role change route. Set `min-score` to fail the check when the project score falls below your threshold.

Start with the last route you had to debug. Run [`npx evlog init`](/cli/init) in your app, choose your [framework integration](/integrate/frameworks/overview), and follow the [quick start](/start/quick-start) to log the field you needed.
