# Notes

Things that cost time to find out. Each one is why some line of this agent looks
the way it does, kept here so the code does not have to carry the paragraph.

## eve

How the eve runtime behaves under this agent: channels, tools, skills, models, session limits and evals, plus the GitHub App and iMessage paths that reach the agent through it.

**Authored channels report `channel:<name>`, framework ones report a bare name.**
`agent/channels/github.ts` is `channel:github`, while `http`, `schedule` and
`subagent` arrive bare. Comparing `ctx.channel.kind === 'github'` never matches,
silently. `agent/lib/channel.ts` normalizes it; both the workspace instruction
and the spend tags go through it.

**`eve info` counts only static tools.** It lists eve's defaults (`bash`,
`read_file`, `write_file`, `edit_file`, `web_fetch`, `web_search`, `agent`) and
the static files in `agent/tools/`, but not the tools built with `defineDynamic`
(`git`, `capture`, `blob`, `images`, `turbo`, `ai-gateway`, `set-vercel-env`),
which eve resolves again before every model call. Skills load through
`eve__skill`, which eve adds on its own.

**Only the GitHub channel checks out the repository.** It happens before the
first model call, at the triggering ref, incrementally across turns, and only on
a firewall-capable backend. Locally and on every other channel `/workspace` is
empty. Sandbox file tools reject repo-relative paths.

**Skill discovery skips symlinks.** `discover/project-source` classifies a
symlink as `other` and treats it as missing, so `agent/skills/<x>` linked to
`skills/<x>` is never advertised. `scripts/copy-skills.mjs` copies the published
skills there instead, before every package script that runs eve. Git ignores the
copies, and a bare `eve` command uses whatever the last script left. A `defineSkill` module that reads the file is no alternative: eve
evaluates the module again in the deployment, which has no repository on disk,
and every request fails. `pnpm --filter evi smoke` starts the built agent
outside the repository to catch that.

**`disableTool()` is static.** There is no per-session way to remove a built-in,
so a tool that is useless on one channel still occupies context there.

**The GitHub channel projects no metadata.** `githubChannel()` calls
`defineChannel` without a `metadata` projection and takes no option to add one,
and the continuation token carries only `repositoryId`. So `ctx.channel.metadata`
is empty in dynamic tools and instruction fragments on a GitHub turn, and the
thread's `owner`/`repo` reach only the channel's own event handlers through
`channel.state`. That is why escalation follows the thread (`repositoryOf(state)`)
while the `github__*` defaults follow `EVI_REPOSITORY` and take an explicit
repository otherwise. The upstream ask is a `metadata` projection of
`{ owner, repo, installationId }` on the GitHub channel; with it, `repositoryOf`
narrows `ctx.channel` through `isChannel` and the explicit inputs go away.

**A GitHub App token reaches one account.** Tokens are minted per installation.
Connect picks the installation from a `github_app_installation` authorization
detail: an explicit `installationId` first, then `org` (or the owner of a
qualified repository), then the connector's default. `installationParams` in
`lib/github/credentials.ts` names the repository owner, so anyone who installs
the App is covered with nothing to register, and `repositories` narrows the
escalation token to the one repository. A missing installation is
`ConnectorInstallationRequiredError`, never a fallback to another account.
This selection order landed in the Connect API with vercel/api#93139; before
it, `org` was ignored and the default installation answered for every account.
The channel takes one credential, the home account's. Since
`@github-tools/eve-extension` 0.13 the `github__*` tools mint for the
installation that owns each call's target repository, per its README, and
`git__gh` and `git__push` mint for the `repository` each call declares.

**iMessage attachments never reach the model.** The Photon adapter's chat
mapping keeps name/mimeType/size, and eve's `messageToUserContent` only reads
`attachment.url`, which Photon never has. On the connected (pump) path the
parsed content nodes with their authenticated `read()` survive on
`message.raw.content`; on the webhook path `raw` is the delivery JSON, which
never carries them. Re-resolving through `adapter.fetchMessage()` recovers
them, but that is eve's to do: the upstream fix is consuming the chat-sdk
`data`/`fetchData` attachment contract. Until then, images go over Slack.

**Reasoning levels are per-model.** `GET /v1/models` exposes `reasoning_options`;
DeepSeek V4 Flash advertises only `high` and `xhigh`. Setting `low` or `medium`
is accepted without an error.

**Session limits default to 40M input tokens and no output cap**, so nothing bounds the output one runaway session can generate. Evi keeps the 40M input cap and sets
1M output, both in `limits.sessionUsage`. Output counts reasoning, and a
subagent checks its own usage against the root agent's caps while its usage
also counts in the parent's, so a content pass that spends about 460k
reasoning tokens across its reviewers stays under both. Before eve 1.0 each
child got an even split of the parent's remaining window instead, and a 250k
cap left reviewers with about 14k each, asking for approval in a thread
nobody was watching. Approving grants a fresh window of the same size, so the
cap sets the prompt cadence, not the total spend.

**Eval runs leak sessions.** The mechanism, and what to change about it, is in [observability.md](./observability.md).

