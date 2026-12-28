---
title: Vercel logs not showing? Find out where the line went
description: A missing log on Vercel ran somewhere else, at another time, or was cut off. Pick what you see, find the cause, and stop losing the next one.
navigation:
  date: 2026-12-27
  figure: doors
  alt: 'A wide doorway in a black surface, almost shut by two panels. Four small bars line up in front of the last lit gap.'
seo:
  title: 'Vercel logs not showing: 7 causes and fixes'
---

The page loads, the function answers, and Vercel says there are no logs for this request. Your line is almost always somewhere. Start with what you see:

::log-whereabouts
::

Not sure which one it is? Deploy this route, call it, and search the logs for the id it returns:

```ts [app/api/log-check/route.ts]
export async function POST() {
  const id = crypto.randomUUID()
  console.error('log-check', id)
  return Response.json({ id })
}
```

If the id is there, logging works and the cause is one of 2 to 7. If it is not, start with the first one.

## 1. The window is too short

The Logs tab opens on the last 30 minutes. After that it depends on your plan: [one hour on Hobby, one day on Pro, three days on Enterprise](https://vercel.com/docs/logs/runtime#limits).

Widen the time range, and check that the environment filter shows the deployment you called. To keep last week's logs, send them to a place you choose. evlog has [adapters](/integrate/adapters/overview) for Axiom, Datadog, Sentry and others.

## 2. The line ran during the build

Next.js renders a static page once, in `next build`, and serves the file afterwards. Its `console.log` is in the deployment's **build logs**. We visited ours three times and got nothing in the runtime logs.

The end of the build output tells you which pages these are. `○` is static, `ƒ` runs for each request:

```txt [next build]
├ ƒ /api/order
├ ƒ /dynamic
├ ○ /isr                 5s      1y
└ ○ /static
```

Do not make a page dynamic only to get a log. [A proxy can write one line per visit](/now/nextjs-logging-in-production#one-line-for-every-visit) and the page stays fast.

## 3. A cache answered

A page with `revalidate` logs when it is rendered again, and stays quiet for everyone who gets the copy. Ours logged once for three visits.

Open the request in the Logs tab and read **Vercel Cache**. `HIT` means your code did not run.

## 4. It is in the browser

Click handlers and `useEffect` run in the visitor's browser, so their `console.log` is in the visitor's console. evlog can [send those lines to your server](/use-cases/client-logging), next to the rest.

## 5. The build deleted it

Search `next.config` for `removeConsole`. Many projects turn it on to clean the browser console, and it cleans the server too:

```js [next.config.mjs]
export default {
  compiler: { removeConsole: { exclude: ['error'] } },
}
```

With this setting, every `console.log` in our pages and API routes disappeared. Errors from Next.js still came through, so logging looks half broken. With `removeConsole: true`, even the check route above goes silent.

## 6. There was too much of it

A request can write [256 lines and 1 MB](https://vercel.com/docs/logs/runtime#limits). Past that, Vercel keeps the most recent lines and you lose the first ones. One loop that logs every item is enough.

This is where one event per request helps. With evlog, the loop adds to the event instead of printing:

```ts [app/api/import/route.ts]
import { withEvlog, useLogger } from '@/lib/evlog'

export const POST = withEvlog(async (request: Request) => {
  const log = useLogger()
  const rows = await request.json()
  const failed = await importRows(rows)

  log.set({ import: { rows: rows.length, failed: failed.length } })
  return Response.json({ ok: true })
})
```

Ten rows or ten thousand, the request leaves one line, with its status and duration.

## 7. The function stopped before the log left

The first six are about `console.log`. This one is about logs you send to another service:

```js
export async function POST() {
  fetch(LOG_URL, { method: 'POST', body: JSON.stringify(event) })
  return Response.json({ ok: true })
}
```

Nobody waits for that `fetch`. Once the response is out, Vercel can [freeze the function with the request still pending](https://vercel.com/kb/guide/troubleshooting-inconsistent-logs-in-vercel-functions). We simulated that freeze on our machine, a hundred times for each way of sending:

::freeze-test
::

On a quiet route, the forgotten `fetch` delivered 0 logs out of 100, and so did a batch on a 5 second timer. On a busy route the same `fetch` delivered all 100, because the connection was already open. That is how this bug hides: the routes you look at are fine, and the logs you lose come from the quiet ones.

Waiting for the `fetch` saves the log and slows the answer from 41 to 182 ms. The way out is to answer first and tell the platform you are not done. evlog's [drain pipeline](/extend/drain-pipeline#serverless) does it for you since version 2.37:

```ts [lib/evlog.ts]
import type { DrainContext } from 'evlog'
import { createAxiomDrain } from 'evlog/axiom'
import { createEvlog } from 'evlog/next'
import { createDrainPipeline } from 'evlog/pipeline'

const pipeline = createDrainPipeline<DrainContext>()

export const { withEvlog, useLogger, createError } = createEvlog({
  service: 'shop',
  drain: pipeline(createAxiomDrain()),
})
```

It delivered 100 out of 100 in the same test, with a median response of 42 ms, and it also retries when the service is down.

Without a library, wrap the call in [`after`](https://nextjs.org/docs/app/api-reference/functions/after) in Next.js 15.1 and later, or in [`waitUntil`](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#waituntil) elsewhere.

## Lose fewer logs from now on

If the check route prints and yours does not, move your `console.log` to the first line of the handler. When it shows up there, something below it returned early or threw.

Then make the next search shorter. Wrap the route with evlog, and it leaves one line for every request it handles, also when it throws. The [Next.js guide](/integrate/frameworks/nextjs) takes you through it, and [these 30 requests](/now/nextjs-logging-in-production) show what changes.
