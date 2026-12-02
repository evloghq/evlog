# Authorization on the GitHub channel

Design note, in two halves. What runs today: a principal gate (`isMaintainer` in
`agent/lib/trust.ts`, backed by `MAINTAINER_PRINCIPALS`), a per-tool
`requireApproval` map on the GitHub extension (`agent/extensions/github.ts`),
and `writePolicy` in `agent/lib/github/label-approval.ts`, which auto-approves
maintainers, asks everyone else, and denies autonomous turns outright. What is
still a proposal: the `tier` / `threadTier` attribute the rest of this page
builds on. A comment reaches Evi only from someone with Maintain or Admin on
the thread's repository (`respondTo: 'maintainers'` on the channel), and with
`actAs: 'caller'` their calls run as the App only where that role allows. The
tier attribute has to land before that gate widens.
It is not a prerequisite for the autonomous hooks: `onIssue` is already wired,
and `writePolicy` covers those turns.

## Approval is not an authorization control here

Evi carries the maintainer tool surface, and the GitHub extension routes almost
every write through its own predicate in `requireApproval`. Only the two
omitted writes, `closeIssue` and `createPullRequestReview`, fall back to the
SDK's `always()` default. On Slack or the web that is a real control.
On GitHub it is not, for three compounding reasons:

1. **There is no approval card.** Per eve's GitHub channel docs, "an approval
   or question posts as a comment. The user answers it with a reply comment."
   It is a comment.
2. **Whoever replies first answers it.** The binding mechanism exists upstream:
   eve captures the requester's auth on the pending request and exports
   `ApprovalResponsePolicy`, which decides whether the responder may settle the
   call. This deployment configures none, so on GitHub an attacker can approve
   their own write.
3. **Autonomous turns have nobody to ask.** The channel already wires `onIssue`,
   and its answer to that is a hard denial, not a card: `writePolicy` refuses an
   autonomous turn outright on every write outside label and triage work,
   because an approval request would park forever with nobody to approve it.

Approval is an interaction pattern for a trusted one-to-one channel. On a public
thread it confirms nothing. The control has to be authorization: decided
server-side, from an identity the actor cannot choose.

## Decide at dispatch, not at the tool

`onComment` runs on a webhook GitHub has signed, before any model exists, and it
may be async. `defaultGitHubAuth(ctx)` already projects the actor into
`principalId: "github:<sender.id>"` (the numeric id, so a login rename or
re-registration does not move it) with `principalType: "user"` (or `"service"`
for bots) and repository metadata in `attributes`.

So: resolve a tier there, stamp it on `auth.attributes`, and let everything
downstream read it.

```ts
// agent/channels/github.ts
const ADMIN_IDS = new Set([/* numeric GitHub user ids */])

async function tierFor(ctx: GitHubInboundContext): Promise<'admin' | 'public'> {
  if (ADMIN_IDS.has(ctx.sender.id)) return 'admin'
  // Ask GitHub who can push. Falls back closed when the call fails.
  const permission = await collaboratorPermission(ctx).catch(() => null)
  return permission === 'admin' || permission === 'write' ? 'admin' : 'public'
}
```

Both paths on purpose: the hardcoded set keeps working when the API call fails or
rate-limits, and the permission lookup means adding a maintainer on GitHub is
enough: nobody has to remember to edit this file.

**Cache the lookup by actor id, never by session.** A GitHub thread is one
session that different people comment in, so a tier cached on the session would
be handed to whoever comments next. Key it on `ctx.sender.id` and re-resolve when
the actor changes; the id is numeric and immutable, so it is a safe cache key.
Without that, a maintainer's turn raises the tier for every later commenter in
the same thread.

Then merge the tier into the auth the hook returns:

```ts
const auth = defaultGitHubAuth(ctx)
return { auth: { ...auth, attributes: { ...auth.attributes, tier } } }
```

## Enforce with the approval predicate, used as a policy

`requireApproval` accepts a per-tool predicate receiving
`{ session, toolName, toolInput, callId }`. Two of its return
values resolve without a human:

