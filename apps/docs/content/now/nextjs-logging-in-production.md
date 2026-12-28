---
title: We sent 30 requests to a Next.js app and 17 left no log
description: Next.js has no request log in production. See what ten kinds of routes leave behind, and how evlog makes all 30 requests show up.
event: next
navigation:
  date: 2026-12-27
  figure: places
  alt: 'Three identical dark panels in a black surface, each with a short bar at the same height. Only the bar in the middle panel is lit.'
seo:
  title: 'Next.js logging in production: what gets logged'
---

You add a `console.log` to a page, deploy it, open the page and check the logs. Nothing. The line did run, but only once, during `next build`, before anyone had visited.

We wanted to know what else goes missing. So we built a small shop on Next.js 16.5 and sent three requests to each of ten routes. **17 of the 30 left no trace**, and the other 13 left a line that does not say which address was called. Then we added evlog and sent them again.

::request-coverage
::

With evlog on the API routes and the page errors, 12 requests can be identified. With a small proxy on top, all 30 can. The whole setup is four short files, and the first two already cover the routes that matter most.

## Why Next.js goes quiet

There are three reasons, and none of them is a bug.

- **The page was built ahead of time.** A static page is a file. Nothing runs when somebody opens it.
- **A cache answered.** Our page with `revalidate` got three visits and logged one.
- **Nobody asked it to log.** An API route without a `console.log` leaves nothing, even when it works perfectly.

The `logging` option in `next.config.js` looks like the answer. We had it on for the whole test, and it [only works in development](https://nextjs.org/docs/app/api-reference/config/next-config-js/logging).

## Wrap one API route

Install evlog, then create the logger once for the whole app:

```bash
pnpm add evlog
```

```ts [lib/evlog.ts]
import { createEvlog } from 'evlog/next'

export const { withEvlog, useLogger, createError } = createEvlog({ service: 'shop' })
```

Now wrap a handler. This one does not log anything itself:

::emits{step="handler"}
```ts [app/api/checkout/route.ts]
import { withEvlog } from '@/lib/evlog'

export const POST = withEvlog(async (request: Request) => {
  const { user, cart } = await request.json()

  return Response.json({ ok: true, user: user.id, total: cart.total })
})
```
::

The method, the path, the status and the duration come for free. The route that left nothing now leaves one line per request.

## Say who, what and why

A status tells you a checkout was refused. It does not tell you whose it was or why. The handler knows both, so let it say so:

::emits{step="coupon"}
```ts [app/api/checkout/route.ts]
import { withEvlog, useLogger, createError } from '@/lib/evlog'

export const POST = withEvlog(async (request: Request) => {
  const log = useLogger()
  const { user, cart } = await request.json()
  log.set({ user, cart })

  if (cart.coupon && user.currency !== 'usd') {
    throw createError({
      status: 422,
      message: 'Coupon rejected',
      why: `${cart.coupon} is priced in usd and the cart is in ${user.currency}`,
      fix: 'Use a coupon in the currency of the cart',
    })
  }

  return Response.json({ ok: true })
})
```
::

Point at a line of the code to see the field it wrote. `log.set()` prints nothing by itself. It adds to one event, and evlog writes that event when the request ends, whether it worked or threw.

We call this a [wide event](/learn/wide-events). You read one line and know the customer, the cart, the reason and the fix.

## Catch the errors in your pages

`withEvlog` wraps API routes and server actions, but not pages. When a page throws, Next.js prints a stack trace without the address:

```txt [Next.js alone]
⨯ Error: render failed
  digest: '1928280768'
```

One more file adds it:

```ts [instrumentation.ts]
import { defineNodeInstrumentation } from 'evlog/next/instrumentation'

export const { register, onRequestError } = defineNodeInstrumentation({ service: 'shop' })
```

The same error now comes with `method: GET` and `path: /broken`.

There is one thing to know before you count errors. An API route that crashes shows up three times: the evlog event with everything your handler had set, the stack trace from Next.js, and a second event from this file. Count the one with a `requestId`.

## One line for every visit

Static pages are still silent, because no code of yours runs for them. The proxy does run, and it runs before the cache. In Next.js 15 and earlier the file is called `middleware.ts`.

```ts [proxy.ts]
import { log } from 'evlog'
import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const headers = new Headers(request.headers)
  headers.set('x-request-id', requestId)

  log.info({ action: 'visit', requestId, method: request.method, path: request.nextUrl.pathname })

  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
}
```

`withEvlog` picks up the same `requestId`, so one search finds the visit and what the route did with it.

This file has a price. It speaks before your code does, so it knows neither the status nor the duration. On Vercel it also runs on visits the cache would have answered alone, and [those runs are billed](https://vercel.com/docs/routing-middleware#pricing). Skip it if your analytics already count page views.

## Start with the route you would be woken up for

Pick your checkout, your signup or your webhook. Add `lib/evlog.ts`, wrap that one handler, and set the user and the thing they were working on. The next time it fails, you read one event instead of guessing.

The [Next.js guide](/integrate/frameworks/nextjs) covers the rest, including where to send the events. If the logs are still empty on Vercel, [find out where the line went](/now/vercel-logs-not-showing).
