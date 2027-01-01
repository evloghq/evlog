---
name: adapter-alignment
description: Twice-monthly check that evlog's drain adapters match what each provider's own client sends, and that users get the most from each provider's features. Opens ready PRs for mechanical mismatches, files the rest in Linear, and moves the upstream pins. Load this when the adapter-alignment schedule fires, or when a maintainer asks whether an adapter is still aligned with Sentry, Datadog, Axiom, PostHog, Loki, ClickHouse, Better Stack, HyperDX, Sazabi, or OTLP, or whether evlog uses everything one of them offers.
---

# Adapter alignment

evlog ships adapters for providers whose APIs and clients move on their own. The e2e suite proves a destination still accepts our payload; nothing proves the payload is what the provider's own client would have sent, or that evlog uses everything the provider offers. This run closes both gaps for two adapters at a time, so every third-party adapter is compared about every two months.

Each adapter gets two questions:

1. Given one wide event, would the official client and evlog produce the same request? Where they differ, is the difference a choice evlog made on purpose, or drift?
2. What does the provider offer that evlog could feed and does not? Not only log ingestion: issues, alerts, metrics, traces, dashboards, user or person profiles, release and deploy tracking, sampling and retention controls, structured search fields, anything in the provider's product that a wide event carries the input for.

The first question keeps what we send correct. The second makes sure an evlog user gets the most out of the provider they chose. An adapter can pass the first and still miss the feature users pick the provider for: the Sentry drain sent correct logs for months while no evlog error ever opened a Sentry issue.

## 1. Pick the two adapters

Run `pnpm upstream --json` in `/workspace/repo` first. It reads the `@upstream` markers in the adapters, which name each upstream file, declaration, spec operation, or doc quote an adapter follows, and reports for each one whether it changed between the adapter's pin and the client's latest release (`scripts/upstream/README.md` lists the statuses). Then read `.agents/skills/create-adapter/references/upstream-alignment.md`.

Take first the adapters with a marker that reports `changed`, `moved`, `missing`, `missing-at-pin`, `quote-missing`, or `unreachable`, ordered by the reference's "First in line" list, then table order. An adapter whose flagged markers an open PR or issue from an earlier run already covers does not count as flagged: it waits for that PR or issue instead of taking a slot again. When fewer than two have one, fill the run with the rows with the oldest `Aligned to`, treating `unset` as oldest. Skip a row only when a run in the last two weeks already covered it and record why. An adapter whose markers all report `unchanged` or `ok` still gets the capability check on rotation: no marker points at a provider feature evlog does not use.

When a maintainer names adapters, compare those and no others: the rotation is for scheduled runs, and a request never swaps a named adapter for an older row.

## 2. Read both sides

For each adapter:

- **Ours**: `packages/evlog/src/adapters/<name>.ts`, its unit test under `packages/evlog/test/adapters/`, its e2e under `packages/evlog/test/e2e/` when one exists, and its docs page under `apps/docs/content/4.integrate/adapters/`.
- **Theirs**: the declarations the report flagged for this adapter first, diffed between the pin and the latest release, then the ingest documentation URL and the `Start here` files in the official client at its latest published version. Read the version with `npm view <package> version` from the sandbox. Read source with `github__getFileContent` at the matching tag; a `Start here` path that no longer exists is a limitation to record, and the run locates the replacement with `github__searchCode` before continuing. Do not reason from memory of the client; read the lines.
- **Their product**: the provider's product documentation, read for every feature it offers, not only the ingest page. List each feature and the input it needs. Then the `Feature entry points` files, where the official client sends that input. When the cell says the first run pins the files, find them with `github__searchCode` from the client's public API (`captureException`, `identify`, a metrics or span call), read them, and write the paths into the cell in the same PR that moves the pin. A feature the client does not reach still counts: the product docs are the authority for what exists, the client only shows how it is fed.

When the row's `Official client` is `none` (Sazabi today), there is no client side to read: the ingest documentation is the authority for the request, compared against the evlog encoder the row names. The pin then records the date the docs were read instead of a package version.

