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
- `archived: true` on the app's own version does the same for a site that keeps an older version online: `noindex`, `Disallow: /`, `/` to the docs, and a sidebar line and llms.txt note pointing to the current release. Without it, the older site and www would publish near-identical pages and split their ranking.
- `guided: true` marks content written for the sidebar in `app.config.ts`, the framework picker and the tests under `test/` that read v3 pages.

## When v3 ships

1. Cut a `v2` branch from `main`. In its `versions.ts`, set `siteUrl` to `https://v2.evlog.dev`, add `archived: true` to v2's own entry, and give v3 `url: 'https://www.evlog.dev'` with no badge or `prerelease`.
2. In Vercel, bind `v2.evlog.dev` to the `v2` branch, and turn `v3.evlog.dev` into a 308 redirect to `www.evlog.dev`.
3. Drop `@beta` from the install and `npx @evlog/cli@beta` commands in `content/`, and switch the latter back to `npx evlog` (`rg '@beta' content`). The landing's install command follows `prerelease` on its own.
4. Merge `v3` into `main`. Its `content/` and `config/redirects.ts` (every v2 path to its v3 page) come along. Keep `content/now/` from `main`. In `versions.ts` on `main`, set `siteUrl` to `https://www.evlog.dev`, drop v3's badge and `prerelease`, and give v2 `url: 'https://v2.evlog.dev'`.

`www.evlog.dev/v2/**` then redirects to `v2.evlog.dev`, and an evlog 2 URL without the prefix reaches its evlog 3 page.

## Run it

```bash
pnpm install
pnpm --filter evlog-docs dev
```

## Now

`/now` leads with the newest article, then the other articles, then the latest releases. `/now/articles` and `/now/changelog` show one kind each.

### Write an article

Articles live in `content/now/` on `main` only. A site serving a prerelease or an archived version sends `/now` and everything under it to the released site. The feed, sitemap, search and `llms.txt` pick the file up on their own.

```md
---
title: The claim, not the topic
description: One or two sentences. They show under the title, in the feed and in search results.
navigation:
  date: 2026-12-27
  figure: affected
  alt: 'What the image shows, in one sentence.'
seo:
  title: 'The words someone would search for'
---
```

Only the fields under `navigation` reach the index and the feed. `seo.title` is the page title in search results, 60 characters at most with the ` · evlog` suffix. The headline and the social card keep `title`. The modified date comes from the file's last commit.

