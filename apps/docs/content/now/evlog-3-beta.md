---
title: Do most of the evlog 3 upgrade on evlog 2
description: evlog 3 is in beta. The replacements already ship in 2.x, a command does the mechanical part, and these are the changes neither can make for you.
navigation:
  date: 2026-12-27
  cover: dock
  alt: 'Two halves of a metal connector, marked evlog and 3.0, lock together around a lit blue ring.'
seo:
  title: 'Upgrade to evlog 3 while still on evlog 2'
---

evlog 3.0.0 is planned for January 18, 2027, and you can start the upgrade today without installing it. evlog 2.37 and later already contain most of the APIs that replace what version 3 removes, so you can switch them one at a time and ship each change on the version you run now.

In development, evlog 2 tells you where to look. This is 2.41.0 meeting a drain that is about to disappear:

```txt [Terminal]
[evlog/posthog] createPostHogEventsDrain() is deprecated and removed in v3.
Use createPostHogDrain({ mode: 'events' }).
See https://www.evlog.dev/reference/migrate-v3#posthog-events-drain-removed
```

Not every change prints a warning. The [migration guide](/reference/migrate-v3) lists the ones that do.

## Let the command do the renames

`npx @evlog/cli@beta upgrade` reads your code and your `package.json`, then prints what it would change. We ran it on a small project with an Axiom drain, a PostHog events drain and a browser logger:

```txt [npx @evlog/cli@beta upgrade]
src/client.ts
  v3/browser-entry-removed  evlog/browser → evlog/http, createBrowserLogDrain → createHttpLogDrain
    1 - import { createBrowserLogDrain } from 'evlog/browser'
    1 + import { createHttpLogDrain } from 'evlog/http'

src/logger.ts
  ! v3/credential-aliases-removed:7  AXIOM_TOKEN is no longer read: rename the variable
    to AXIOM_API_KEY here and where it is set (.env files, deployment settings)
  v3/posthog-events-drain-removed  createPostHogEventsDrain() → createPostHogDrain({ mode: 'events' })

4 to fix, 1 to review. Run with --write to apply.
```

That output is shortened. The line with the `!` is the one to read twice: the command renames the option in your code, but it cannot reach the variable in your deployment settings. Miss it and the drain starts without a key and sends nothing.

Add `--write` to apply the fixes. It exits with `1` while something is left for you, so it can gate a pull request.

## What a codemod cannot see

The changes most likely to surprise you live outside your repository, in saved queries, charts and alerts.

**AI fields moved.** The `ai` block on a wide event is now `gen_ai`, named after the OpenTelemetry conventions. A chart on `ai.inputTokens` goes flat until it reads `gen_ai.usage.input_tokens`.

**Errors stopped repeating themselves.** A logged error used to carry its message three times, and its status and explanation twice. It now has `error.status`, `error.why` and `error.fix`, once each. An alert on `error.statusCode` or `error.data.why` stops matching.

**OTLP records are compact.** The body is a one-line summary, and nested fields become dotted attributes such as `user.id`. If your dashboards parse the old JSON body, keep it while you move them:

```ts [server/logger.ts]
createOTLPDrain({ recordShape: 'json', semanticConventions: false })
```

You also need Node.js 22 or later.

## What you get for it

The npm package went from 1.98 MB in 2.32.0 to 1.02 MB in `3.0.0-beta.6`. Most of that drop also reached 2.x, because it came from no longer publishing source maps.

Logging one request through a drain pipeline takes 9.3 µs, against 25.3 µs in 2.32.0. Those times come from a run on November 21 that [the performance page](https://v3.evlog.dev/reference/performance) describes, with the machine and the commands to repeat it.

Redaction went the other way. It costs 10 to 13% more than in 2.36.0, because evlog 3 also looks for credentials inside values: a Stripe key in a free-text note, or the password in a database URL. evlog 2 can do that too, but only when you ask. We think a logger should catch those by default, and we accept the extra time.

## Before you put the beta in production

`3.0.0-beta.6` misses one thing that 2.41.0 catches. A token in a URL, such as `access_token=…`, stays readable in the beta. The [fix](https://github.com/evloghq/evlog/pull/1412) is on the `v3` branch and will be in the next beta. Until then, keep the beta away from traffic that carries tokens in URLs.

To try it on a branch:

```bash [Terminal]
npx @evlog/cli@beta upgrade --write
pnpm install
```

Then run your tests and compare one event before and after. The [upgrade guide](https://v3.evlog.dev/start/upgrade) covers every change, and [an issue](https://github.com/evloghq/evlog/issues) with the event that looks wrong is the most useful report you can send us before January 18.

If you would rather wait, you can. evlog 2 gets features until 3.0 ships, then security and critical fixes until July 18, 2027.
