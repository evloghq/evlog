---
title: Log every request in Express, including the ones you miss
description: A common Express request logger skips aborted requests and prints the wrong path. A version that does not, and what it still cannot tell you.
navigation:
  date: 2026-12-27
  figure: threads
  alt: 'Seven rows of short dark bars pressed into a black surface. One row is a single unbroken slot, and light comes through it.'
seo:
  title: 'Express: log all requests, even aborted ones'
---

You have probably pasted a request logger like this one, and it worked on the first try:

```js
app.use(express.json())

app.use((req, res, next) => {
  res.on('finish', () => {
    console.log(req.method, req.url, res.statusCode)
  })
  next()
})
```

It also has three holes. We sent Express 5.3 one request for each of them:

| What happened | What the logger printed |
| --- | --- |
| `GET /orders/42`, handled by a router | `GET /42 200` |
| `POST /checkout` with broken JSON | nothing |
| `GET /slow`, and the client left after 100 ms | nothing |

The first line sends you looking for a route that does not exist. The other two are worse, because a client sending garbage and a customer who gave up waiting are the requests you wanted to hear about.

## The version without the holes

```js [logger.js]
app.use((req, res, next) => {
  const start = performance.now()

  res.on('close', () => {
    console.log(JSON.stringify({
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.writableFinished ? res.statusCode : 'aborted',
      ms: Math.round(performance.now() - start),
    }))
  })

  next()
})

app.use(express.json())
```

Three things changed:

1. It comes **before** `express.json()`. The parser rejects broken JSON on its own, and middleware registered after it never runs for that request.
2. It reads `req.originalUrl`. Inside a router, Express shortens `req.url` to the part the router handles. The `split` drops the query string, because a link like `/reset?token=…` would put the token in your logs.
3. It listens to `close`. `finish` only fires when the whole response was sent. `close` fires either way, and `writableFinished` says which one it was.

The same requests, plus an address that does not exist:

```json [Terminal]
{"method":"GET","path":"/orders/42","status":200,"ms":4}
{"method":"POST","path":"/checkout","status":400,"ms":6}
{"method":"GET","path":"/slow","status":"aborted","ms":102}
{"method":"GET","path":"/nope","status":404,"ms":1}
```

## Or install Morgan

[Morgan](https://expressjs.com/en/resources/middleware/morgan.html) has done this for years and gets all three right, as long as you register it first. An aborted request shows a `-` where the status would be. It prints query strings, so keep secrets out of your URLs or write your own format:

```js
import morgan from 'morgan'

app.use(morgan('tiny'))
```

If all you need is a list of requests, stop here. You have one.

## Then somebody asks why

We wrote a small shop on Express and sent it 200 checkouts, 25 at a time. Morgan wrote 200 lines, and 21 of them looked like this:

```txt [morgan]
POST /checkout/3 422 29 - 38.220 ms
POST /checkout/13 422 29 - 55.238 ms
```

One checkout in ten is refused, and that is all you can learn from it. So you do what everyone does and add a line at each step: user loaded, cart loaded, coupon found. Now there are 829 lines, and this is what sits above one of the failures:

```txt [shop.log]
34.443  order placed      payment.provider=stripe
34.445  user loaded       user.id=usr_66 user.plan=free user.currency=eur
34.445  cart loaded       cart.id=cart_55 cart.total=1936
34.448  order placed      payment.provider=stripe
34.448  coupon found      coupon.currency=usd
34.448  checkout failed   status=422 error="Coupon rejected"
```

Who was the customer? It looks like `usr_66`, who pays in euros while the coupon is in dollars. It was `usr_52`, sixty-seven lines further up. We tried this for all 21 failures, reading up from the error to the nearest user, and it named the wrong person 21 times.

While one request waits for the database, the others write. Between the first and the last line of a checkout there were more than 90 lines from other people, at the median. On your machine you never see it, because there you are the only customer.

## Give every line the same id

Create an id when the request arrives and keep it in `AsyncLocalStorage`, so every function can read it without passing it around:

```js [shop.js]
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'

const requestId = new AsyncLocalStorage()

app.use((req, res, next) => requestId.run(randomUUID(), next))

function line(msg, fields) {
  console.log(JSON.stringify({ requestId: requestId.getStore(), msg, ...fields }))
}
```

Now one search gives you one customer, in order:

```txt [grep ae64dbef-a037-4151-9572-522fba961593 shop.log]
user loaded       user.id=usr_52 user.plan=free user.currency=eur
cart loaded       cart.id=cart_52 cart.total=17158 cart.coupon=WELCOME10
coupon found      coupon.currency=usd
checkout failed   status=422 error="Coupon rejected"
```

If you keep one thing from this article after the logger, keep the id. You can do it with `console.log`, and [pino-http](https://github.com/pinojs/pino-http) gives each request a logger that carries one.

## One line that knows everything

The id answers "what happened to this customer". It does not answer "who else". The currency is on the first line of each checkout, the coupon on the second and the status on the last, so you would have to put 200 requests back together.

The request knew all of it while it ran. evlog keeps those fields and writes them once, when the response is over:

```js [shop.js]
import express from 'express'
import { initLogger } from 'evlog'
import { evlog } from 'evlog/express'

initLogger({ env: { service: 'shop' } })

const app = express()
app.use(evlog())

app.post('/checkout/:n', async (req, res) => {
  req.log.set({ user })
  req.log.set({ cart })
  req.log.set({ coupon })
  // …
})
```

The same 200 checkouts became 200 events. Count them by currency and coupon:

| Currency | Coupon | Checkouts | Failed |
| --- | --- | --- | --- |
| usd | none | 91 | 0 |
| eur | none | 59 | 0 |
| usd | `WELCOME10` | 29 | 0 |
| eur | `WELCOME10` | 21 | 21 |

There is the bug. Every euro customer with that coupon is refused, and nobody else is. We did not have to know what to search for.

## Where one line is not enough

A line written at the end needs an end. We killed the server with `SIGKILL` in the middle of the traffic. The step by step version still showed how far 24 unfinished checkouts had got, while Morgan and evlog had nothing about them. For a process that dies without warning, or a job that runs for an hour, write [ordinary log lines](/learn/simple-logging) as well.

Aborted requests need care too. evlog marks them with `connectionClosed: true`, but the status next to it is whatever Express had at that moment, which was `200` in our test. Filter on the flag before you count successes.

## What to do today

Move your logger above `express.json()` and change `finish` to `close`. That takes a minute, and tomorrow you will know how many people gave up waiting.

Then take the route you debug most and put its user, its main object and its decision on one line. The [Express guide](/integrate/frameworks/express) has the setup.