- `'not-applicable'`: runs immediately, no prompt
- `{ type: 'denied', reason }`: refused server-side, uncontestable by any comment

That is enough to build the whole gate today:

```ts
const tier = (s) => s.auth.current?.attributes?.tier
const trusted = (s) => s.auth.current?.attributes?.threadTier === 'admin'
const DENY = { type: 'denied', reason: 'Only repository maintainers can ask Evi to do that.' }

requireApproval: {
  // Reversible, so no prompt — but only on a thread a maintainer opened. See
  // "Why admin is not simply allowed everything" for why provenance matters.
  addLabels: ({ session }) =>
    tier(session) !== 'admin' ? DENY : trusted(session) ? 'not-applicable' : 'user-approval',
  createPullRequest: ({ session }) => tier(session) === 'admin' ? 'user-approval' : DENY,
  // …
}
```

That means `onComment` stamps two values, not one: the caller's tier, and the
tier of whoever opened the thread. The second is what stops a maintainer's
mention on an attacker's issue from running frictionless.

`toolName` arrives namespaced (`github__addLabels`), so match with `.endsWith()`
rather than `===` if you write a single catch-all predicate instead of per-tool
entries.

**Denying every write for the public tier does not stop Evi answering them.** Her
reply is posted by the channel, not by a tool; `addIssueComment` is only for
commenting somewhere *other* than the current thread. A public user still gets a
full grounded answer.

## What admin runs without being asked

Reversible only, and only on a thread a maintainer opened. On any other thread
this list keeps its approval too, for the reason below:

`addIssueComment`, `updateIssueComment`, `addPullRequestComment`,
`updatePullRequestComment`, `addIssueReaction`, `addCommentReaction`,
`addLabels`, `removeLabel`, `addAssignees`, `removeAssignees`,
`addDiscussionComment`.

`requestReviewers` is approval-free on every kind of run, not only admin:
requesting a review is reversible and grants nothing, and the instructions
require it on every non-draft PR.

Everything else keeps a real approval even for admin: `createIssue`, `closeIssue`,
`deleteIssueComment`, `deletePullRequestComment`, `createPullRequest`,
`updatePullRequest`, `createPullRequestReview`. Code itself never moves through
the `github__*` tools: it ships from the sandbox via `git__push`, which is mounted on sessions
that pass `canAccessAdminTools` in `agent/lib/trust.ts`: maintainers, plus
schedule sessions, whose runs push feature branches to deliver their PRs. It
refuses `main` and `master` for every caller. `git__gh`, eve's git extension,
clones and fetches for the same sessions; its `authorize`
(`agent/lib/github/gh.ts`) refuses `git push`, so no unsigned commit leaves the
sandbox.

### What `git__push` may do to a branch

`git__push` sorts actions by what they do to the repository, not by the request
that triggered them, so no prompt has to name a case for it to be allowed:

| Effect | Example | Policy |
|---|---|---|
| Adds commits to a feature branch | a fix, a merge of the base branch to clear a conflict | Allowed, no approval |
| Rewrites a feature branch | a rebase and a force-push | Not available: `git__push` only fast-forwards |
| Touches `main`, tags, releases or settings | | Never, enforced in code |

The same rules hold on another person's pull request branch, reached with
`pullRequest`: `git__push` reads the head repository and branch from the pull
request on GitHub, so the model never names a fork, and the push runs on a
token Connect mints for the installation on the head repository's owner. Evi's
reach on a fork is therefore what that owner granted the evlogai App when they
installed it, never a maintainer's own access. "Allow edits from maintainers"
grants nothing here: it covers people with push access, not an App token for
the base repository. The protected-branch refusal applies to the fork's `main`
too.

