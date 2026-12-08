# upstream

Lists the code that follows a third-party library or API (a drain adapter's provider client, better-auth, eve), and what changed upstream since its pin. It reads the network, so it is not part of `pnpm health` or CI: a provider's site being down would fail it for reasons unrelated to evlog.

```bash
pnpm upstream            # pin → latest release of each client
pnpm upstream --head     # pin → the client's default branch, where generated clients land spec changes first
pnpm upstream --json     # machine-readable, for adapter-alignment
pnpm upstream:test
```

Tags are read with `git ls-remote`, which the GitHub API rate limit does not count. Only rename detection calls the GitHub API, which allows 60 unauthenticated requests an hour; set `GITHUB_TOKEN` when many files moved at once.

## Markers

An `@upstream` comment sits on the declaration that follows upstream, in a line comment or a JSDoc block, anywhere under `packages/*/src` or `apps/*/agent`. Mark code typecheck cannot protect: a shape copied instead of imported, a value parsed from `unknown`, a limit or header taken from a doc.

```ts
// @upstream npm:@sentry/core packages/core/src/utils/ratelimit.ts#updateRateLimits
// @upstream npm:@datadog/datadog-api-client .generator/schemas/v2/openapi.yaml#/paths/~1api~1v2~1logs/post "1000 entries"
// @upstream https://develop.sentry.dev/sdk/expected-features/rate-limiting/ "may appear in any response, regardless of status code"
```

- `npm:<package> <path>` is a file in the package's GitHub repository, read at the git ref each version was published from (its `gitHead`, else a matching tag).
- `npm:<package> package/<path>` is a file of the published tarball, read from jsDelivr, for packages that publish no source or tags to GitHub, such as `@vercel/connect`. A `.d.ts` file carries the shapes.
- `#name` or `#Class.member` narrows it to one top-level declaration, hashed from its tokens: reformatting, comments, and trailing commas upstream do not count as a change.
- `#/json/pointer` narrows a JSON or YAML file to one value, such as one OpenAPI operation.
- A URL is a doc page. Only a quote can be checked on it: a whole page changes on every deploy of the provider's site.
- `"quote"` must appear verbatim in the latest version. Copy it from the source, never from memory.

The marker holds no version. In a drain adapter, the pin is the adapter's `Aligned to` cell in `.agents/skills/create-adapter/references/upstream-alignment.md`, and moves for the whole adapter once an alignment run has given every difference a destination: evlog does not install those clients. Anywhere else, the pin is the package's entry in `pins.json`: the version whose upstream changes someone last read. It moves in the PR that records that review, never with a dependency bump, so a bump that merged before anyone read the diff still shows as `changed`. Evi's upstream-sync run moves `eve` and `@vercel/connect`; whoever works on another integration moves its pin.

## Statuses

| Status | Meaning |
| --- | --- |
| `unchanged`, `ok` | Same declaration, value, or file at both ends; the quote is on the page |
| `changed` | It differs: read that diff, then decide whether evlog follows |
| `moved` | Git recorded the file as renamed; update the marker's path |
| `missing` | The file or declaration is gone upstream; find where the logic went |
| `missing-at-pin` | It never existed at the pin: the marker is wrong |
| `quote-missing`, `unreachable` | The doc no longer says it, or the page is gone |
| `pin-unset` | The adapter row or `pins.json` has no pin for the package yet; the target exists in the latest release, and nothing is compared |

`unmarked` lists adapters in the alignment table with no marker following their client, or with no marker at all when the row names no client and only the provider's docs apply.
