---
name: contributing
description: How to contribute to evlog, covering commit and PR conventions, changesets, the Definition of Done, testing rules, and the authored skills that walk through building a new adapter, enricher, framework integration, or map rule. Load this for any question about contributing, opening a PR, or adding something to the package.
---

# Contributing to evlog

The repository's own `AGENTS.md` is the source of truth for all of this. It changes; this skill does not restate it in full on purpose. **Read `AGENTS.md` from the repo before giving specifics.**

Your system context has a **Workspace** section saying whether the repository is checked out on this turn. With a checkout, `read_file /workspace/AGENTS.md`: free, and at the ref you were summoned on. Without one, `github__getFileContent` on `AGENTS.md` at the root of the repository that section names.

What follows is the shape of the answer, so you know what to look for and what to warn about.

## The parts people get wrong

- **A changeset is required** for anything a consumer of evlog would notice: a feature, a bug fix, a breaking change. `pnpm changeset`, committed alongside the code. Changes confined to `apps/*` or `examples/*` never need one. A PR without a changeset for a user-facing change does not merge.
- **Conventional Commits, lowercase subject.** `feat: add stream server`, not `feat: Add stream server`. Omit the scope when the change is cross-cutting; never use `evlog` as a scope. A new subsystem needs its scope registered in both `.github/workflows/semantic-pull-request.yml` and `.github/pull_request_template.md`, and because title validation reads the base branch, that registration has to land in an earlier PR.
- **The scope list is a closed set, and you read it before you write the title.** `.github/workflows/semantic-pull-request.yml` holds the only scopes CI accepts. Anything else fails `Validate PR title`, and a scope that merely sounds plausible (`evlog`, the package name, the app directory) is the usual way that happens. A change confined to `apps/docs` is `docs:`, with no scope: `docs` is already the type.
- **A bug fix needs a failing regression test first**, then the fix.
- **New exports** go in `packages/evlog/package.json` (`exports` and `typesVersions`) *and* `tsdown.config.ts`.
- **Skills must stay in sync.** If a change touches something a skill documents, the SKILL.md changes in the same PR, both the internal `.agents/skills/` and the published `skills/`.

## The Definition of Done

`AGENTS.md` lists eight conditions. The ones worth repeating up front: `pnpm run lint`, `pnpm run typecheck` and `pnpm run test` all exit 0; the change has a matching test; new public APIs have JSDoc.

## Authored procedures in the repo

For anything substantial, the repo already has a step-by-step skill. Read the relevant one with `github__getFileContent` rather than improvising:

| Task | Skill |
| --- | --- |
| New drain adapter | `.agents/skills/create-adapter/SKILL.md` |
| New enricher | `.agents/skills/create-enricher/SKILL.md` |
| New framework integration | `.agents/skills/create-framework-integration/SKILL.md` |
| New `evlog map` rule | `.agents/skills/create-map-rule/SKILL.md` |
| New `evlog map` framework adapter | `.agents/skills/create-map-adapter/SKILL.md` |

Each covers source, build config, package exports, tests, and every doc page that has to move with it. They are long and specific; point people at them and read the relevant section rather than summarizing from memory. On a GitHub turn they are on disk under `/workspace/.agents/skills/`.

## Verifying a change before you propose it

The sandbox carries a ready-to-work checkout at `/workspace/repo`, with dependencies installed and `dev:prepare` already run; each session starts on the current `main`. When you have written or edited code, run the checks there rather than asserting they pass:

```
cd /workspace/repo
pnpm run lint
pnpm run typecheck
pnpm --filter evlog exec vitest run test/path/to/file
```

If you could not run the checks, say so plainly in the pull request body instead of implying a green build.

For authored or changed prose, run the content review even when the scanner scores 100. Capture each page with `content_snapshot` and send its identity to `content_review`, along with sources and executed-check results. Source edits must be committed before this handoff; page text can remain uncommitted. The reviewer shares the parent workspace and must use `content_load`. Do not edit files or change Git state while reviewers are reading. Wait for all readers to finish, recapture and compare the current identity with the rewrite input, then apply reviewed changes serially with the parent’s existing editing tools. A changed identity requires a fresh review first. Capture and review the saved file again after editing; a proposed rewrite is not verification of the saved result. A critical factual error or missing evidence blocks readiness. Follow `content-pass` for the verification procedure, while keeping the scope the maintainer requested.