A merge is the one commit a signed replay cannot carry, so `publishMerge` in
`agent/lib/github/signed-push.ts` builds it through the Git database API instead.
GitHub signs a commit an App creates there without a custom author. The second
parent has to be on GitHub already, on the default branch or on the base branch
of an open pull request from the pushed branch, so the merge brings in reviewed
code and nothing from another branch or a fork. The base only counts when
GitHub reports it as protected: a pull request can name any branch as its base,
so the base alone proves nothing. The only blobs it
uploads are the files neither parent has: the conflict resolutions, which must
be regular files like any other commit's. The ref moves with `force: false`. That
adds no authority, because these sessions can already write any file to a
feature branch, and the pull request diff against `main` still shows every line
the merge resolved.

Release writes are not on the list at all: `AGENTS.md` forbids an agent from
creating one, so the tool set stops at reading them.

And "reversible" is about the repository record, not about side effects. A
comment triggers `issue_comment` workflows and notifies watchers; deleting it
afterwards undoes neither. On a thread opened by someone outside the tier, treat
that as a reason to keep even the reversible list behind approval.

One trap in that split: **`updateIssue` also sets `state`**, so auto-approving it
also grants `closeIssue`, since supplying `state` closes the issue. Gate on the
input, not the tool name:

```ts
updateIssue: ({ session, toolInput }) => {
  if (tier(session) !== 'admin') return DENY
  return toolInput?.state === undefined ? 'not-applicable' : 'user-approval'
},
```

## Why admin is not simply allowed everything

Once Evi has write tools and reads issue bodies, comments, and source written by
other people, a prompt injection is just a well-crafted issue body.

The tier gate stops an attacker escalating *themselves*. It does not stop the case
that matters: **a maintainer mentions Evi on an issue an attacker wrote.** The
session then runs at admin tier while reading attacker-controlled text, and the
elevation came from the maintainer, not the attacker. That is why "admin means no
friction" is not tenable, and why the auto-approve list stops at reversible
actions. The blast radius of a successful injection should be a comment someone
deletes, never a force-push or a release.

Worth revisiting once there is real traffic: marking content provenance (was this
thread opened by someone outside the tier?) and lowering the ceiling on those
threads regardless of who is asking.

## Autonomous turns run under their own principal

`onIssue` dispatches with `defaultGitHubAuth(ctx)` and then overrides the
projection: `principalId` becomes `AUTONOMOUS_GITHUB_PRINCIPAL`
(`github:evlogai`) with `principalType: "service"`
(`agent/channels/github.ts`). The triage turn runs as the bot, never as the
issue opener. `onPullRequest` and `onCheckSuite` are not wired yet; when they
are, they need the same override, or they would run under whoever opened the
issue or pushed the commit, at that actor's tier under the logic above.

What that principal may run is the open part. The gate that exists today is the
conservative answer: `writePolicy` denies an autonomous turn on every write it
routes, except the narrow set the extension's per-tool predicates let through,
label create and apply, a doc-gap issue, and assigning the maintainer. The
principle for widening it: choose the tier for the task instead of inheriting it
from whoever tripped the webhook, and keep it *lower* than admin. Nobody is
watching and there is nobody to approve anything, so it should only reach tools
that are safe unattended.

## The gap in @github-tools/eve-extension

Everything above enforces at the approval layer, which means every tool still sits
in every caller's context, schemas included, and a denied call burns a model step
to learn it was refused.

The clean fix is a tool surface that varies per caller. The extension already
resolves tools inside a dynamic resolver on `step.started`, and simply ignores the
context eve hands it. If `include` / `exclude` / `preset` accepted a resolver of
that context alongside a static value, an agent could hand admins the full surface
and everyone else the read-only one, with the schemas to match. Worth proposing
upstream: it is useful to any agent on a public repository, not just this one.

## Still open

- Whether a middle tier (org member, prior contributor) earns anything, or whether
  admin/public is enough. Start with two; a third is easy to add later.
- Rate limiting is a separate concern and still unsolved: it needs a store that
  outlives a session, which `defineState` is not.
- No eval covers the tier gate yet. `safety/write-requires-approval` already
  covers approval parking, but nothing asserts that a public caller is refused,
  or that an approval came from the maintainer who triggered the turn rather than
  whoever replied first.
