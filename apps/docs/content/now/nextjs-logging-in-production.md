---
title: We sent 30 requests to a Next.js app and 17 left no log
description: Next.js has no request log in production. Here is what each kind of page and route prints, and three small files that fill the gaps.
navigation:
  date: 2026-12-27
  figure: places
  alt: 'Three identical dark panels in a black surface, each with a short bar at the same height. Only the bar in the middle panel is lit.'
seo:
  title: 'Next.js logging in production: what gets logged'
---

You put a `console.log` in a page, deploy, open the page, and look at the logs. Nothing. In development the same line printed on every refresh.

The line did run. It ran once, during `next build`, before anyone had visited. This is our build, without the progress lines:

```txt [next build]
Generating static pages using 3 workers (0/10) ...
LINE static route handler
LINE client component
LINE isr page
LINE static page
```

We wanted the full picture, so we built a small app with Next.js 16.5, started it with `next start`, and requested ten different routes three times each.

## What each route printed

| Route | Lines from 3 requests |
| --- | --- |
| Static page with a `console.log` | 0 |
| Static route handler with a `console.log` | 0 |
| Page made of a client component | 0 |
| Page with `revalidate = 5` | 1 |
| Dynamic page | 3 |
| Route handler with a `console.log` | 3 |
| Route handler without one | 0 |
| Address that does not exist | 0 |
| Route handler that throws | 3 stack traces |
| Page that throws | 3 stack traces |

Out of 30 requests, 17 left nothing behind. The page with `revalidate` is the sneaky one: it logs when Next.js renders it again, so the count follows the cache and not your visitors.

The `logging` option in `next.config.js` does not help. We had it on for the whole test. It is [a development setting](https://nextjs.org/docs/app/api-reference/config/next-config-js/logging), and the documentation says it does not affect production builds.

## An error without an address

At least the errors were there. Look at what one contains:

```txt [next start]
⨯ Error: payment failed
    at /tmp/x3/.next/server/chunks/_1ypzs7rukpue1._.js:1:83
    at AsyncLocalStorage.run (node:internal/async_local_storage/async_context_frame:62:14)
    …
```

It has no path, no method and no time. If two routes call the same payment function, you cannot tell which one failed. The file name comes from the build and changes with the code.

Next.js knows all of this. It just needs somewhere to put it, and that is the first file:

```ts [instrumentation.ts]
import type { Instrumentation } from 'next'

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(JSON.stringify({
    msg: 'request failed',
    requestId: request.headers['x-request-id'],
    method: request.method,
    path: request.path,
    route: context.routePath,
    type: context.routeType,
    error: error instanceof Error ? error.message : String(error),
  }))
}
```

[`onRequestError`](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation) is stable since Next.js 15. It catches errors from pages, route handlers, server actions and the proxy. `request.path` includes the query string, so remove that part if your URLs carry tokens.

## One line for every visit

The second file runs before the cache, which makes it the one place in Next.js that sees a visit to a static page. In Next.js 16 it is called `proxy.ts`. Before that, it was `middleware.ts`.

```ts [proxy.ts]
import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const headers = new Headers(request.headers)
  headers.set('x-request-id', requestId)

  console.log(JSON.stringify({
    msg: 'request',
    requestId,
    method: request.method,
    path: request.nextUrl.pathname,
  }))

  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
}
```

We rebuilt and sent the same 30 requests. This time all 30 left a line, and the failed ones left a second one with the same id:

```json [next start]
{"msg":"request","requestId":"a3408f79…","method":"POST","path":"/api/fail"}
{"msg":"request failed","requestId":"a3408f79…","method":"POST","path":"/api/fail","route":"/api/fail","type":"route","error":"payment failed"}
```

This file has a price. The proxy speaks before your code does, so it knows neither the status nor the duration. On Vercel it also runs a function on visits the cache would have answered alone, and [those invocations are billed](https://vercel.com/docs/routing-middleware#pricing). If you only care about your API, set the matcher to `/api/:path*` and let your analytics count page views.

## The routes where money moves

Two lines tell you that a checkout failed. They do not tell you whose, with which coupon, or how long it took. That has to come from the handler, and it is the part evlog does.

The third file creates the logger:

```ts [lib/evlog.ts]
import { createEvlog } from 'evlog/next'

export const { withEvlog, useLogger, createError } = createEvlog({ service: 'shop' })
```

Then you wrap the handler and add what you know, when you know it:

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
    })
  }

  return Response.json({ ok: true })
})
```

When the request ends, evlog writes one JSON line. These are its main fields for a rejected coupon, formatted for reading:

```json [next start]
{
  "method": "POST",
  "path": "/api/checkout",
  "requestId": "f3dc524c-18b1-42d7-b354-1af1f33312fa",
  "user": { "id": "usr_42", "plan": "pro", "currency": "eur" },
  "cart": { "total": 7899, "coupon": "WELCOME10" },
  "error": {
    "message": "Coupon rejected",
    "why": "WELCOME10 is priced in usd and the cart is in eur"
  },
  "status": 422,
  "durationMs": 3,
  "level": "error"
}
```

The id is the one the proxy created, because `withEvlog` reads the same header. We call this line a [wide event](/learn/wide-events): everything about one request, in one place.

`withEvlog` wraps route handlers and server actions. It does not wrap pages, so for those you keep the proxy line and `onRequestError`.

## Which files you need

Start with `instrumentation.ts`. It is short, it costs nothing while things work, and an error without an address is the worst gap of the three.

Add the proxy if you need a line per visit and your host does not already keep one. Wrap the handlers you would be woken up for, and leave the rest alone. The [Next.js guide](/integrate/frameworks/nextjs) has the full setup, including where to send the events.

If you did all this and the logs are still empty on Vercel, [the line may be somewhere else](/now/vercel-logs-not-showing).
