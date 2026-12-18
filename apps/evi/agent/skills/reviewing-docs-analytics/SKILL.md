---
name: reviewing-docs-analytics
description: Reviews the landing and docs strategy when the Docs analytics schedule runs or a maintainer asks about PostHog funnels, onboarding, example engagement, search, or where readers stop. Use telemetry for CLI usage instead.
---

# Landing and docs strategy

Use aggregate counts from `docs_analytics__report` to decide which reader problem merits one experiment. Keep the review private. Never request visitor data, search terms, or copied text. Leave PostHog, code, content, and issue trackers unchanged.

## Check the last decision first

On scheduled runs, use the `board` skill. Look up the previous Docs analytics summary with `board__list_tasks`. Check whether the proposed change shipped before interpreting any movement. If you lack a deployment date or a comparable baseline, say so. A proposal alone changes nothing.

Call `docs_analytics__report` once per relevant metric, in sequence. Cover all metrics on a weekly run. The report compares the last two complete Monday through Sunday periods for `www.evlog.dev`, newest first. If access fails, report the blocker without trying other credentials. If instrumentation changed or started midweek, wait for two comparable weeks.

## Find the step that changed

For each ordered funnel, divide each step by the previous step and the last step by the first. Count unique sessions within 30 minutes. Include the counts and the percentage point change. A zero denominator means no estimate.

- `quickStart` measures the landing button, arrival on Quick Start, and a code copy there. `setupPrompt` measures a separate route from the landing. A session can take both routes. Neither proves installation.
- `coreLinks` measures docs clicks from the core section after one second in view. `examples` measures any docs click after switching a demo to code. The demo need not match the destination.
- `search` counts closed searches. Divide page selections by all docs closes and heading selections by all page closes separately. Inspect `no_results`, `dismissed`, `pending`, and `error` before suggesting a change. `searchToCopy` counts sessions with a search open, a docs result selection, and a later code copy anywhere. It cannot pair individual searches with copies.
- `sidebar` and `inlineFramework` measure changes from the same picker. Clearing the sidebar counts as a change. `versionSwitch` excludes choosing the current version. Opening a picker without a change can mean the current choice fits.
- `nextPage` measures Quick Start footer reach and Next clicks. A reader who copied code may already have finished. Check the copy rate before treating a drop as friction.

## Check the raw events behind a number

When a step drops to zero or moves more than the funnel explains, check the raw events with `docs_analytics__query` before you interpret it. Count the step's event by day over the two weeks, broken down by the properties the step filters on (such as `cta`, `destination` and `section` for `landing_docs_clicked`). An event that still arrives with other property values means the instrumentation changed; an event that stopped arriving means the tracker broke. Check the deploy dates on the `vercel` connection to see which change lines up.

To test a tracker end to end, open the page with the browser tools and perform the action. Your browser passes as a real one, so PostHog records it, and its user agent carries `evlogai`. Then query the event with `properties.$raw_user_agent ILIKE '%evlogai%'` for the last hour. Events can take a few minutes to arrive.

## Decide what to try

Check the weakest step against the corresponding page or control. Prefer a repeatable problem affecting more sessions over a large swing on a small base. Separate observation from hypothesis. If the counts cannot distinguish a problem from noise, recommend waiting.

Record the dates, counts, decision, and next check in the scheduled board summary. For one proposed experiment, name the page, the expected change in one rate, a second rate to protect, and the first full week to review after release. Revisit it before starting another. Short comparisons cannot establish causality.

Ask the maintainer for a decision before any change. Follow the board skill's quiet rule when there is no decision or blocker. On a direct request, answer in the current private conversation.
