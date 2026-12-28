---
title: Log every request in Express, including the ones you miss
description: The usual Express request logger skips aborted requests and prints the wrong path. Two lines fix that, and one event per request tells you why it failed.
navigation:
  date: 2026-12-27
  figure: threads
  alt: 'Seven rows of short dark bars pressed into a black surface. One row is a single unbroken slot, and light comes through it.'
seo:
  title: 'Express: log all requests, even aborted ones'
---

You have probably pasted this request logger, and it worked on the first try:

```js
app.use(express.json())

app.use((req, res, next) => {
  res.on('finish', () => console.log(req.method, req.url, res.statusCode))
  next()
})
```

It misses the requests you care about most. We sent four to Express 5.3:

| Request | This logger | evlog |
| --- | --- | --- |
| `GET /orders/42`, in a router | `GET /42 200` | `GET /orders/42 200` |
| `POST /checkout`, broken JSON | nothing | `POST /checkout 400`, with the parse error |
| `GET /slow`, client gone after 100 ms | nothing | `GET /slow`, `connectionClosed: true` |
| `GET /nope` | `GET /nope 404` | `GET /nope 404` |

A client that sends garbage and a customer who gave up waiting both leave nothing. And `/42` is not even a route in the app.

## Two lines that catch them all

```bash
pnpm add evlog
```

```js [app.js]
import express from 'express'
import { initLogger } from 'evlog'
import { evlog } from 'evlog/express'

initLogger({ env: { service: 'shop' } })

const app = express()
app.use(evlog())
app.use(express.json())
```

Put `evlog()` **before** `express.json()`. The parser rejects broken JSON on its own, and nothing registered after it runs for that request.

To get the reason next to the 400, pass the error on in your error handler:

```js [app.js]
app.use((err, req, res, next) => {
  req.log.error(err)
  res.status(err.status ?? 500).json({ message: err.message })
})
```

One thing to watch: an aborted request keeps the status Express had at that moment, which was `200` in our test. Filter on `connectionClosed` before you count successes.

## Then somebody asks why

A list of requests tells you that checkouts fail. It does not tell you whose, or why. So you add a `console.log` at each step, and it works, until two customers check out at the same time.

We sent our test shop 200 checkouts, 25 at a time. It wrote 829 lines. Try to find who was refused:

::lost-customer
::

Reading up from the error gives you `usr_66`. It was `usr_52`, sixty-seven lines earlier. We tried it on all 21 refused checkouts and **got the wrong customer 21 times**. While one request waits for the database, the others write.

A request id on every line fixes the search, once you know which id to look for. evlog skips the search. The lines of one checkout become one event:

```js [app.js]
app.post('/checkout/:n', async (req, res) => {
  const user = await loadUser(req.params.n)
  req.log.set({ user })

  const cart = await loadCart(user)
  req.log.set({ cart })

  // charge the card, answer
})
```

`req.log.set()` prints nothing. It adds a field, and evlog writes everything once the response is over. We call the result a [wide event](/learn/wide-events).

## See the bug without searching

One event tells you about one customer. Two hundred events tell you what the refused ones have in common:

::coupon-pattern
::

All 21 paid in euros with `WELCOME10`, and nobody else was refused. The coupon is priced in dollars. That is the bug, and we did not have to know what to look for.

With separate lines, this picture does not exist. The currency is on one line, the coupon on another and the status on a third, for 200 requests at once.

## If a list of requests is all you need

Then you do not need a library. This logger has none of the three holes:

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
```

`close` fires even when the client leaves, `originalUrl` keeps the full path, and the `split` keeps tokens in query strings out of your logs. [Morgan](https://expressjs.com/en/resources/middleware/morgan.html) gets all three requests too when you register it first, but it prints the query string.

## Where one event is not enough

An event written at the end needs an end. We killed the server with `SIGKILL` in the middle of the traffic, and evlog had nothing about the 24 checkouts still running. The step by step lines still showed how far each one had got.

For a job that runs for an hour, or a process that can die without warning, write [ordinary log lines](/learn/simple-logging) as well. evlog does both.

## Start with your worst route

Add the two lines, above `express.json()`. Then take the route you debug most and set three things on it: the user, the object they were working on, and what your code decided. The [Express guide](/integrate/frameworks/express) has the rest.
