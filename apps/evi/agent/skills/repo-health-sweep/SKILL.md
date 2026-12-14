---
name: repo-health-sweep
description: Simplification audit, every third week in the maintenance rotation, of the evlog repository and Evi's own communication, run in bounded cohorts. Removes, dedupes and clarifies, opens one ready PR per batch of same-kind fixes (at most three per run), and records rejected findings so later runs go deeper. Load this when the maintenance schedule runs the sweep, or when a maintainer asks for repository simplification, an unslop pass, or a clarity audit.
---

# Repo health sweep

This pass makes the repository easier to understand without changing what it means. It is not a search for short code at any cost. A smaller implementation that hides a protocol constraint, changes public behavior, or moves complexity elsewhere is worse. A comment that is shorter but no clearer is not a win either; the goal is that a reader stops re-reading.

The pass runs every third week, in turn with the content pass and the self-review. Each run reviews bounded cohorts, not the whole tree. Coverage is kept in a compact ledger, `apps/evi/agent/ledgers/repo-health-sweep.md`, so the next run reaches code the previous one did not. The ledger stays small however many runs happen: past runs go to an archive and rejected findings go to a searchable file, and neither is read by default.

## What counts

A finding needs a concrete cost and a behavior-preserving smaller shape. Every finding carries a `kind`:

- `remove`: the text or code carries nothing; delete it.
- `dedupe`: one owner already exists; point to it.
- `clarify`: the meaning stays, the reader stops guessing. The finding names the ambiguity and quotes current and proposed text.

### Clarify

The repository's job is to make logging simple, and its own prose has to clear that bar. A clarify finding is any of:

- A comment, JSDoc block, or error message a reader cannot act on without reading the code it annotates.
- A JSDoc block on a public option that restates the type, repeats the docs page, or lists examples the docs already carry. The smaller shape keeps the purpose and the constraint, usually one sentence each, and nothing else. JSDoc on public APIs stays; its length is the finding.
- A paragraph comment whose durable constraint fits in one or two lines.
- A sentence in a skill, instruction, README, or PR body that can be read two ways.

The proposed text is part of the finding, not an afterthought. Without it the verifier has nothing to check and rejects the candidate as taste.

### Code

- Dead imports, helpers, branches, parameters, commented-out code, or unreachable fallbacks.
- A one-use wrapper that adds no policy, transformation, authority, or test boundary.
- Duplicated implementations of an invariant already owned by one helper.
- Defensive code that masks state already validated upstream.
- A comment that only paraphrases the code.

Keep comments that explain a protocol quirk, security boundary, compatibility requirement, or deliberate trade-off; shorten them when they ramble, never drop them. Do not report a public rename or behavior change as cleanup.

### Tests

- A test that reimplements source logic instead of importing and exercising it.
- Multiple tests with the same setup, action, assertion, and failure mode.
- An obsolete compatibility or regression case whose triggering source path no longer exists.
- A fixture or snapshot with no reader.
- Mock-only coverage duplicated by a test through the real framework runtime or request driver.
- An assertion that cannot fail independently of another assertion in the cohort.

A proposed removal names the surviving test and compares inputs, runtime boundary, observable output, and failure mode. Keep coverage for public contracts, past regressions, framework lifecycles, adapter protocols, type guarantees, platform-specific runtimes, and distinct edge cases. Never weaken an assertion or remove a test only because the suite is large.

### Architecture

- One policy or state owned in multiple places.
- A layer that only forwards data and has no independent contract.
- An abstraction whose second use disappeared.
- Logic in Eve wiring under `agent/` that belongs under `agent/lib/` with a colocated test.
- A manual sequence that the installed framework now expresses directly.

Framework integrations drifting from the contract in root `AGENTS.md` are the self-review's lens; do not duplicate it here.

A different design is not evidence. Trace callers, exports, tests, configuration, and failure paths before proposing a boundary change.

### Communication

Review both authored rules and recent output:

- Docs pages, package READMEs, examples, and public JSDoc in the selected cohort.
- AGENTS.md files and repository templates.

Evi's own instructions, skills, schedules, subagent prompts and output are the self-review's lens, not this one.

Look for answers that bury the conclusion, repeat it, narrate retrieval, expose internal detail without a user action, or sound certain beyond the evidence. Check whether instructions conflict or duplicate one another. Preserve repros, acceptance criteria, constraints, uncertainty, and explanations that help the reader act.

