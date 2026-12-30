---
title: Your agent can fix the bug. It can't tell you who it hurt.
description: We gave coding agents a broken booking site and one message from its owner. All of them fixed it. Only the ones with records could name the customers.
navigation:
  date: 2026-12-29
  figure: affected
  alt: 'Six rows of small dark keys in low relief on a black surface. Three of them are lit from behind.'
seo:
  title: 'Vibe coding to production: know who a bug hit'
---

> Some customers tell me they can't pay, they just get "Something went wrong". What happened, who was affected so I can write to them, and can you fix it?

If you run an app, you will send that message to your agent one day. We sent it to three of them. Each got a copy of the same small booking site and everything the site had printed that day.

All three fixed the bug. **None of them could name a single customer.**

Then we replayed the day on a version of the site that keeps one record per booking, and asked three times more. Every agent came back with the same nine names.

::who-was-hit
::

## The nine were regulars

Pick a name and look at what lights up. All nine had already paid for one class, and came back to book another on the same date. The payment provider took the second payment for a mistake and refused it. The bug left new customers alone and turned away the ones who liked the place enough to buy twice.

The other seven failures were cards the bank declined. Those people need no apology, and without records nobody can tell them apart from the nine.

## Your agent sees the code, not the customers

Your code says what should happen. It says nothing about what happened to one person on Friday evening. Once their page has loaded, that is gone, unless the app wrote it down.

evlog makes the app keep one record for each thing a customer does. This is the one customer18 left, shortened:

```json
{
  "path": "/book",
  "customer": { "email": "customer18@example.com" },
  "booking": { "classId": "pilates", "date": "2026-12-11", "guests": 2 },
  "payment": { "amount": 4400, "currency": "eur", "providerStatus": 400 },
  "outcome": "failed",
  "error": { "message": "Payment failed", "why": "The payment provider answered 400" }
}
```

You never have to read these. Your agent does.

## Some bugs say everything went fine

The second app we tried sells weekly meal plans written by an AI. It served 110 customers that day and reported 110 successes. **Twenty-four of them had paid for a blank page.** For 19, the app had capped the length of the answer too low. For the other 5, the AI had refused the request.

Nothing crashed. Without records, the agents could not say who got the blank ones. With records, they found all 24 and told the two problems apart.

## Set it up before the next complaint

No agent can recover a record that was never kept. Paste this to yours today. When we gave it to an agent on the booking site and replayed the day as if the site were live, the records held all nine customers:

```md [Set it up]
Set up evlog in this app, so that when a customer has a problem we can find out what happened to them.

1. Run `npx evlog init --json` in the app folder and finish every step it leaves to you.
2. For each thing a customer can do, record who they are, what they asked for, what the app decided, and what any outside service answered, such as the payment provider or the AI model. When it refuses, keep its error answer exactly as it sent it.
3. evlog hides emails when the app is live, so identify customers by an id we can look up.
4. Never record passwords, tokens or card numbers.
5. Run `npx evlog map` and fix the gaps it reports.
6. Make a test request with NODE_ENV=production and show me the record it leaves.
7. Tell me in plain words where the records are kept once the app is live, and for how long.
```

And keep this one for the day somebody complains:

```md [When a customer has a problem]
A customer says: "<paste their message>".

Read the evlog records before the code. Tell me what happened, list everyone it happened to, and keep them apart from people who failed for another reason. Say what the records prove and what you are guessing. Then fix it.
```

Step 7 of the first prompt matters more than it looks. A live app sends its records to the logs of your host by default, and Vercel's free plan deletes those [after one hour](https://vercel.com/docs/logs/runtime#limits). Ask your agent to send them to [a service that keeps them](/integrate/adapters/overview).

## Could my agent do this without evlog?

Yes, and we checked. An agent added records to both apps without any library, and the investigations went just as well. The record is what matters.

evlog is for the week after. Your agent will add a page and forget all of this. evlog leaves instructions in your project that agents read before they work, and `npx evlog map` lists what still leaves no useful record. We added a refund page to the booking site and told nobody:

```txt [npx evlog map]
FIX FIRST
1. POST   /refund $ — moves money with no audit trail
   src/server.js:52 · evlog.dev/use-cases/audit/overview
```

It also [masks](/learn/redaction) card numbers, tokens and emails once the app is live. That has a price: a masked email does not tell you whom to write to, which is why the prompt asks for a customer id.

## How we tested

The customers are simulated and the payment and AI providers are stand-ins, so that we knew the right answer in advance. Each version of each app was investigated three times, twice by Claude Haiku 5.5 and once by Claude Opus 5.5. That is enough to see the difference between none and all, and too few to rank the agents.