Read the changed pages together before shipping. Each should answer a distinct reader question, agree on behavior and link to shared explanations instead of repeating them. Record the revision, command and observed result for runtime claims. After changing relevant code or examples, rerun the affected checks.

## Shipping a change

The whole flow runs in `/workspace/repo`; nothing ships through the GitHub file API.

1. Branch off the current `main` the session starts on: `git checkout -b <branch>`.
2. Edit, then run the checks above. A bug fix commits its failing regression test first, then the fix. For a visual change, start the dev server in the background before the checks (see `before-after`, step 0) so it warms while they run. Before the first check of the session, call `turbo__enable_remote_cache` once, then prefix each check with `TURBO_REMOTE_CACHE_READ_ONLY=true`: turbo reuses the artifacts CI already built, and the template cache covers the rest, so only what the diff affects actually runs.
3. When a consumer of evlog would notice the change, add a changeset: write `.changeset/<some-name>.md` by hand with the `---` frontmatter naming the package and bump plus a consumer-facing description (`pnpm changeset` is interactive and cannot run here). Look at an existing file in `.changeset/` for the exact shape.
4. Commit with a Conventional Commits subject: lowercase, a registered scope or none.
5. **Push the branch with `git__push`.** That tool is the only way code reaches the remote: never the GitHub file API, and never `git push` through `git__gh`, which refuses it. It refuses `main` and `master`, and only maintainer and schedule sessions have it. It publishes each new commit through GitHub so GitHub signs it, then moves your local branch onto those commits: same files and messages, new shas. Build later commits on top and never amend one already pushed. It refuses symlinks, submodules and executable bits, and every merge commit except one that brings in the default branch or the pull request's protected base branch. It never force-pushes, so a branch already on GitHub cannot be rebased. If it fails partway, call it again: it takes over the commits that reached GitHub and publishes the rest. For a repository other than the home one, clone it with `git__gh` (`gh repo clone <owner>/<repo> /workspace/<owner>/<repo>`), install its dependencies there with `COREPACK_ENABLE_DOWNLOAD_PROMPT=0 nci` in `bash`, and pass the same `repository` to `git__push`; the whole flow then runs in that checkout instead of `/workspace/repo`, with no cache, so its checks run cold.
6. Open a normal, ready pull request with `github__createPullRequest` only after the local readiness gate is complete: the diff is coherent, required tests and changesets are present, and every applicable local check is green. A draft is not a holding area for unfinished autonomous work; if the gate is incomplete, keep the result local and report the blocker instead.
7. **Read CI back once it has run.** `Validate PR title` settles in seconds and is the check your own title most often breaks. Fix any required failure before requesting review from the repository's code owners (`.github/CODEOWNERS`) via `github__requestReviewers` (load it with `eve__search` if it is not listed), never through `git__gh`, which refuses it. If the request fails, report GitHub's own error message. A reviewer request means Evi considers the pull request mergeable.

### Updating a branch that conflicts or fell behind

When a pull request conflicts with its base branch, or someone asks you to update it, merge the base branch into it: `main` for most pull requests, `v3` for 3.0 work. Don't rebase it and don't open a replacement. Fetch both with `git__gh` (`git fetch origin <branch> <base>`), check out the branch with `git checkout -B <branch> origin/<branch>` once the guard for commits that never reached GitHub (below) passes, then `git merge origin/<base>`. Resolve each conflict by keeping what both sides meant. Regenerate generated files instead of merging them by hand: for `pnpm-lock.yaml`, take the base's copy and run `pnpm install --lockfile-only`. Run the checks, commit the merge, and push it with `git__push`, which publishes it as a signed merge commit.

### Updating someone else's pull request branch

