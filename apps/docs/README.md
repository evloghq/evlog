# evlog docs

The evlog.dev site: the landing and the docs of every evlog version, rendered with Nuxt UI and [Comark](https://github.com/comarkdown/comark).

| Site | Content | Deployed from |
| --- | --- | --- |
| `www.evlog.dev` | evlog 2, the release on npm `latest` | `main` |
| `v3.evlog.dev` | evlog 3, in beta and kept out of search engines | `v3`, through a Vercel domain bound to that branch |

The app is the same on `main` and `v3`. What differs per branch is `content/`, `versions.ts` and `config/redirects.ts`, and a `main` to `v3` sync keeps v3's copies.

## Versions

`versions.ts` lists the versions and `siteUrl`, the origin this branch is deployed at. The entry with no `url` and no `branch` is this app's own content, served at `/`.

- An entry with a `url` is served by its own deployment. The version switch links to its `home` there, the sidebar of a prerelease points to the released version, and `/<id>/**` redirects to it with a 302.
- An entry with a `branch` and a `contentDir` is mounted at `/<id>` instead: `server/utils/mounted-versions.ts` reads it from GitHub, and `server/api/content/<id>/` needs a `[...path].get.ts` and a `head.get.ts` calling `serveVersion` and `resolveVersionSha`. No version is mounted today. Production then needs `GITHUB_TOKEN` (or `NUXT_DOCS_GITHUB_TOKEN`) to stay under the API rate limit.
- `prerelease: true` on the app's own version makes the whole site `noindex` and drops `robots.txt` to `Disallow: /`. It also redirects `/` to the version's `home` with a 302: the landing belongs to the released site, and the released site links to the beta from its hero.
- `guided: true` marks content written for the sidebar in `app.config.ts`, the framework picker and the tests under `test/` that read v3 pages.

## When v3 ships

1. Cut a `v2` branch from `main`. In its `versions.ts`, set `siteUrl` to `https://v2.evlog.dev` and give v3 `url: 'https://www.evlog.dev'` with no badge or `prerelease`.
2. In Vercel, bind `v2.evlog.dev` to the `v2` branch, and turn `v3.evlog.dev` into a 308 redirect to `www.evlog.dev`.
3. Drop `@beta` from the install and `npx @evlog/cli@beta` commands in `content/`, and switch the latter back to `npx evlog` (`rg '@beta' content`). The landing's install command follows `prerelease` on its own.
4. Merge `v3` into `main`. Its `content/` and `config/redirects.ts` (every v2 path to its v3 page) come along. In `versions.ts` on `main`, set `siteUrl` to `https://www.evlog.dev`, drop v3's badge and `prerelease`, and give v2 `url: 'https://v2.evlog.dev'`.

`www.evlog.dev/v2/**` then redirects to `v2.evlog.dev`, and an evlog 2 URL without the prefix reaches its evlog 3 page.

## Run it

```bash
pnpm install
pnpm --filter evlog-docs dev
```

## Agents and search engines

- Every page answers markdown to `Accept: text/markdown`, and at `/raw/<path>.md` and `<path>.md` (`nuxt-agent-discovery`).
- `/llms.txt` and `/llms-full.txt` list the site's own pages in sidebar order (`nuxt-llms`, `modules/config/runtime/server/plugins/llms.ts`).
- `/mcp` is an MCP server with tools to list, read and search the pages and to estimate a log bill (`@nuxtjs/mcp-toolkit`, `server/mcp/tools/`).
- Canonical URLs, Open Graph, JSON-LD, `sitemap.xml` and `robots.txt` come from the Nuxt SEO modules. The sitemap lists the site's own pages with the date of each file's last commit (`config/content-dates.ts`).
- `config/redirects.ts` holds every retired URL. `test/redirects.test.ts` checks that each URL of the evlog 2 sitemap (`test/v2-urls.txt`) and each docs URL that evlog's own messages print still leads to a page.
