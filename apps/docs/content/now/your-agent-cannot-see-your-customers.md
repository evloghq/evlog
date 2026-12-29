---
title: Your agent can fix the bug. It can't tell you who it hurt.
description: We gave coding agents a broken booking site and one message from its owner. All of them fixed it. Only the ones with records could name the customers.
navigation:
  date: 2026-12-29
  figure: affected
  alt: 'Six rows of small dark keys in low relief on a black surface. Three of them are lit from behind.'
seo:
  title: 'Why your AI agent needs a record of what happened'
---

> Some customers tell me they can't pay, they just get "Something went wrong". What happened, who was affected so I can write to them, and can you fix it?

If you run an app, you will send that message to your agent one day. We sent it to three of them, word for word. Each one got a copy of the same small booking site and everything the site had printed that day.

All three fixed the bug. **None of them could name a single customer.**

Then we replayed the same day on a version of the site that keeps one record per booking, and asked three times more. Every agent came back with the same nine names.

::who-was-hit
::

## The nine were regulars

Pick a name in the list above and look at what lights up. Every one of the nine had already paid for one class, and came back to book another on the same date.

The site labelled each payment with the customer's email and the date. The payment provider saw the same label twice, took the second payment for a mistake, and refused it. So the bug left first-time customers alone and turned away the people who liked the place enough to buy twice, for €624.50 of bookings.

The other seven failures were cards the bank declined. Those people need no apology, and without records nobody can tell them apart from the nine.

The records also answered a question the owner had not asked. One customer had pressed the button twice, 55 milliseconds apart, and was holding two bookings for one payment.

## Your agent sees the code, not the customers

Your code says what should happen. It says nothing about what happened to one person on Friday evening. Once their page has loaded, that is gone, unless the app wrote it down.

Most apps write down very little, because whoever built them, you or your agent, only wrote what helped that day. evlog makes the app keep one record for each thing a customer does. This is the one customer18 left, shortened:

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

Who it was, what they wanted, what it cost, what the payment provider said. You never have to read these. Your agent does.

## Some bugs say everything went fine

The second app we tried sells weekly meal plans written by an AI. It answered 110 customers that day and reported 110 successes. Twenty-four of them had paid for a blank page.

Nothing crashed, and the app printed "Plan created" for each of them. Without records, the agents guessed at a cause and could not say who got the blank ones. With records, they found all 24, and two different problems:

| Customers | What the AI answered | What to do |
| --- | --- | --- |
| 19 | It ran out of room, because the app capped the length of its answers | Raise the cap, send the plan again |
| 5 | It refused the request | Refund them, or ask them to rephrase |

If your app calls an AI model, ask yourself how you would hear about this one.

## It has to be there before the problem

No agent can recover a record that was never kept. If a customer writes to you tomorrow about today, the answer depends on what your app is keeping right now.

So this is the part to do today. Paste it to your agent, in your project. We gave it to an agent on the booking site, replayed the day as if the site were live, and the records held all nine customers with the provider's reason:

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

## Could my agent do this without evlog?

Yes, and we checked. We asked an agent to add records to both apps without any library, and the investigations went just as well. The record is what matters.

What you get from evlog is what comes after the first day. Your agent will add a page next week, and it will not remember any of this. evlog leaves instructions in your project that agents read before they work, and it can list what still leaves no useful record. We added a refund page to the booking site and said nothing about it:

```txt [npx evlog map]
FIX FIRST
1. POST   /refund $ — moves money with no audit trail
   src/server.js:52 · evlog.dev/use-cases/audit/overview
```

Ask your agent to run that command whenever it finishes a feature.

evlog also hides what should not be lying around. Once the app is live, it [masks](/learn/redaction) card numbers, tokens and emails in the records. That has a price: a masked email does not tell you whom to write to. Record a customer id as well, which is why the prompt asks for one.

## Find out where the records go

On your computer, evlog writes them to a folder in the project. Once the app is live they go to the logs of your host by default, and hosts throw those away, [after one hour](https://vercel.com/docs/logs/runtime#limits) on Vercel's free plan. To keep them, send them to [a service that stores them](/integrate/adapters/overview). Your agent can set that up too, and it is worth asking today how far back you could look.

## How we tested

The customers are simulated and the payment and AI providers are stand-ins, so that we knew the right answer in advance. The booking site got 141 bookings and the meal plan app 110 orders. Each version of each app was investigated three times, twice by Claude Haiku 5.5 and once by Claude Opus 5.5. That is enough to see the difference between none and all. It does not rank the agents, and we have not measured how well they keep the habit over months.
