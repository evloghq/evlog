---
title: '“Something went wrong” helps nobody: write errors that say what to do'
description: Three uploads fail for three reasons and the app gives one answer. How to write API errors in TypeScript that people, your frontend and you can act on.
navigation:
  date: 2026-12-30
  figure: direction
  alt: 'Six identical dark plates in low relief on a black surface. An arrow is cut through one of them and light comes through it.'
seo:
  title: 'API error handling in TypeScript: best practices'
---

Somebody picks a photo for their profile. The app says "Something went wrong" and offers a "Try again" button. They try again, with the same photo, and get the same answer. After the third time they leave.

They own an iPhone, and the server could not open the format it saves photos in. **The app could have told them.** It had the reason in its logs all along.

We built that upload and made it fail in three ways. Switch to the errors that explain, then pick a card to follow it to the browser and the logs:

::same-photo-error
::

With one error for everything, two of the three "Try again" buttons can never work. The only person who should try again is the one who arrived while the storage was down.

## Three readers, one error

An error message looks like one sentence for one person. Three readers depend on it, and each needs something else:

| Who reads it | What they ask | What answers it |
| --- | --- | --- |
| The person using the app | What do I do now? | `message`, `why`, `fix` |
| Your frontend | Which button do I show? | `status`, `code` |
| You, or your agent | Who was it, and what broke? | `cause`, `internal`, the user and the file |

`throw new Error('Upload failed')` has room for one of them. evlog's `createError` has a place for each:

```ts
import { createError } from 'evlog'

if (format === 'heif') {
  throw createError({
    code: 'PHOTO_FORMAT',
    status: 415,
    message: "We can't open this photo",
    why: 'It is a HEIC file, the format iPhones save photos in.',
    fix: 'Take a screenshot of the photo and upload that.',
  })
}
```

## Write the fix first

Most bad error messages describe the code. Start with `fix` instead, and ask whether the person could do it right now, without you.

| Instead of | Write |
| --- | --- |
| Invalid file | Pick a smaller photo, or send a screenshot of this one. |
| Upload failed | Try again in a few minutes. Your photo is fine. |
| Unsupported format | Take a screenshot of the photo and upload that. |

If you cannot find anything they could do, the problem is yours. Say so, and say what happens to their work. "The problem is on our side. Your photo is fine." takes one line and saves three attempts.

## Keep the technical reason for yourself

When the storage was down, the server knew the address it could not reach. That belongs in your logs, not on a stranger's screen. Pass the original error as `cause` and your own notes as `internal`:

```ts
throw createError({
  code: 'STORAGE_DOWN',
  status: 503,
  message: "We couldn't save your photo",
  why: 'The problem is on our side. Your photo is fine.',
  fix: 'Try again in a few minutes.',
  cause: error,
  internal: { storage: process.env.STORAGE },
})
```

evlog writes both in the event and keeps them out of the answer. There is one exception: in Next.js, evlog 2.41 and earlier add the message of the cause to the answer. On those versions, leave `cause` out and write `internal: { reason: error.message }`.

Some errors you did not write. A library throws, and its message may contain a database address. Check for that where you answer, here in Hono:

```ts
import { EvlogError, parseError } from 'evlog'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

app.onError((error, c) => {
  c.get('log').error(error)

  if (!EvlogError.isEvlogError(error)) {
    return c.json({ message: 'Something went wrong on our side' }, 500)
  }
  const { message, status, data } = parseError(error)
  return c.json({ message, data }, status as ContentfulStatusCode)
})
```

So the vague sentence keeps one honest use: the failure nobody expected. Next.js and Nuxt have their own way to answer, described in [the framework guides](/integrate/frameworks/overview).

## Let the frontend choose the button

In the browser, `parseError` reads the answer back:

```ts
import { parseError } from 'evlog'

const response = await fetch('/photo', { method: 'POST', body: form })

if (!response.ok) {
  const { message, why, fix, code } = parseError({
    data: await response.json(),
    status: response.status,
  })
  showError({ message, why, fix, canRetry: code === 'STORAGE_DOWN' })
}
```

Compare the `code`, never the `message`. You will reword the message one day, and the button should survive that.

## Then delete the error

An error with a code can be counted. If `PHOTO_FORMAT` turns out to be half of your failed uploads, the better answer is to convert the photo on the server and never show the message again.

Until then, start with the error your users write to you about. This prompt does it for a whole app:

```md [Ask your agent]
Find every place in this app where a person can see an error.

1. List them in a table: what the person sees today, what really went wrong, and what they could do about it.
2. Replace each one with evlog's createError. Write `fix` first, in words my users would understand. If they can do nothing, say the problem is ours and what happens to their work.
3. Give each a stable `code` and the right status. Put technical details in `internal`, never in `message`, `why` or `fix`.
4. For errors nobody expected, answer with a general message and log the real one.
5. On login and password reset, never reveal whether an account exists.
6. In the interface, show "Try again" only when trying again can work.
7. Trigger three of these errors and show me the response and the log for each. Check that no technical detail is in a response.
```

Every field is described in [structured errors](/learn/structured-errors). When the same error appears in several places, give it a name once in [a catalog](/learn/catalogs).
