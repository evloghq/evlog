---
title: We logged a signup form to see what redaction misses
description: Seven sensitive values went through evlog's production defaults. Five came out masked. Here are the two that did not, and the setting that catches them.
navigation:
  date: 2026-12-27
  figure: masked
  alt: 'A row of five asterisks pressed into a black surface. The fourth is missing, and light comes through the hole.'
seo:
  title: 'Log redaction: what it masks and what it misses'
---

`log.set({ body })` is one line, it works, and one day the body holds a password. We wanted to know what evlog does about that when nobody configures anything, so we logged a signup form with seven things in it that should never reach a log.

```js [signup.js]
log.set({
  body: {
    email: 'alice@example.com',
    password: 'hunter2',
    card: '4111111111111111',
    callback: 'https://app.example.com/cb?code=c1&access_token=abc123',
    note: 'call me on +33 6 12 34 56 78',
    apiKey: process.env.STRIPE_KEY,
    db: 'postgres://app:hunter2@db:5432/shop',
  },
})
```

## Five out of seven

With `NODE_ENV=production` and no other setting, evlog 2.41.0 sent this to the drain:

| Field | What the drain received |
| --- | --- |
| `email` | `a***@***.com` |
| `password` | `[REDACTED]` |
| `card` | `****1111` |
| `callback` | `https://app.example.com/cb?code=c1&access_token=[REDACTED]` |
| `note` | `call me on +33******78` |
| `apiKey` | the whole key |
| `db` | `postgres://app:hunter2@db:5432/shop` |

The masks keep a little on purpose. Four digits are enough to match a card with a support ticket, and a country code tells you which users are affected. A password keeps nothing, because no part of one is safe to show.

## Why those two got through

evlog 2 finds a secret in two ways. Some values have a shape: an email, a card number that passes the Luhn check, a token that starts with `eyJ`. Others are only recognizable by name, so any key that ends in `password`, `secret` or `token` loses its value.

A Stripe key under `apiKey` matches neither. The name is not on the list, and the default patterns do not know what `sk_live_` means. The database URL hides its password in the middle of a string, under a key called `db`.

evlog 2 can recognize both. We left those detectors off because turning them on would change what existing logs show in the middle of a major version. The price is that you have to know they exist.

## Turn them on

`builtins` replaces the default list, so name the defaults and add the last three:

```ts [server/logger.ts]
initLogger({
  redact: {
    builtins: [
      'creditCard', 'email', 'ipv4', 'phone', 'jwt', 'bearer', 'iban', 'secrets',
      'apiKeys', 'privateKey', 'urlPassword',
    ],
  },
})
```

We ran the same form again. The key became `sk_live_***`, the URL became `postgres://app:***@db:5432/shop`, and all seven were covered. [evlog 3](/now/evlog-3-beta) has these detectors on from the start.

## The part no pattern can do

A pattern catches what someone thought of. It will not catch a home address, a diagnosis, or a token format that a vendor invents next month. We picked seven values we knew how to look for, which makes this an easy test.

So treat redaction as the net under the work, and choose the fields yourself:

```diff
- log.set({ body })
+ log.set({ signup: { plan: body.plan, referrer: body.referrer } })
```

The second version is also the better event. You can group signups by plan. Nobody has ever needed to group them by password.

To check your own app, search it for `log.set({ body` and for `console.log(req`. Then read [how redaction works](/learn/redaction) and decide what to do with each one you find.