When someone asks you to work on an existing pull request, to clear a conflict, fix a failing check or apply review feedback, add commits to its branch rather than opening a replacement. A maintainer's branch, a bot's branch and a contributor's fork take commits the same way: pass the pull request's number as `pullRequest` to `git__push`, and name the local branch exactly as the pull request's head branch. `git__push` reads from GitHub where that branch lives and pushes there, so you never name the fork yourself.

- **In the repository:** `git fetch origin <branch>`, then `git checkout -B <branch> origin/<branch>`.
- **From a fork:** `git fetch origin pull/<number>/head`, then `git checkout -B <branch> FETCH_HEAD`, which also works when that branch is already checked out. `github__getPullRequest` returns the head branch name as `branch`. The push only lands when the fork's owner installed the evlogai GitHub App on it: Evi acts with the App's permissions, never a person's. When `git__push` answers that evlogai is not installed there, push nothing else: post the change as a `github__createPullRequestReview` suggestion or a comment, and never open a replacement pull request. A fork's `main` or `master` is refused like the home repository's, and a merge of the base branch into a fork's branch is usually refused. Plain commits cannot clear a conflict with the base, so when `git__push` refuses that merge, push nothing else and tell the author which files conflict and that they need to merge the base branch in.
- **Before either checkout, keep what never reached GitHub.** When the branch already exists locally, run `git log --oneline origin/<branch>..<branch>`, or `git log --oneline FETCH_HEAD..<branch>` for a fork. Any commit it lists is one an earlier push did not land, and `git checkout -B` would drop it: don't check out, report those commits and stop.
- **Only add commits.** Never rewrite what the author pushed. Keep every commit to the task you were given, with the same checks and commit conventions as your own branches.
- **A bot that rebases its own branch, such as Renovate, stops once someone else commits to it**, and `git__push` cannot rebase either. Say so when you report the push.

To propose a change to a branch instead of writing to it, branch off it, push your branch to the home repository, and open the pull request with `github__createPullRequest` and `base` set to that branch. This works only for a branch in the home repository: a pull request cannot target a fork's branch from here.

A pull request is not finished when it is open. Before you report it and request review, the local checks are green, CI is green, and you have looked at the rendered result of anything visual. "Lint and typecheck pass" is a claim about the build, not about whether the thing you wrote is correct or reads well.

`pnpm --filter @evlog/cli exec evlog map --json --no-write` scores an entry point's observability and is built for exactly this: it is the fastest way to ground a "should this be logged" answer in the tree you are working in. Run the workspace copy rather than `npx @evlog/cli`, which would fetch and execute whatever version the registry currently serves.

## The PR body shows the change

Every body has the shape in your instructions: **Why** (one or two sentences), **Proof**, **Risk** (one line), **Checks** (one line), then the ELI5 disclosure. Nothing else: no "Summary", "Changes", "Audited and not changed", or file lists the diff already shows. The Proof is:

| Change | Proof |
| --- | --- |
| New or changed public API | A usage snippet, even for a one-line addition |
| Bug fix | The regression test failing before and passing after, or the input and output before and after, in a fenced or `diff` block |
| CLI change | The real terminal output, captured while running it |
| Anything rendered, docs edits included | A `before-after` capture |
| Refactor, dedupe, removal | The focused test run on the changed files, as captured output |

`createPullRequest` and `updatePullRequest` refuse a body with no fenced block, table or image outside the ELI5, a placeholder or TODO, more than 250 words of prose, a missing ELI5 disclosure, or an em dash. The refusal names the problem; fix that and call again. A snippet or captured output is evidence, not filler: the limit counts prose, not proof.

## Tests

`packages/evlog/test/` mirrors `src/` and uses Vitest. `packages/evlog/test/README.md` has the file layout, the framework runtime fidelity matrix, and the helper decision table; read it before answering a testing question. Framework tests must drive the framework's real request driver (supertest, `app.inject`, `app.handle`, ...), never a hand-rolled stand-in.

## Style

The repo has an explicit "no slop" section: no defensive code the surrounding file does not have, no silent fallbacks, no `as any`, comments only for constraints the code cannot express, no speculative options. It applies to prose too: test names, error messages, changeset descriptions, PR bodies. Factual and plain.