`figure` names an image in `public/now`. [Make the image](#make-the-image) says how to add one. `test/now.test.ts` fails when an article misses its date, its search title, its image or the description of that image.

### Make the image

Every article, `/now` and the changelog share one look: a black surface seen from the front, dark shapes in low relief, and one opening lit from behind. The article header, the card and the social card all use the same file.

**Find the idea first.** Write the article's point in one sentence, then draw the sentence, not the topic. The light marks the exception the article is about, and everything else stays dark.

| Article | Sentence | Image |
| --- | --- | --- |
| Your agent can fix the bug | A few customers among many were hit | Six rows of dark keys, three are lit |
| "Something went wrong" helps nobody | One error among many says where to go | Six blank plates, an arrow cut through one |
| Which of your users is eating your AI bill? | One user costs more than everybody else | Fifteen short bars, one tall and lit |

Two or three kinds of shape are enough. Drop an idea that needs a caption, or that looks like something else: a disc sliding over a round opening made a good shutter and a better eclipse. These were tried and rejected: 3D objects such as a computer or a ticket, blue glow, flat white shapes, hairline patterns, and tables or fields with text.

**Generate it.** Give an image model `public/now/affected.webp` as the reference and this prompt. Replace the part in brackets and keep the rest.

```txt
Use the reference image only for its look: near-black matte surface with very fine grain, shapes in low relief shaped by one soft raking light, and a cut-out with calm cool white light behind it. New subject, about [the sentence]: [the shapes, how many, how they are arranged], seen exactly front-on, dark and unlit. [The one shape that is different] is cut through and lit from behind with cool white light. The group is centered in the frame both ways, spans about 60% of the width and 56% of the height, with generous empty dark space on all four sides. The surface falls smoothly to pure black well before every edge. No bright patch or light beam in any corner. Crisp and readable at small size. Monochrome cool silver. No text, no logo, no frame. 1731x909.
```

Give counts and positions ("seven rows, the fifth is lit"), because the model invents what you leave out. If a shape reads wrong, change the subject instead of adding "not a moon" to the prompt.

**Finish it.** Save the image under the name the article uses, then run:

```bash
pnpm --filter evlog-docs now:art /tmp/affected.png
```

[now-art.ts](./scripts/now-art.ts) turns the near-black into black, fades the four edges and writes `public/now/affected.webp`. The page blends the image with its background, so an edge that is not black shows as a rectangle. Import the file in the [image route](./server/routes/og/[...path].get.ts) and add it to `figures`.

**Look at it in the three places it appears:** the header of the article, its card on `/now` at phone width, and its social card. The social card shows the image and the title, without the description:

```bash
pnpm --filter evlog-docs og /tmp/post.png public/now/affected.webp "The title of the article"
```

Keep it if you can still name the shapes on the phone card, the lit one is the first thing you see, and no edge of the file is visible.

An article about a major release can have a `cover` instead: a film of a scene in `assets/og`, as the closing connector for evlog 3. It needs four files, made from the transparent PNG that [the custom illustration steps](#give-one-page-a-custom-illustration) render:

1. `server/og/<name>.webp`, from `pnpm --filter evlog-docs og:art /tmp/<name>.png`. Import it in the image route and add it to `covers`.
2. `public/now/<name>.mp4`, a film on black, 900 × 1134.
3. `public/now/<name>.webp`, the full 1000 × 1260 render of its last frame, shown on cards and to readers who reduce motion.
4. `public/now/<name>-start.webp`, the first frame of the film, shown while it loads.

### Changelog

`server/api/releases.get.ts` reads the `evlog` releases from GitHub and keeps them for ten minutes. [releases.ts](./app/utils/releases.ts) drops the docs, tests, CI and dependency sections. Add a line to `headlines` there to give a release a title. Without one, `/now` prints its first change.

## Open Graph images

For a new docs page, set `title`, `description` and `navigation.icon` in frontmatter. The [image route](./server/routes/og/[...path].get.ts) prefers `seo.description` over `description` and draws the navigation icon on a shared 3D panel. It uses the top-level `icon` if you omit `navigation.icon`. Nuxt bundles Lucide, Simple Icons and the site's custom icons locally. A missing or unknown icon gets an open book.

Compare `/og/learn/redaction.png` and `/og/integrate/frameworks/nuxt.png`. The [panel renderer](./server/og/panel.ts) hashes the unversioned page path to pick one of two views of the same rack. Editing the title, changing the icon or adding another page leaves that choice alone.

The [share metadata](./app/composables/useShareImage.ts) points Open Graph and Twitter at the same 1200 × 630 PNG. Keep the [evlog wordmark](./app/assets/brand/evlog-dark.svg), Geist type and line fitting in the [renderer](./server/og/render.ts). Keep page titles out of the artwork.

### Render the landing or the app cards

Run commands from the repository root with the Node version in `.node-version`. The landing serves `apps/docs/public/og.png` directly. Edit its headline and short description in [og.ts](./scripts/og.ts). If the hero rack or its readout changes, run `pnpm --filter evlog-docs og:art` to rebuild `rack.webp`. Run `pnpm --filter evlog-docs og` after changing the rack, landing copy or renderer. The same command draws the cards of `apps/just-use-evlog`, `apps/telemetry` and `apps/lab`.

For an article, see [Write an article](#write-an-article).

### Give one page a custom illustration

1. Pick a physical object that explains the page at thumbnail size. `record` brings four inputs into one event. `traces` joins two cables. Reuse an existing scene if it fits.
2. For new artwork, duplicate the closest [Blender 5 scene](../../assets/og/). Keep its camera, strip lights and Cycles settings. Use neutral satin metal, square corners with one 45 degree cut, dark glass and a small blue light. Keep the subject sharp in the center. Pack textures into the `.blend` file so it opens on another machine.
3. Save and reopen the scene before rendering a transparent 1000 × 1260 PNG. This checks that the saved file contains everything the next person needs. The example below uses `uv` to render `traces` without opening the Blender interface. Replace `traces` in both commands with your scene name.

```bash
uv run --no-project --python 3.11 --with bpy==5.0.1 python - <<'PY'
from pathlib import Path
import bpy

name = 'traces'
bpy.ops.wm.open_mainfile(filepath=str(Path(f'assets/og/{name}.blend').resolve()))
bpy.context.scene.render.filepath = f'/tmp/{name}.png'
bpy.ops.render.render(write_still=True)
PY
pnpm --filter evlog-docs og:art /tmp/traces.png
```

The [art script](./scripts/og-art.ts) fades all four edges to transparent and writes `apps/docs/server/og/traces.webp`. Check the cutout over a grid so a dark background can't hide a hard edge.

Import the WebP with `bytes:` in the image route and add the unversioned path to `featured`, following `/compare/opentelemetry`. Leave the path out to use the default panel.

### Render the shared panel

The [studio script](./scripts/og-studio.ts) draws the `evlog map` score on `scan` and the sampling and AI SDK examples on `display`. Edit the readouts there. The script also saves both screens blank for navigation icons. `cables` shows the connections on the Drain Pipeline page.

Run this from the repository root to render the three scenes:

```bash
uv run --no-project --python 3.11 --with bpy==5.0.1 python - <<'PY'
from pathlib import Path
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

for name in ('scan', 'display', 'cables'):
    bpy.ops.wm.open_mainfile(filepath=str(Path(f'assets/og/{name}.blend').resolve()))
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    def project(x, z, y=-0.392):
        v = world_to_camera_view(scene, scene.camera, Vector((x, y, z)))
        return Vector((500 * v.x, 630 * (1 - v.y)))
    a, b, d = [project(x, z) for x, z in [(1.42, 1.07), (5.32, 1.07), (1.42, -1.07)]]
    columns = [(b - a) / 872, (d - a) / 478.48, project(3.37, 0)]
    print(name, *(f'{n:.5f}' for column in columns for n in column))
    scene.render.filepath = f'/tmp/{name}.png'
    bpy.ops.render.render(write_still=True)
PY
pnpm --filter evlog-docs og:art /tmp/scan.png /tmp/display.png /tmp/cables.png
```

If you move the camera of `scan` or `display`, copy its six printed values into [panel.ts](./server/og/panel.ts). Rerun `og:art` and check that the icons and readouts sit inside the glass.

### Check every card before a PR

The production server looks up the current branch on GitHub. An unpublished branch returns a 404. Point the local server at the content snapshot instead:

```bash
pnpm --filter evlog-docs exec vitest run test/og.test.ts
pnpm --filter evlog-docs build
VERCEL_GIT_COMMIT_REF=$(git log -1 --format=%H -- apps/docs/content) node apps/docs/.output/server/index.mjs
```

In a second terminal, pass the server's origin to the checker:

```bash
pnpm --filter evlog-docs og:check http://localhost:3000
```

The checker reads `/api/content/list`, checks each page's canonical URL and share tags, then fetches the PNG from the build. It rejects duplicate cards and prints the path to a temporary gallery. Review `evlog map`, a framework, Wide Events and the long OpenTelemetry title side by side at 360 to 480 pixels wide. Check the landing separately when you change the shared renderer.

## Agents and search engines

- Every page answers markdown to `Accept: text/markdown`, and at `/raw/<path>.md` and `<path>.md` (`nuxt-agent-discovery`).
- `/llms.txt` and `/llms-full.txt` list the site's own pages in sidebar order (`nuxt-llms`, `modules/config/runtime/server/plugins/llms.ts`).
- `/mcp` is an MCP server with tools to list, read and search the pages and to estimate a log bill (`@nuxtjs/mcp-toolkit`, `server/mcp/tools/`).
- Canonical URLs, Open Graph, JSON-LD, `sitemap.xml` and `robots.txt` come from the Nuxt SEO modules. The sitemap lists the site's own pages with the date of each file's last commit (`config/content-dates.ts`).
- `config/redirects.ts` holds every retired URL. `test/redirects.test.ts` checks that each URL of the evlog 2 sitemap (`test/v2-urls.txt`) and each docs URL that evlog's own messages print still leads to a page.
