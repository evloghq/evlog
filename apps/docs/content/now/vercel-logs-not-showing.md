---
title: Vercel logs not showing? Find out where the line went
description: A missing log on Vercel usually ran somewhere else, at another time, or was cut off. Seven causes, the check for each one, and what we measured.
navigation:
  date: 2026-12-27
  figure: doors
  alt: 'A wide doorway in a black surface, almost shut by two panels. Four small bars line up in front of the last lit gap.'
seo:
  title: 'Vercel logs not showing: 7 causes and fixes'
---

The page loads, the function answers, and the Logs tab says there are no logs for this request. Before you add more `console.log` calls, add one route:

```ts [app/api/log-check/route.ts]
export async function POST() {
  const id = crypto.randomUUID()
  console.error('log-check', id)
  return Response.json({ id })
}
```

Deploy it, call it with `curl -X POST https://your-app.vercel.app/api/log-check`, and search the logs for the id you get back.

If the id is there, logging works and your missing line has a reason of its own. Causes 2 to 7 cover those. If the id is not there, you are looking in the wrong place or at the wrong time, so start with the first one.

## 1. The window is too short

The Logs tab opens on the last 30 minutes. Past that, it depends on your plan. [Vercel keeps runtime logs](https://vercel.com/docs/logs/runtime#limits) for one hour on Hobby, one day on Pro and three days on Enterprise.

An error from last night is gone on Hobby, whatever you search for. Widen the time range first, and check that the environment filter shows the deployment you called. If you need last week, the logs have to be [sent somewhere else](/integrate/adapters/overview).

## 2. The line ran during the build

This is the one that surprises people with Next.js. A page that reads nothing from the request is rendered once, by `next build`, and served as a file afterwards. Its `console.log` runs then, and only then.

We built an app with Next.js 16.5 to check. The static page printed its line in the build output, and three visits printed nothing. On Vercel, that output is in the deployment's **build logs**, not in the Logs tab.

Look at the route list at the end of your build. A `○` means static and a `ƒ` means the server runs for each request:

```txt [next build]
├ ƒ /api/order
├ ƒ /dynamic
├ ○ /isr                 5s      1y
└ ○ /static
```

If the page has to run on each visit, `await connection()` from `next/server` makes it dynamic. Do not do that only to get a log. You would give up a fast page for a line that [the proxy can write](/now/nextjs-logging-in-production#one-line-for-every-visit).

## 3. A cache answered

The `/isr` page above is rendered again at most every five seconds. Our three visits produced one line. The other two got the cached copy, and your code did not run for them.

Open the request in the Logs tab and read the **Vercel Cache** field. `HIT` means the page was not rendered for that visit. The same goes for any response your code sends with a `Cache-Control` header that lets the CDN keep it.

## 4. It is in the browser

A component with `'use client'` runs on the server for the first render and in the browser after that. A `console.log` in a click handler or in `useEffect` runs only in the browser, so it is in the visitor's console and never reaches Vercel.

To keep those lines, the browser has to [send them to your server](/use-cases/client-logging).

## 5. The build deleted it

Search `next.config` for `removeConsole`. Some projects turn it on to keep the browser console clean:

```js [next.config.mjs]
export default {
  compiler: { removeConsole: { exclude: ['error'] } },
}
```

It cleans the server too. With this setting, every `console.log` in our pages and route handlers disappeared from the production build. Errors printed by Next.js itself still came through, which makes it look as if logging half works.

That is why the check route at the top uses `console.error`. If your config says `removeConsole: true`, even that line is removed.

## 6. There was too much of it

A request can write 256 lines, and 1 MB in total. Past that, Vercel [keeps only the most recent ones](https://vercel.com/docs/logs/runtime#limits), so the first lines are the ones you lose. A loop that logs every item gets there quickly.

Write one line with the count, the failures and the duration. It is easier to read as well.

## 7. The function stopped before the log left

The first six are about `console.log`. This one is about loggers that send events to another service, such as Axiom, Datadog or your own endpoint:

```js
export async function POST() {
  fetch(LOG_URL, { method: 'POST', body: JSON.stringify(event) })
  return Response.json({ ok: true })
}
```

Nobody waits for that `fetch`. When the response goes out, the function can be [frozen with the request still pending](https://vercel.com/kb/guide/troubleshooting-inconsistent-logs-in-vercel-functions), and the log leaves later or never.

We wanted to know how often. A script started a Node.js process, sent it one request, and froze it as soon as the response was out and any promise given to `waitUntil` had finished. We did that a hundred times for each way of sending:

| How the log is sent | Arrived | Median response |
| --- | --- | --- |
| `fetch` that nobody waits for | 0 of 100 | 35 ms |
| Collected and sent by a 5 second timer | 0 of 100 | 12 ms |
| `await fetch` before answering | 100 of 100 | 175 ms |
| `waitUntil(fetch)` | 100 of 100 | 22 ms |

This is a simulation on one machine and not a measurement of Vercel. It is also the worst case, because each process got a single visit. With ten requests per process, five seconds apart, the forgotten `fetch` arrived 100 times out of 100: the connection was already open, so the log left before the freeze.

That is how this bug hides. Your busy routes look fine, and the logs you lose come from the quiet ones.

The fix is to tell the platform you are not done. In Next.js 15.1 and later, that is `after`:

```js
import { after } from 'next/server'

export async function POST() {
  after(() => fetch(LOG_URL, { method: 'POST', body: JSON.stringify(event) }))
  return Response.json({ ok: true })
}
```

In other frameworks, use [`waitUntil` from `@vercel/functions`](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#waituntil). If you use a logging library, look for a `flush()` and pass it to the same function.

evlog had this problem too. Since 2.37, its [drain pipeline](/extend/drain-pipeline#serverless) sends what it holds when the request ends, as long as it knows the platform's `waitUntil`. In the same test, 100 events out of 100 arrived.

## Still nothing

If the check route prints and your own route does not, the code above your `console.log` is the suspect. Move the line to the top of the handler. When it appears there, something between the two returned early or threw.

And if you keep needing five lines to understand one request, write one line that says it all. That is a [wide event](/learn/wide-events), and it stays far from the 256 line limit.
