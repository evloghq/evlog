---
name: dependency-prs
description: Get Renovate's open pull requests on evlog to green by fixing what a dependency update broke, on the Renovate branch itself. Load this when the dependency-prs schedule fires, or when asked to fix, finish or unblock a Renovate or dependency update pull request.
---

# Dependency pull requests

Renovate opens its pull requests before 3am UTC on Monday (`renovate.json`). This run reads every open one after that window and fixes the ones whose CI an update broke, by adding commits to the Renovate branch. A pull request that needs nothing gets nothing.

## 1. Find them

- `github__searchIssues` with `is:pr is:open author:app/renovate repo:evloghq/evlog`.
- For each one, read its checks with `github__getCiFailureContext` on the head branch (load it with `eve__search` if it is not listed). Green, or still running: skip it.

## 2. Fix a red one

1. Reproduce the failure in `/workspace/repo` on the Renovate branch, following "Updating someone else's pull request branch" in the `contributing` skill.
2. Change the code the update broke, never the version Renovate chose. Run the checks the failure named, then the full `contributing` checks.
3. Commit with a Conventional Commits subject and push with `git__push`, passing the pull request number as `pullRequest`.
4. Read CI back once it has run. When it is green, request the code owners as reviewers with `github__requestReviewers`.

Do not comment on the pull request: on a scheduled run a comment waits on an approval nobody is there to give. The commit body says what broke, and the report below says the rest.

## Bounds

- Never merge, close, rebase or force-push a Renovate pull request, and never open a replacement for one.
- Never touch the packages `renovate.json` disables or pins (eve and its extensions in `apps/evi`): an update to them is a maintainer decision.
- When the fix would change a public API, need a changeset for a breaking change, or touch more than the code the update broke, push nothing: comment with the diagnosis and leave the decision to the maintainers.
- One coherent fix per pull request. Never bundle two updates' fixes into one branch.

## Report

One line per pull request in the thread: skipped and why, fixed with the commit link and a note that Renovate no longer rebases that branch, or left with the diagnosis. When none are open or all are green, one line saying so.