**`sessionEvent` has never been observed firing.** Why, and how to confirm it, is in [observability.md](./observability.md).

## Schedules

**A scheduled run sent to Slack without `initialMessage` or `threadTs` gets
its own thread and session, rooted at its first post.** A run that ends with
`no_reply` therefore leaves nothing in the channel, which is why
`scheduleTarget` posts no anchor: an `initialMessage` card would land before the
agent runs, on empty runs too. The cost is that the root is a bare reply, so the
`board` skill has the first line name the routine. `threadTs` and
`initialMessage` are mutually exclusive. Sending to an existing `threadTs`
resumes that thread's session, which is what the old iMessage delivery did for
every run: one long-lived session, stale context and pending requests included.

**The Slack principal is `slack:<team>:<member>`, and `<team>` is the
workspace the app is installed in, not the author's.** eve mints it from the
installation team, so a Slack Connect user from another company, a guest and
a deactivated account all carry a principal of `EVI_SLACK_TEAM_ID`. The
workspace is still the allowlist, but `channels/slack.ts` admits a message,
and an approval click, only after `users.info` reports a full member of that
workspace: same team, not restricted, not deleted, not a bot. A lookup Slack
cannot answer drops the message. That needs the `users:read` bot scope on
`slack/evi`; without it every Slack message is dropped. Replies in a thread
Evi owns need the connector's trigger to subscribe `message.channels` with
`channels:history` (plus `message.groups` and `groups:history` for a private
channel); without them, only mentions and DMs reach the agent. Such a reply
arrives deferred, with guidance to call `no_reply` when it is meant for
someone else.

**Code channels and Slack-created schedules need more of the connector.**
`codeChannels: true` needs **Code Channels** turned on in the connector's
settings (it adds `code_channels:manage`, `message.session` and
`agent_session_stopped`) plus `groups:read` and `mpim:read`. A schedule
someone creates from Slack (`schedules/tasks.ts`, eve's experimental
`defineDynamicSchedules`) re-checks before every run that its creator is still
a full member and can still read the conversation, which uses
`channels:read`, `groups:read`, `im:read` and `mpim:read`. Its runs carry the
creator's principal but are stamped as scheduled tasks: they are never the
maintainer, so they read and report and every write is denied.

**`main` requires signed commits, and the sandbox has no key to sign with.**
A `git push` from the sandbox lands unsigned commits, and GitHub then blocks
the PR, squash merge included. So `git__gh` refuses `git push`, and
`git__push` publishes each commit with eve's `gh-signed-commit` (installed by
`installCodeTooling` in `agent/sandbox.ts`, run through `executeGitHubShell`),
which goes through GitHub's API, so GitHub signs it as the App. That script
publishes the index against HEAD as one commit, so the push replays the
branch one commit at a time from a scratch worktree, then moves the local
branch onto the result. The API takes file contents without a mode, and the
script refuses an index with nothing staged, so the push refuses symlinks,
submodules, executable bits, merges and empty commits before anything reaches
GitHub. When any step fails, the push stops without moving the local branch
onto what it published, because a commit can land and its reply still be lost.
The next push reads the branch from GitHub and takes over the commits there
that match the local ones in tree and headline: it rebuilds the rest of the
local branch on them, same files and messages, before publishing it. Anything
else on the branch is another writer's, and the push refuses instead of
building on it. The script builds on whatever head it reads, so after each
publish the push checks the new commit's parent and stops if the branch moved.
It never rewrites the branch on GitHub.

**Vercel evaluates schedule cron in UTC.** `0 5 * * *` fires 06:00 London in
summer (BST) and drifts to 05:00 in winter (GMT). `eve dev` never fires crons;
`POST /eve/v1/dev/schedules/maintenance` triggers one locally.

**Scheduled runs push feature branches and open PRs without an approval card
in the home repository.** `validatePushBranch` refuses `main`/`master`.
Schedule turns use the `eve:app` principal, not the maintainer.
`createPullRequestPolicy` skips approval for ready and draft PRs targeting
`EVI_REPOSITORY` (including omitted owner/repo defaults). Other repositories
still require approval. Other write gates are unchanged, and merge is not in
the tool surface.

## AI Gateway

**`sort: 'cost'` beats a hardcoded provider order.** Routing was landing on a
$0.20/$0.40 deployment while cheaper 1M-context ones served the same model. A
grounded turn went from $0.084 to $0.006. Sorting keeps following the price as
deployments and promos move.

**`zeroDataRetention` is what prunes the pool, and it prunes the cheap end.**
On GLM 5.3 Flash the two deployments at half the going rate keep data, so ZDR
drops them and the floor Evi can reach is the next tier up. `only: ['<provider>']`
with ZDR set answers per provider: an ineligible one fails with a ZDR error
rather than routing elsewhere. A hand-written `order` cannot fix this. A
provider it names that ZDR has dropped is skipped silently, which reads as
vetted while doing nothing.

**`GET /v1/models` returns the real rate card**, including `input_cache_read`.
Reconstructing an observed turn from it matched eve's reported `costUsd` to four
decimals, which is how the overspend was found.

