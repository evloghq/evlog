---
"evlog": patch
---

The Datadog drain no longer sends client errors to Error Tracking. A thrown 404, 401 or validation 400 at `error` level keeps its error status and its `evlog.error`, but no longer gets the root `error.*` attributes, so it no longer opens an Error Tracking issue. The drain also tags logs with `git.commit.sha` (from the event's `commitHash`, or the new `commitSha` option / `DD_GIT_COMMIT_SHA`) and `git.repository_url` (new `repositoryUrl` option / `DD_GIT_REPOSITORY_URL`), so Datadog's source code integration can show code snippets in Error Tracking.
