# evlog docs

The evlog.dev site: the landing and the docs of every evlog version, rendered with Nuxt UI and [Comark](https://github.com/comarkdown/comark).

| URL | Content | Read from |
| --- | --- | --- |
| `/` | the version this branch documents | `apps/docs/content` on this branch, built into the deployment |
| `/<id>` | each other version in `versions.ts` | its `contentDir` on its `branch`, from GitHub |

The app is the same on `main` and `v3`. What differs per branch is `content/`, `versions.ts` and `config/redirects.ts`, and a `main` to `v3` sync keeps v3's copies. On `main` the root is v2 and `/v3` is v3 in beta. On `v3` the root is v3 and `/v2` reads `main`.

## Versions

`versions.ts` lists the versions. The entry without a `branch` is this app's own content. An entry with a `branch` and a `contentDir` is mounted at `/<id>`:

- `/<id>/<path>` has no route of its own: the docs catch-all reads the version from the path (`app/utils/versions.ts`), and `app/composables/useDocsContent.ts` points navigation, links and page data at `/api/content/<id>`.
- `server/utils/mounted-versions.ts` reads the version at the latest commit of its branch that touched its content, so a docs change on that branch shows up within ten minutes, without a redeploy. In development it reads the local git repository.
- `server/api/content/<id>/` holds its endpoints. A new version id needs the same two files.
- A mounted version stays out of the sitemap, `llms.txt`, the markdown routes and the MCP tools. `prerelease: true` also makes it `noindex, follow`.
- `guided: true` marks content written for the sidebar in `app.config.ts`, the framework picker and the tests under `test/` that read v3 pages.

Production reads other branches from GitHub, so the deployment needs `GITHUB_TOKEN` (or `NUXT_DOCS_GITHUB_TOKEN`) to stay under the API rate limit.

## When v3 ships

1. Cut a `v2` branch from `main`.
2. Merge `v3` into `main`. Its `content/`, `config/redirects.ts` (every v2 path to its v3 page) and `versions.ts` come along.
3. In `versions.ts` on `main`, mount v2 from `branch: 'v2'` instead of `main`, and drop the v3 `badge`.
4. Redirect `/v3/**` to `/**` with a 302, so the address can serve v3 again once v4 takes the root.

## Run it

```bash
pnpm install
pnpm --filter evlog-docs dev
```

## Agents and search engines

- Every page answers markdown to `Accept: text/markdown`, and at `/raw/<path>.md` and `<path>.md` (`nuxt-agent-discovery`).
- `/llms.txt` and `/llms-full.txt` list the root version's pages in sidebar order (`nuxt-llms`, `modules/config/runtime/server/plugins/llms.ts`).
- `/mcp` is an MCP server with tools to list, read and search the pages and to estimate a log bill (`@nuxtjs/mcp-toolkit`, `server/mcp/tools/`).
- Canonical URLs, Open Graph, JSON-LD, `sitemap.xml` and `robots.txt` come from the Nuxt SEO modules. The sitemap lists the root version's pages with the date of each file's last commit (`config/content-dates.ts`).
- `config/redirects.ts` holds every retired URL. `test/redirects.test.ts` checks that each URL of the evlog 2 sitemap (`test/v2-urls.txt`) and each docs URL that evlog's own messages print still leads to a page.
