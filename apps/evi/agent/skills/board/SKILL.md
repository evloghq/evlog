---
name: board
description: Report Evi's work on the maintainer's OSS board, and pick up tasks other agents queued there. Load this at the start of every scheduled run, before the first write of any task someone asked for (a branch, a pull request, an issue, a Linear document), and when asked to check the board, take a task from it, or hand work to another agent.
---

# The OSS board

The board is where the maintainer sees what every one of his agents is doing. Grok Bot and its scouts queue findings there, Amp and Claude Code report their sessions there, and his briefs read it. Work that is not on the board is invisible to all of them, and two agents can do the same work without either noticing. The tools are `board__*` (one `eve__search` for `board__`).

## Every task

A task is a scheduled run, or work someone asked for in Slack, Linear, GitHub or iMessage that ends in a write. A question answered in conversation is not one. One session is one task: a follow-up in the same thread logs to the task it already started.

1. **Before the first write**, or at the start of a scheduled run, call `board__start_task` with `repo` set to the repository the work lands in, `harness: 'evi'`, a short `title` (the schedule's name for a scheduled run), a one-paragraph `brief` of what the task will do, and the thread's link as `sessionUrl` when you have one, so a resumed session claims the same task. Keep the returned `taskId`, `token` and `epoch`.
2. Read the `fleetContext`. Follow every enabled `pinnedRules` entry for the rest of the task. When `collisionWarnings` or `activeSiblingTasks` cover the same files or the same finding, do not duplicate it: leave that part out and name the overlapping task in your summary. When someone asked for the work, tell them about the overlap before going on.
3. **At milestones**, `board__log_work`: each pull request you open (with `prUrl`), and a blocker that stops the work.
4. **At the end**, `board__finish_task`:
   - `done` with a `summary` and the `prUrl` when the task delivered a pull request, an issue, or a document.
   - `abandoned` with one line saying why when the task found nothing worth delivering, or the person dropped it. For a scheduled run, that line is the whole report.
   - `failed` when an error stopped it, naming what failed and what was already delivered.

If `board__start_task` fails, say so in your reply and carry on: the board is a report, not a gate.

## Scheduled runs in Slack

The board replaces the "nothing found" message. When the run delivered nothing and needs nothing from the maintainer, finish the task as `abandoned` and call `no_reply`. Post in the thread only when there is a pull request to review, a decision to make, or a failure the maintainer must know about: one line per artifact, with links. Nothing is posted before your reply, so it opens the thread: start it with the routine's name. This overrides any routine skill that asks for a one-line status on an empty run. When the board is unavailable, post that line instead, with the board failure, so the run is not lost.

## Taking a queued task

`board__list_tasks` with `repo` and `state: 'ready'` lists what other agents queued. Claim one with `board__start_task` and its `taskId` only when it needs what you have and they lack: the repository sandbox, CI, the deploy and telemetry connections. Leave anything that needs prose, design, or a judgment the brief does not settle. Then deliver it like any other change, through the `contributing` skill.

## Handing work off

A finding you cannot settle yourself (a decision, a page that needs rewriting, a capability gap) goes back on the board with `board__manage_tasks` and `action: 'queue'`: a title that states it, a brief with the evidence and links, and the decision needed. Search `board__list_tasks` with `state: 'open'` first, so a recurring finding is not queued twice. Never cancel, reopen or unblock a task you did not create.