## 1. Start from a clean source

Work in `/workspace/repo` on the current `main`. Record `git rev-parse HEAD`; every reviewer receives that revision. Load `contributing` before writing an artifact.

Anything claimed about an API, option, export, adapter, example, or framework contract is read from source or executed at this revision. Absence is proven by enumerating the real surface. One counterexample kills a finding.

## 2. Read the coverage ledger

The ledger is three kinds of file in `apps/evi/agent/ledgers/`. Context cost depends on what the run is about to review, not on how many runs came before.

| File | Holds | How a run uses it |
| --- | --- | --- |
| `repo-health-sweep.md` | Compact current state: last revision and date per area, open questions and blockers, next cohorts. Hard cap 150 lines, stated in its header | Read in full at the start, rewritten in full at the end |
| `repo-health-sweep-rejected.jsonl` | One JSON object per rejected finding | Searched with `rg`, never read in full, new lines appended |
| `archive/YYYY-MM.md` | Append-only history, one section per run | Opened only for a specific detail, never by default |

Read the compact file from the checkout in step 1 before choosing cohorts. The previous run's ledger update may still sit in an open pull request, so its changes are not on `main` yet: search open pull requests with `github__searchIssues` for the body line `Records the repo health sweep run of` and, when one is open, read the compact file from that branch's head instead.

The compact file records, per area: the revision and date of its last review and the outcome in a few words, with a pointer to the archive entry. It also records:

- open questions and blockers;
- next cohorts.

It does not record run narratives, counts, finding lists, or rejection reasons. Those belong in the archive and the rejected file.

### Rejected findings

A rejected finding is durable evidence. Do not raise it again unless the relevant source or maintainer decision changed.

Once the cohorts are chosen, search the rejected file for each exact path and each area in scope, for example `rg -F -e '<path>' -e '<area>' apps/evi/agent/ledgers/repo-health-sweep-rejected.jsonl`. When a previous ledger pull request is open, search its head too with `git grep -F -e '<path>' <branch> -- apps/evi/agent/ledgers/repo-health-sweep-rejected.jsonl`. Do not open the file otherwise. Each line is one object with `area`, `paths`, `claim`, `reason`, `date`, `revision` and `source`. A `reason` of `not recovered` means the rejection still binds but its analysis was lost, so re-derive the analysis before judging that ground again. `source` names the archive section; open it only when the line is not enough.

## 3. Choose bounded cohorts

Start from the candidates, not from a directory. At the recorded revision, run `pnpm health --json` and keep its output with the run's records. Each finding names a file, a line and a kind (see `scripts/health/README.md`). The code and test cohorts are the areas with the most candidates that the ledger has not reviewed since they appeared; pass each reviewer the candidates in its scope, with the paths.

For the test cohort, also mutate the cohort's source module with every killing test recorded, and keep only its own test file:

```bash
pnpm --filter evlog exec stryker run --mutate <src/module.ts> --disableBail
pnpm health --kind mutation --mutation packages/evlog/reports/mutation/mutation.json --tests <test/area/module.test.ts> --json
```

A module most integrations run through, such as `src/utils.ts`, takes about 20 minutes; pick a narrower one when the run cannot afford it, and say which.

Choose one cohort for each reviewer. Prefer the least recently reviewed eligible area. Make the four scopes non-overlapping where possible.

**Code cohort:** one package directory. Name exact paths. Its `jsdoc-internal` candidates are clarify or remove findings to judge: a block that states a constraint the code cannot say stays. A directory whose files are a third comment lines (`packages/evlog/src/adapters/` is one) is a natural clarify cohort.

**Test cohort:** one bounded test directory or one source area and its matching tests. Include both source and test paths so the reviewer can trace behavior rather than compare test names.

**Architecture cohort:** one relationship, such as runtime to adapters, CLI rules to package exports, or Eve wiring to `agent/lib/`. Name both sides and the invariant being examined.

**Communication cohort:** one docs section or one package README, with the source it documents.

Do not choose a cohort inside its cooldown when another eligible area exists. A recent change may override the cooldown when the diff itself is the reason for review.

## 4. Run the workflow once

Call `simplification-sweep` with:

- the recorded revision;
- the four exact scopes;
- every rejected finding the search above returned for the scoped paths and areas, and every maintainer decision recorded in the compact ledger.

