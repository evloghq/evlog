# The landscape

One file per tool evlog gets compared to. Each holds what that tool actually does, so `U-12` findings are checked rather than remembered.

The reader who knows the other tool is the reader these pages are written for. One unfair comparison and they stop believing the rest of the page, including the parts that were true.

## How to use a dossier

Before writing or approving any sentence that names another logger:

1. Find the claim in the dossier. If it is not there, the claim is unverified and does not ship as written.
2. Check the `Checked:` date. Older than six months, treat every line as a hypothesis and re-read the tool's own docs before citing it.
3. Carry the link into the page. `U-04` wants a mechanism, a number, or a source, and a comparison has a source by definition.

## How to keep one true

A dossier is refreshed from the tool's own documentation and changelog, never from memory and never from what a competitor's marketing says about it. When a line changes, move the old line to `Was:` with its date rather than deleting it, so a page still carrying the old claim is findable.

The failure mode is specific and it is not laziness: a dossier written from what you remember is fluent, confident, and wrong in the details that matter to the one reader who knows the tool. Its reporter list is plausible. Its delivery model is plausible. Neither was read. Open the tool's own documentation and find the claim there before a dossier states what it ships.

The scanner cannot check any of this. It can only tell you a sentence makes a claim about pino and carries neither a number nor a link.

## Security

Every dossier ends with a security section measured the same way, so the numbers compare across tools. Re-measure all of them together when one is refreshed.

- **Tree:** `npm install --package-lock-only --ignore-scripts <package>@latest` in an empty directory. Every entry in the lockfile counts as an installed package. `hasInstallScript` in the lockfile marks install scripts.
- **Publishers and provenance:** the registry document of each installed version, `https://registry.npmjs.org/<name>/<version>`. The npm accounts that can publish into a tree are the distinct `maintainers` across all of its packages. Provenance is `dist.attestations.provenance`. `_npmUser` names who published the top-level version.
- **Advisories:** `npm audit` on the same lockfile, which reads GitHub's advisory database, and https://github.com/advisories for history.
- **Process:** a `SECURITY.md` in the repository or its organization's `.github` repository, private vulnerability reporting from `GET /repos/{owner}/{repo}/private-vulnerability-reporting`, and the score from https://scorecard.dev.
- **Redaction:** each project's source, never its README alone.

Checked: 2026-12-18, latest version of each:

| | Version | Packages installed | npm accounts that can publish into them | With provenance | Latest published by |
| --- | --- | --- | --- | --- | --- |
| evlog | 2.41.0 | 1 | 1 | 1/1 | GitHub Actions |
| LogTape | 2.4.3 | 1 | 1 | 1/1 | GitHub Actions |
| consola | 3.4.2 | 1 | 2 | 0/1 | `pi0` |
| LogLayer | 9.4.0 | 6 | 2 | 6/6 | GitHub Actions |
| pino | 10.4.0 | 13 | 9 | 3/13 | GitHub Actions |
| pino + pino-http | 11.0.0 | 15 | 10 | 3/15 | `jsumners` (pino-http) |
| winston | 3.19.0 | 29 | 91 | 0/29 | `dabh` |
| OpenTelemetry logs SDK | see [opentelemetry.md](./opentelemetry.md#security) | 11 | 6 | 11/11 | GitHub Actions |

No tree has install scripts, and `npm audit` reports nothing for any of them. evlog's redaction is on by default outside development (`config.redact ?? !isDev()` in `packages/evlog/src/logger.ts`), and evlog has a security policy and private vulnerability reporting. Scorecard has not scanned it.

These counts measure who can publish into an install and whether a published version says where it was built. They do not say whether any package is vulnerable, and a sentence that ranks loggers as safe or unsafe from this table claims more than it measured.