Record the client version (or the docs date) and the files read. They are the evidence for everything below.

## 3. Compare

Walk the list under "What a comparison covers" in the reference file. For each property, write one line: ours, theirs, same or different. A difference becomes one of:

- **Mismatch**: the provider stores or indexes the event differently because of it (wrong default site, a renamed field, a level the provider does not recognise, a limit we exceed, an endpoint the provider deprecated). Evidence is the upstream line and ours.
- **Choice**: evlog differs on purpose and the adapter or docs say so (we batch where they stream, we flatten where they nest). Record it; do not file it. If nothing says so, it is a question, not a choice.
- **Note**: evlog is stricter than the client with no effect on what the provider stores.

Then walk "What a capability check covers". Each provider feature evlog does not use is a **Gap**. Evidence is the provider page that documents it, the client file that feeds it when there is one, and the evlog field that already carries the input (an `error` with a `stack`, a `userId`, a `release`, a `duration`, a `traceId`). A feature evlog has no input for is still a gap; say so instead of dropping it. A feature that does not fit evlog (the provider's own browser SDK, session replay) is recorded as a choice with one line on why, so the next run does not reopen it.

The e2e test is part of the comparison. An adapter with no e2e file (Datadog and HyperDX today) gets that gap recorded as a proposal unless one already exists in Linear.

## 4. Deliver

**Mechanical mismatch → ready PR.** A wrong default, a missing or renamed field, a stale endpoint, a limit to lower. Follow `contributing`: branch off `main` in `/workspace/repo`, write the failing regression test first, fix, run `pnpm run lint`, `pnpm run typecheck`, and `pnpm --filter evlog exec vitest run test/adapters/<name>.test.ts`, then the full suite. Add a changeset; an adapter change is user-facing. Update the adapter docs page when it states the old value. The PR body shows the upstream line and ours side by side, names the client version, and states what the provider will store differently after the change. Read CI, fix what fails, request the code owners as reviewers. One mismatch per PR unless several are the same kind on one adapter; then one PR for that adapter. At most two PRs per run.

**Philosophy mismatch or question → Linear issue** via `linear__CreateIssue` on the evlog team. State what the client does, what evlog does, the upstream evidence, who would notice, and the decision to make. Search with `linear__SearchEntities` first; a recurring mismatch updates its issue with `linear__UpdateIssue`.

**Capability gap → Linear proposal, never a PR.** A new feature is the maintainers' call, whatever its size. Search open pull requests with `github__searchIssues` and Linear with `linear__SearchEntities` first: a gap already covered by an open PR or issue gets the link in the thread and nothing new. Otherwise file one issue per gap, stating what the feature gives the user, the provider page, the client file that feeds it when there is one, the evlog fields that would feed it, whether it would be opt-in, and what a user of both the provider's SDK and evlog would see twice. Rank the gaps in the thread by what a user of that provider would miss most.

**Move the pin.** In a real run, once every mismatch and every gap on an adapter is in a PR, in an issue, or recorded as a choice, update that row's `Aligned to` to `<package> <version> @ <short SHA of main>`, or `docs <YYYY-MM-DD> @ <short SHA of main>` for a row with no client, in the same PR as the fixes, or in its own `docs:` PR when nothing needed fixing. A pin never moves past a mismatch or a gap that has no destination. In the same PR, fix every marker the report flagged as `moved`, `missing`, `missing-at-pin`, or `quote-missing`, or that carries `quoteFound: false`, so it points at what the adapter follows now; a pin never moves past a marker that points nowhere or quotes text that is gone. A marker that reports `error` or `unreachable` was never compared: run `pnpm upstream --json` again, and when it still fails, record the error as the blocker in the thread and leave that adapter's pin where it is.

Then post one line per adapter to the thread: aligned, or the PR and issue links inline.

## When nothing is warranted

Both adapters match their client and use every provider feature evlog can feed: move the two pins in one `docs:` PR, finish the board task with its link, and post that link in the thread in one line. Never invent a mismatch or a gap, never file an issue to record that an adapter is aligned, and never open a PR that only touches the pin table alongside a code change.
