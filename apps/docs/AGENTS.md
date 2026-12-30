# evlog docs

Read the root `AGENTS.md` first. This file only adds docs-specific rules.

## Nuxt UI components in MDC

Nuxt UI ships the components this site renders inside markdown. Use them as the module exposes them, and never rename or re-skin one from the outside.

- **Call the component by its MDC tag, not by its Vue name.** `@nuxt/ui` registers a tag map (`mdc.components.map` in its module): `::accordion`, `::accordion-item`, `::callout`, `::card-group`, `::code-group`, `::collapsible`, `::field`, `::steps`, `::tabs`. Writing `::prose-accordion` reaches the same globally-registered component by accident and is wrong: the tag map is the public surface, the `Prose*` names are Nuxt UI internals.
- **Only pass props the prose wrapper declares.** The wrappers are thin and expose a small set (`ProseAccordion` takes `type`, `class`, `ui`). Anything else lands on the underlying component through attribute fall-through, which happens to work until the wrapper grows a root element. Read the component in `node_modules/@nuxt/ui/dist/runtime/components/prose/` before inventing an attribute.
- **Style a component through its own `ui` prop or `app.config.ts`**, never by wrapping it in a bordered box. An accordion already draws its dividers; a parent that adds a border and a background is fighting the theme and will drift from it.
- **A component carries meaning, not texture.** An accordion holds answers the reader chooses between. Do not fold prose that already reads fine into a component, and never restate on a page something the same page says a few paragraphs above.

## Framework tabs

A group of snippets keyed by framework uses `::framework-tabs`, not `::code-group`. Same body: one fence per framework, the framework in the bracket label, the file path after the brackets as fence meta: ```` ```ts [Nuxt] server/plugins/evlog-drain.ts ````. The path renders top-left of the header with its file-type icon, exactly like a plain fence header; the picker sits at the right edge. Never repeat the path as a `// path` comment inside the body.

Give Nuxt and Nitro separate fences. Nuxt auto-imports `defineNitroPlugin`, `defineEventHandler` and `useLogger`. The `[Nitro]` tab targets Nitro 3: import `definePlugin` from `nitro` and `defineHandler` from `nitro/h3`. For evlog 3, import `useLogger` from `evlog/nitro` on Nitro 3 and `evlog/nitro/v2` on nitropack. Set `serverDir: './'` when Nitro 3 examples put routes at the project root.

The component (`app/components/content/FrameworkTabs.vue`) renders a single picker, not a tab strip, so a group can hold every integration without wrapping. It resolves each label through `app/utils/frameworks.ts` for the colour logo. Every tab is in the prerendered HTML. `app/composables/useFramework.ts` saves the reader's choice in the `evlog-framework` cookie. Before first paint, `app/plugins/framework-choice.ts` sets `<html data-framework>` from that cookie and CSS generated from the registry shows the matching tab, header and trigger. Vue state only drives the menu after mount, so hydration never sees markup that depends on the cookie. Pages are static (`x-vercel-cache: HIT`); never make server rendering depend on a cookie here. A label naming no framework still renders, without a logo, and viewing it does not change the site-wide choice. A single fence headed by a framework name (`[Nuxt (auto-imported)]`) goes through the same registry in `app/components/prose/Pre.global.vue`. New integration: add it to the registry with its `logos:` mark, or a colour SVG in `app/assets/icons/` when the collection lacks one. Never tint a monochrome icon to fake a brand colour.

Nothing else goes inside the group. A `::callout` between two fences closes the group at its own `::` and the fences after it fall out as loose blocks.

`::code-group` stays for everything else: package managers, input/output pairs, before/after.

## Structured data

JSON-LD carries the facts that are **not** already in the page text: the license, the price, the application category. Never restate the page's own prose in it. Copy is crawlable where it is written, so a second copy in a `.vue` file buys nothing and drifts.

`app/pages/index.vue` emits the `SoftwareApplication` node.

## Open Graph images

- Let new docs pages inherit the panel from `navigation.icon`. Reserve a custom scene for a page where the object explains the subject, such as the two leads joining logs to traces. Register the exact page path, never a whole section.
- Follow the [render and review steps](./README.md#open-graph-images) before changing the template or adding artwork. Keep the editable scene and transparent WebP together in the change. Leave review galleries and sample posts out of Git.

## Versions

`content/`, `versions.ts` and `config/redirects.ts` belong to the branch, everything else is the same app on `main` and `v3`. A change to the app goes to `main` and reaches `v3` with the next sync; a change to the v3 pages goes to `v3`. Articles in `content/now/` go to `main`, also when they are about v3. Read `README.md` before touching either.

## Interactive doc components

A component the reader operates (`LogCostCalculator`) is not a looping animation and does not follow the rules below: it has no timeline, and it is as tall as its controls need. Two rules do carry over: it must not shift the layout while the reader uses it, and it stays inside `sm:` breakpoints.

What is specific to it: **a component that computes a number shows where the number came from.** Measured constants carry the measurement in a comment and on screen, third-party figures carry the date they were read, and any rate that can go stale is an input the reader can overwrite rather than a claim the page makes.

## Doc animation components (`app/components/content/`)

MDC animation components (e.g. `EnricherChain`, `DrainFanOut`, `StreamBus`) follow a strict set of rules:

- **Fixed outer size, always.** The component must occupy the same height and width from t=0 to the end of the loop. Layout below the animation must not shift while the user reads the page.
- **Pre-allocate every slot.** Lines, rows, frames, buffer cells must all exist in the DOM from the start. Animate `opacity`, `color`, `transform`, never `max-height: 0 → N`, never conditional `v-if` on structural elements.
- **Use `useTimedSequence`** from `~/composables/useTimedSequence` for the timeline. Honor `prefers-reduced-motion` by snapping to the final state.
- **Wrap in `<Motion>` from `motion-v`** with `not-prose my-8` and an `IntersectionObserver` so the animation starts when scrolled into view.
- **Header bar** with status pill + play/pause + restart buttons (mirror `DrainFanOut.vue`).
- **Compact by default**: `text-[10px]` for body, `text-[9px]` for footers/labels, `leading-tight` or `leading-snug`, `py-1.5` / `py-2` headers/footers, `space-y-0.5` or none, `gap-1.5` or smaller. The doc page width (sidebar + TOC) is narrow; aim for a final height under ~280px.
- Use `<div>` (not `<ol>/<li>`) for repeating slots. List elements collide with the grid layout.
- **No viewport-dependent layout shift.** Stick to a single column at any width or use `sm:` for the optional split, never `lg:` (the doc content area never reaches the `lg:` breakpoint).

## Capture hooks (`data-section`)

Every MDC content component carries `data-section="<its MDC tag>"` on its root element (`DrainFanOut.vue` renders `data-section="drain-fan-out"`), and every landing section in `app/components/landing/` carries `data-section="landing-<name>"` (`LandingHero.vue` renders `data-section="landing-hero"`).

- **A new section component adds its hook in the same commit.** For a content component the value is the kebab-case MDC tag the markdown already uses, so the two never have to be reconciled.
- **The hook exists because utility classes cannot identify a section.** Many content components share the same wrapper classes; a screenshot tool handed that selector frames the wrong one, or silently frames the top of the page.
- **It is a tooling hook, not an anchor.** Add an `id` when a section deserves a real URL fragment. Keep the two separate: an `id` gets renamed for reader-facing reasons, `data-section` follows the component.
