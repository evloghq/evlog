---
name: upstream-sync
description: Check the eve and Vercel Connect ecosystem for new features and fixes, adopt them, and replace workarounds with the real improvements. Version bumps are Renovate's. Load this when the upstream-sync schedule fires, or when asked to check for eve or @vercel/connect updates.
---

# Upstream sync

The frameworks this app runs on move independently: eve and its satellites (@agent-browser/eve, @github-tools/eve-extension) from vercel/eve, and @vercel/connect from vercel/vercel. The weekly run checks them and adopts what is worth adopting. Renovate opens the version bumps in one grouped weekly PR and Alfred merges the green ones, so this run never opens a bump-only PR. Its PRs are the adoption that a bump alone does not do, opened only after verification. The PRs are the deliverable; nothing merges without a human.

## 1. What changed upstream

- Installed versions: `apps/evi/package.json`.
- Latest published versions: `npm view <pkg> version` from the sandbox, or the npm registry page, for `eve`, `@agent-browser/eve`, `@github-tools/eve-extension`, `@vercel/connect`.
- Code that follows them: `pnpm upstream --json` in `/workspace/repo` reports each `@upstream` marker on `eve` or `@vercel/connect` whose upstream declaration changed between its pin in `scripts/upstream/pins.json`, the last version this run reviewed, and the latest release. A bump Renovate merged since then still shows. Read those diffs first: a type change surfaces in typecheck, a shape evlog copied or parses from `unknown` only surfaces here.
- Release notes: GitHub releases on `vercel/eve`, `vercel-labs/agent-browser`, `vercel-labs/github-tools`, and the `packages/connect` changelog in `vercel/vercel`. For behavior changes, `eve.dev/docs` and the installed `node_modules/eve/docs`.

## 2. Map onto this repo

- **eve APIs**: everything under `agent/` (channels, connections, extensions, schedules, sandbox.ts). `node_modules/eve/docs` is the framework reference.
- **@vercel/connect/eve**: `channels/slack.ts`, `channels/photon.ts`, `channels/linear.ts`, `connections/vercel.ts`, `lib/github/credentials.ts`.
- **@agent-browser/eve**: `sandbox.ts`, `extensions/browser.ts`. **@github-tools/eve-extension**: `extensions/github.ts`.
- **packages/evlog/src/eve**: the evlog integration for eve. A change there is user-facing and needs a changeset.
- **docs/notes.md**: the "eve", "github-tools" and "Vercel Connect" sections record workarounds. A newer version that fixes one means the workaround goes and the note goes with it.

## 3. Deliver the PRs

- A Renovate PR for these packages, or the grouped `evi` PR whatever dependency it bumps, whose CI fails: fix it on that branch, passing its number as `pullRequest` to `git__push`. Never open a second bump PR.
- Separately from any repair, one ready PR per coherent adoption: a new capability put to use, or a workaround replaced. Never bundle unrelated updates.
- Branch off `main` in `/workspace/repo`, apply the change, run `pnpm run lint`, `pnpm run typecheck` and `pnpm run test`. Add a changeset when a consumer of evlog would notice the change.
- **Move the pin.** When the report flagged an `eve` or `@vercel/connect` marker, and every flagged change is adopted in a PR, filed in Linear, or judged irrelevant with one line on why, set that package's entry in `scripts/upstream/pins.json` to the latest version you reviewed and fix any marker reported `missing` or `missing-at-pin` first: a pin never moves while a marker on that package points nowhere. A rename is the exception: when a marker reports `moved`, or `missing` because upstream renamed the declaration, diff the old path or declaration at the pin against its replacement at the latest version, then point the marker at the replacement in the same PR that moves the pin. Do it in the adoption PR, or in its own `chore:` PR when nothing needed adopting. A pin never moves past a change nobody read. A marker on that package that reports `error` was never compared: run `pnpm upstream --json` again, and when it still fails, record the error as the blocker in the thread and leave that package's pin where it is. When every marker reports `unchanged`, leave the pin.
- Push the branch and open a normal PR only when the local readiness gate in `contributing` is complete. Read CI, fix required failures, then request the code owners as reviewers. If the change cannot clear the gate, report the blocker instead of opening a draft.

## 4. Track what needs a human in Linear

A ready PR is its own artifact and needs nothing else. But an upstream finding that could **not** become a safe PR (a deprecation to plan around, a breaking change to schedule, a new capability worth adopting deliberately) becomes a **Linear issue** via `linear__CreateIssue` on the evlog team: a title stating the situation, the upstream link, what it affects in this repo, and the decision the maintainers have to make. One issue per finding; search with `linear__SearchEntities` first so a recurring finding updates the existing issue (`linear__UpdateIssue`) instead of duplicating it.

Then post one summary to the thread: one line per ready PR and per Linear issue, links inline.

## When nothing is warranted

On a scheduled run where every `eve` and `@vercel/connect` marker reports `unchanged` or `ok`, and the run found no repair, adoption, or Linear finding either, and the run found no failing Renovate PR to repair, no adoption, no decision for Linear and no blocker, finish the board task as `abandoned` saying nothing in the releases affects this app, and post nothing in the thread. A run whose only outcome is a moved pin opens that `chore:` PR and posts its link in one line. Asked directly, reply with that in one line. Never invent work to fill the run, and never open a Linear issue to say nothing happened.
