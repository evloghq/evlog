---
"evlog": patch
---

The Datadog drain now detects `git.repository_url` on GitHub Actions (`GITHUB_SERVER_URL` + `GITHUB_REPOSITORY`) and Vercel (`VERCEL_GIT_PROVIDER` + `VERCEL_GIT_REPO_OWNER` + `VERCEL_GIT_REPO_SLUG`), so Datadog's source code integration works without configuration there. The `repositoryUrl` option and `DD_GIT_REPOSITORY_URL` still take precedence.
