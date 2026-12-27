---
title: Your agent is debugging without your logs
description: It can read the code and run the tests, but the request that failed happened in another terminal. Write events to a file and it can read that too.
navigation:
  date: 2026-12-27
  figure: events
  alt: 'A grid of small dark dimples in a black surface. A single one is open, and light comes through it.'
seo:
  title: 'Let your coding agent read your logs'
---

A checkout returns `422` and you ask your coding agent why. It opens the handler, finds four places that could reject a cart, and suggests a fix for the most likely one. The answer was already printed, in the terminal where your dev server runs, and the agent never saw it.

You can paste the output into the chat. That works once. It stops working when the failure is one request in forty, or when you did not notice which lines mattered.

## Give the events a place to land

The file drain writes every wide event to `.evlog/logs`, one JSON object per line. This is the setup of a small Hono shop we will break in a minute:

```js [server.js]
import { initLogger } from 'evlog'
import { evlog } from 'evlog/hono'
import { createFsDrain } from 'evlog/fs'

initLogger({ env: { service: 'shop' }, drain: createFsDrain() })

app.use(evlog())
```

Then the handler records what it learns, as it learns it:

```js [server.js]
log.set({
  user: { id: 'usr_42', plan: 'pro', currency: 'eur' },
  cart: { id, ...cart },
})

const coupon = coupons[cart.coupon]
if (coupon) log.set({ coupon })
```

Those two `log.set()` calls decide how useful all of this is. An agent reading a log can only use what the code wrote down.

## One command, and the question is answered

We sent the shop four requests. Two of them failed:

```txt [npx evlog logs]
4 events · .evlog/logs

16:19:36  GET    /api/health            200      3ms
16:19:37  POST   /api/checkout/cart_82  200      0ms  user.id=usr_42 cart.id=cart_82 order.id=ord_9
16:19:37  POST   /api/checkout/cart_81  422      3ms  ✗ EvlogError: Coupon rejected · WELCOME10 is priced in usd and the cart is in eur
16:19:37  POST   /api/checkout/cart_81  422      1ms  ✗ EvlogError: Coupon rejected · WELCOME10 is priced in usd and the cart is in eur
```

Pass a request id and you get that request in full. The fields that explain the failure sit next to it:

```txt [npx evlog logs ba0ca6ed]
ERROR
  message  Coupon rejected
  status   422
  why      WELCOME10 is priced in usd and the cart is in eur
  fix      Create the coupon in eur, or convert it before checkout
  stack    at file:///tmp/m/shop/server.js:27:11

FIELDS
  {
    "user": { "id": "usr_42", "plan": "pro", "currency": "eur" },
    "cart": { "id": "cart_81", "items": 3, "total": 9900, "coupon": "WELCOME10" },
    "coupon": { "percent": 10, "currency": "usd" }
  }
```

With ten separate log lines, an agent has to work out which ones belong to the same request before it can reason about any of them. Here that work is done. The user's currency, the coupon's currency and the line that threw are in one object.

The `why` and `fix` came from the code. Whoever wrote the check knew why it existed, and [`createError`](/learn/structured-errors) gave them a place to say so.

## Tell the agent it exists

An agent that does not know about the command will not run it. Install the skills evlog publishes, and `analyze-logs` teaches it to start there:

```bash [Terminal]
npx skills add https://www.evlog.dev
```

For an agent without skills, one line in your `AGENTS.md` does most of the job:

```md [AGENTS.md]
Before you guess why a request failed, run `pnpm evlog logs errors --since 1h --json`.
```

`--json` returns the events with a count of how many matched, so the agent can tell when it is looking at a sample.

## What this does not do

It reads local files. In production your events go to Axiom, Sentry or wherever your drain sends them, and the agent needs that vendor's own tools to query them.

It also hands your agent whatever you log. Redaction is off in development, so real customer data on your machine reaches the model as it is. Use test accounts, or set `redact: true` locally. [What production redaction misses](/now/what-redaction-misses) shows what that covers.

Start with the handler that wasted your last afternoon. Add the two or three fields you wished you had, make it fail again, and ask your agent the same question.