**`group_by: tag` on the report returns one row per tag value.** Scoped to
`evi:env:*`, that is the env total row plus one `evi:surface:*` row per surface
and one `evi:agent:*` row per agent, each with cost, token and `request_count`
columns, so the surface and agent breakdowns and the per-model mix
(`group_by: model`) are two calls away. Rows of different dimensions overlap:
sum within one prefix, never across. The cost-watchdog skill reads both; the
surface and agent sets must be taken from the rows, never assumed. The report
has no session dimension: `group_by` rejects `session_id`, and a `session_id`
filter is silently ignored.

## github-tools

**The `maintainer` preset ships gist tools that always 403 over Connect** (the
Gists API rejects installation tokens), plus repo creation and merge.

**`updateIssue` also sets `state`**, so auto-approving it grants `closeIssue` as
well, since supplying `state` closes the issue. Gate on the input, not the tool
name.

**`*Context` tools collapse round-trips.** `getIssueContext` returns the issue,
its labels and recent comments in one call.

## Vercel Connect

**Connector types are not interchangeable.** The Linear channel is type `Linear`
(managed agent app plus webhooks); the Linear MCP is type `OAuth`. `eve add
linear` provisions one of each: it is one command, not one connector.

**App-scoped auth fails silently when the connector cannot mint an app token.**
Because app-scoped is non-interactive, eve never emits a challenge:
`eve__search` succeeds and lists the connection under `unavailable` with
nothing anyone can approve, on every turn. User-scoped at least fails loudly with
`principal_required`.

**The whole-run crash from a misconfigured OAuth connection is fixed in
`@vercel/connect` 2.0.0.** On EVL-213, the Linear MCP connection took every
GitHub tool down with it: five calls, all `Cannot read properties of undefined
(reading 'toLowerCase')`, thrown from `isProvisionableConnectorUid` in
`@vercel/connect/dist/eve/provision-oauth-connector.js`. That was the eager
provisioning path: 0.8.x ran `provisionEveOAuthConnector` before every token
call unless `autoProvision: false`. 2.0.0 makes provisioning opt-in and
failure-driven (`autoProvision: true`, and only after a missing-connector or
unlinked-project error), and Evi never opts in, so the crash cannot trigger.
The operational truth survives: a connector that cannot mint an app token still
fails for the tools that need it, so remove the connection until Connect can
mint the token; assuming the agent simply answers without that connection is
wrong.

**`vercel connect token` from the CLI proves nothing about app-scoped auth**: it
resolves through your own Vercel identity, the user-scoped path.

## Telemetry

**The agent's telemetry MCP authenticates with its Vercel OIDC token, not a
shared password.** The connection calls `getVercelOidcToken()` on every call
(`agent/connections/telemetry.ts`), the same helper the turbo remote-cache tool
uses (`agent/tools/turbo.ts`). The telemetry app verifies the token against
Vercel's team JWKS and trusts only the `evi` project's production environment
(`apps/telemetry/server/utils/vercel-oidc.ts`). Locally the token exists only
after `vercel env pull`, so a plain `eve dev` session has none to send. The
telemetry app's `/mcp` endpoint takes a password or an OIDC token
(`apps/telemetry/server/utils/mcp-auth.ts`).
If the evi project's OIDC issuer mode ever changes, the constants in
`vercel-oidc.ts` move with it.

## evlog

**The fs drain disables itself on a read-only directory.** A write failing with
`EROFS`, `EACCES` or `EPERM` marks the directory unwritable and disables the
drain for the rest of the process after warning once, so attaching it on Vercel
is safe, though the events go nowhere: only the temp directory is writable and
does not outlive the instance.

**`environment` has to be set explicitly** or wide events report `development`
for both local and eval traffic while the spend tags separate them. Both now read
`agent/lib/environment.ts`.

## MCP channel

External harnesses (Raycast AI, Claude Code, Cursor) reach Evi at
`/eve/v1/mcp` with `Authorization: Bearer $EVI_MAINTAINER_TOKEN`, served by eve's
native MCP channel (`mcpChannel`). Clients get the durable invocation tools:
`agent_start`, `agent_get`, `agent_update`, `agent_cancel`: start returns an
invocation id immediately, the harness polls `agent_get`, and human-input
requests surface as `input_required` instead of a hanging HTTP call. Each
`agent_start` is one task-mode session owned by the `mcp:maintainer` principal,
trusted as the maintainer only while the token env is set; there is no
cross-call conversation, so a request must carry its own context. Setup:
generate a token (`openssl rand -hex 32`), set `EVI_MAINTAINER_TOKEN` on the project,
add an HTTP MCP server in the client pointing at the production URL with the
Authorization header. Rotate by changing the env var. There is no OAuth AS on
purpose: single-user surface, a static bearer is the right size.

## Open

- A `toTelemetry(output)` mirror of `toModelOutput`, so a tool can carry
  diagnostics that never cost a context token (tracked in EVL-509; EVL-366 closed
  without the capability landing, so the entry stays).