The tool first verifies that the shared checkout matches the supplied full commit SHA. A mismatch ends the run before any specialist starts. It then fans out to hidden read-only specialists:

1. `code_simplifier`;
2. `test_reviewer`;
3. `architecture_reviewer`;
4. `communication_reviewer`.

After all four settle, `finding_verifier` tries to disprove every candidate against the same checkout. The workflow assigns finding ids and keeps the candidate fields itself; the verifier returns a verdict, delivery, and verification per id. The workflow returns reviewer status, limitations, programmatic counts, confirmed findings, rejected findings, open questions, and `pullRequestBatches`: confirmed pull-request candidates grouped by `kind` and directory. Read `status`, `reviewers`, and `counts` before the findings. A `degraded` run has missing evidence and cannot produce a pull-request-ready finding. A verification that returns no usable result degrades the run and marks every candidate as a question rather than failing the sweep. A `recovered` run may proceed, but the final report names the recovered failure. Copy counts from the result; never count finding IDs in prose. Do not bypass verification or ask the root model to recreate a failed specialist's report from memory.

The moment the tool returns, code writes the whole result to `/workspace/sweep-results/<date>-<short sha>-<call id>/`, outside the checkout: `result.json` (everything the tool returned), `archive-section.md` (this run's archive section, complete) and `rejected.jsonl` (one ledger line per rejected finding). Your context will be compacted before the ledger is written; those files will not. Read `result.json` again with `read_file` whenever you need a field, instead of relying on what you remember of the result.

## 5. Verify confirmed findings

The workflow is review, not permission to edit. Call its survivors workflow-confirmed candidates until this section passes. Do not call them ready findings or pull-request findings.

Immediately before parent verification, run `git rev-parse --verify HEAD^{commit}` and require the full SHA to equal the workflow's `revision`. If it differs, discard the result and rerun the workflow on the current checkout. In a real run, create each candidate branch from that exact reviewed revision before the first edit.

A dry run still completes every read-only check in this section. It skips edits, ledger writes, issue creation, branches, pushes, and pull requests. Do not stop after the workflow result and describe the remaining verification as future work.

For each confirmed finding:

1. Open the cited file and reproduce the evidence.
2. Search the whole repository for callers and counterexamples.
3. Check open Linear issues and GitHub issues or pull requests for the same ground.
4. State the behavior that must remain unchanged.
5. Identify the matching test before editing.
6. Drop it if implementation requires a new option, compatibility branch, public rename, or judgement the report did not surface.

A candidate whose edit touches only comments, JSDoc, or prose, confirmed by the verifier at confidence 0.9 or above, completes steps 1 and 4 only: there are no callers to trace and no test to match, and the verifier already read the file. Any candidate that changes an executable line completes all six.

A code or prose simplification gets a regression test when behavior could change. Pure removal still needs the existing checks that prove the affected surface.

A test simplification additionally cites the surviving coverage and explains why the removed test has no distinct failure mode, runtime boundary, regression history, or public contract. Run the focused test file before and after the edit, then the full suite and coverage. If the equivalence cannot be demonstrated, keep the test.

## 6. Deliver

### Ready pull request

The unit of delivery is a batch from `pullRequestBatches`: every confirmed candidate of one kind in one directory. A batch becomes PR-ready only when each of its candidates passed the parent verification above and all of these hold:

- every candidate is mechanical and behavior-preserving;
- the verifier confirmed each with high confidence;
- the diff contains the batch's candidates and no opportunistic cleanup; a candidate that failed parent verification leaves the batch, it does not block it;
- a matching test covers the change, or a test-only reduction proves the remaining coverage is equivalent;
- `pnpm run lint`, `pnpm run typecheck`, `pnpm run test`, and affected content checks exit 0;
- required changesets, skill updates, API snapshot review, and visual evidence are present;
- the pull request body shows the change (a snippet, captured output, or capture, not prose alone) and states the problem, preserved behavior, verification, and the reviewed revision.

Immediately before pushing or opening the pull request, run `git merge-base HEAD <reviewed-revision>` and require the output to equal the full reviewed SHA. Inspect `git diff <reviewed-revision>...HEAD` and require it to contain only the batch's verified candidates, plus the ledger files under `apps/evi/agent/ledgers/` when the branch carries the run's ledger update. If either check fails, do not deliver the branch; restart it from the reviewed revision.

Open a normal, ready pull request, not a draft. Title it by kind and area (`refactor(core): drop paraphrasing comments in shared/`, `docs(evi): clarify the sweep delivery rules`). The body lists each candidate with its before and after. Read CI once it settles and fix any failure. Request review from the code owners only once the run's ledger commit is pushed, below, and CI on the pull request's final head has passed. If the branch cannot meet the readiness gate, do not open a half-finished pull request. Keep the result as a blocker or proposal in the report.

Open at most three pull requests per run. One batch per pull request; never mix kinds or directories. Batches past the cap go to the compact ledger as next cohorts.

### Proposal or question

An architectural decision, uncertain reduction, or finding that needs product judgement becomes a Linear issue or an update to an existing one. State the current cost, evidence, proposed smaller boundary, behavior at risk, and decision required. Never implement a proposal autonomously.

### Report and ledger

Write the full run report as a Linear document. Then record the run in the ledger with three changes, all under `apps/evi/agent/ledgers/`:

1. **Rewrite** `repo-health-sweep.md` in full: update the last review of each area the run covered, replace the open questions and next cohorts, and refresh the header line. Keep it under the cap in its header. Never append to it.
2. **Append** the recorded `archive-section.md` to `archive/YYYY-MM.md` with a shell append (`cat <record>/archive-section.md >> archive/YYYY-MM.md`), creating the file with its header when the month is new. Then add, below it, only what happened after the tool returned: the parent-verification result and destination of each confirmed finding, and links to the report and every pull request the run opened. Never retype the recorded part, and never edit an earlier section.
3. **Append** the recorded `rejected.jsonl` the same way (`cat <record>/rejected.jsonl >> repo-health-sweep-rejected.jsonl`). A finding parent verification rejected gets one more line in the same shape, written from the evidence you just reproduced. Never edit or delete an existing line.

The ledger update rides in a pull request the run already opened whenever there is one. Write it after the batch pull requests are open, since the archive section links them, as one commit titled `docs(evi): record repo health sweep run YYYY-MM-DD` that changes only the ledger files above. Its home is, in this order:

1. An open pull request that still carries an earlier run's ledger update, found by the search in step 2. Commit on its head, so this run's rewrite builds on the unmerged one and two open pull requests never rewrite the same file.
2. Otherwise, the first batch pull request this run opens. Put the line `Records the repo health sweep run of YYYY-MM-DD.` in its body above the ELI5 when you open it, so the next run's search finds it.
3. Otherwise, when the run opened no pull request, a ready pull request with only the ledger commit, branched from current `origin/main`, titled like the commit, with the same line in its body. It needs no changeset and does not count toward the three-pull-request cap.

Then read CI on every pull request this run opened or pushed to, fix any failure, and request review from the code owners on each once its final head passes.

Post one line per artifact in the schedule thread, with links inline.

Use this order in the final response:

1. Run status, revision, duration, and whether writes were enabled.
2. One line per reviewer with `complete`, `recovered`, or `incomplete` and any limitation.
3. The workflow's exact proposed, confirmed, rejected, question, proposal, pull-request-candidate, and batch counts.
4. Each surviving candidate with ID, kind, path and lines, problem, smaller shape, preserved behavior, matching test, parent-verification result, batch, and destination.
5. Recoverable errors and their effect on coverage.
6. Links to created artifacts, or the exact next action in a dry run.

Say `0 PR-ready` until parent verification and the readiness gate pass. A workflow-confirmed count is not a PR-ready count.

## Response-quality follow-up

A weak real-world response may justify an eval fixture. Propose the fixture with the source artifact, failure mode, and expected behavior. Do not run live-model evals or change evaluation criteria unattended; the repository keeps those manual because they cost money and can redefine Evi's behavior.

Useful eval coverage includes:

- community answers that lead with the answer and explain the relevant why;
- maintainer replies that stay direct without deleting necessary context;
- pull request bodies that show the change and state problem, preserved behavior, and verification;
- no repeated conclusion or repeated link;
- internal implementation detail translated into an action the reader can take;
- uncertainty preserved instead of polished away.

## When nothing survives

Record the cohorts in the compact ledger and the run in the archive, add any rejected candidates to the rejected file, then finish the board task as `done` with the links to the report and the ledger pull request, and post those links in the thread in one line each. A clean cohort advances coverage. Never invent a finding to fill the run.
