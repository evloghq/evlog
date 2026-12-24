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
3. Drop `@beta` from the install commands in `content/` (`rg '@beta' content`). The landing's install command follows `prerelease` on its own.
4. Merge `v3` into `main`. Its `content/` and `config/redirects.ts` (every v2 path to its v3 page) come along. In `versions.ts` on `main`, set `siteUrl` to `https://www.evlog.dev`, drop v3's badge and `prerelease`, and give v2 `url: 'https://v2.evlog.dev'`.

`www.evlog.dev/v2/**` then redirects to `v2.evlog.dev`, and an evlog 2 URL without the prefix reaches its evlog 3 page.

## Run it

```bash
pnpm install
pnpm --filter evlog-docs dev
```

## Open Graph images

For a new docs page, set `title`, `description` and `navigation.icon` in frontmatter. The [image route](./server/routes/og/[...path].get.ts) prefers `seo.description` over `description` and draws the navigation icon on a shared 3D panel. It uses the top-level `icon` if you omit `navigation.icon`. Nuxt bundles Lucide, Simple Icons and the site's custom icons locally. A missing or unknown icon gets an open book.

Compare `/og/learn/redaction.png` and `/og/integrate/frameworks/nuxt.png`. The [panel renderer](./server/og/panel.ts) hashes the unversioned page path to pick one of two views of the same rack. Editing the title, changing the icon or adding another page leaves that choice alone.

The [share metadata](./app/composables/useShareImage.ts) points Open Graph and Twitter at the same 1200 × 630 PNG. Keep the [evlog wordmark](./app/assets/brand/evlog-dark.svg), Geist type and line fitting in the [renderer](./server/og/render.ts). Keep page titles out of the artwork.

### Render the landing or a sample post

Run commands from the repository root with the Node version in `.node-version`. The landing serves `apps/docs/public/og.png` directly. Edit its headline and short description in [og.ts](./scripts/og.ts). If the hero rack or its readout changes, run `pnpm --filter evlog-docs og:art` to rebuild `rack.webp`. Run `pnpm --filter evlog-docs og` after changing the rack, landing copy or renderer.

For a post, pass an output path, a finished scene name, a title and a description. Use `traces`, `record`, `adapter`, `checkout`, `console`, `cables`, `score`, `sampling` or `refund`. Reserve the blank screens (`scan` and `display`) for docs icons. The command writes a PNG without creating a blog route:

```bash
pnpm --filter evlog-docs og /tmp/post.png traces \
  "Where the trace went missing" \
  "The worker started a new trace for every job. One missing header split the request in two."
```

### Give one page a custom illustration

1. Pick a physical object that explains the page at thumbnail size. `record` brings four inputs into one event. `traces` joins two cables. Reuse an existing scene if it fits.
2. For new artwork, duplicate the closest [Blender 5 scene](../../assets/og/). Keep its camera, strip lights and Cycles settings. Use satin metal, dark glass and a small blue indicator. Keep the subject sharp in the center. Pack textures into the `.blend` file so it opens on another machine.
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

Import the WebP with `bytes:` in the image route and add the unversioned path to `featured`, following `/compare/opentelemetry`. Leave the path out to use the default panel. A post can use the WebP by name without a `featured` entry.

### Render the shared panel

The [studio script](./scripts/og-studio.ts) renders the `evlog map` score on `scan` and the sampling and AI SDK examples on `display`. Edit the readouts there. The script also saves both screens blank for navigation icons. `cables` shows the connections on the Drain Pipeline page.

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
    def project(x, z, y=-0.067):
        v = world_to_camera_view(scene, scene.camera, Vector((x, y, z)))
        return Vector((500 * v.x, 630 * (1 - v.y)))
    a, b, c, d = [project(x, z) for x, z in [(-1.09, .62), (1.09, .62), (1.09, -.62), (-1.09, -.62)]]
    columns = [(b - a + c - d) / (2 * 872), (d - a + c - b) / (2 * 496), project(0, 0)]
    print(name, *(f'{n:.5f}' for column in columns for n in column))
    print('led', project(-1.46, .17, -.018), 'edge', project(-1.685, 0, 0).x, 'slope', (b.y - a.y) / (b.x - a.x))
    scene.render.filepath = f'/tmp/{name}.png'
    bpy.ops.render.render(write_still=True)
PY
pnpm --filter evlog-docs og:art /tmp/scan.png /tmp/display.png /tmp/cables.png
```

If you move a camera, copy the printed `led`, `edge` and `slope` into `shots` in the studio script. For `scan` and `display`, also copy the six matrix values into [panel.ts](./server/og/panel.ts). Rerun `og:art` and check that the icons and readouts sit inside the glass.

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

The checker reads `/api/content/list`, checks each page's canonical URL and share tags, then fetches the PNG from the build. It rejects duplicate cards and prints the path to a temporary gallery. Review `evlog map`, a framework, Wide Events and the long OpenTelemetry title side by side at 360 to 480 pixels wide. Check the landing and sample post separately when you change the shared renderer.

## Agents and search engines

- Every page answers markdown to `Accept: text/markdown`, and at `/raw/<path>.md` and `<path>.md` (`nuxt-agent-discovery`).
- `/llms.txt` and `/llms-full.txt` list the site's own pages in sidebar order (`nuxt-llms`, `modules/config/runtime/server/plugins/llms.ts`).
- `/mcp` is an MCP server with tools to list, read and search the pages and to estimate a log bill (`@nuxtjs/mcp-toolkit`, `server/mcp/tools/`).
- Canonical URLs, Open Graph, JSON-LD, `sitemap.xml` and `robots.txt` come from the Nuxt SEO modules. The sitemap lists the site's own pages with the date of each file's last commit (`config/content-dates.ts`).
- `config/redirects.ts` holds every retired URL. `test/redirects.test.ts` checks that each URL of the evlog 2 sitemap (`test/v2-urls.txt`) and each docs URL that evlog's own messages print still leads to a page.
