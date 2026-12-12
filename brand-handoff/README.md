# evlog Brand and Landing Handoff

This document hands the evlog brand and landing work to a new designer-engineer. It covers what evlog is, what has been built over 29 rounds, what the maintainer (Hugo) liked and rejected and why, the design system as it stands, what is still open, and how to work with him. Read all of it before drawing anything. Most of what is here is the reason something was rejected, and every one of those reasons is a rule.

The images referenced as `[NN]` are in the `images/` (next to this file) folder shipped with this document, numbered in the order below.

## 1. What you own

- **The mark (logo).** Still unresolved after eight symbol rounds. No mark is approved. The circle-with-a-dot used as a placeholder in many prototypes is rejected as a logo.
- **The landing hero.** The page now ships with the R17 "A1 stack" hero [10] as the starting point. It is the one Hugo picked when going back over every round, not a finished answer. The hero is where most of the 29 rounds went, and it is where the most ambitious 3D work is wanted.
- **The visual system around them.** Type, colour, surfaces, motion, the event card, the close and footer, OG images, social avatars.
- **Polish of the landing sections** already ported into the docs app.

## 2. The product

evlog is a TypeScript logging library built on wide events and structured errors. Source of truth: `packages/evlog` in `github.com/evloghq/evlog`. Never state a fact you can't verify there, and never invent numbers.

- **One request, one event.** Instead of ten scattered log lines, a request produces one complete event with every field set along the way: `log.set({ user })`, `log.set({ cart })`.
- **Errors that explain themselves.** `createError({ message, status, why, fix, link, cause })`. The event carries the error with its why and its fix.
- **For humans and for agents.** Pretty, tree-shaped output in the terminal; JSON for backends and coding agents (`evlog logs` lets an agent read production events).
- **Drains** to Axiom, Better Stack, ClickHouse, Datadog, fs, HyperDX, Loki, memory, OTLP, PostHog, Sazabi, Sentry.
- **Integrations**: Nuxt, Next.js, Nitro, SvelteKit, Hono, Express, Fastify, Elysia, NestJS, React Router, oRPC, Effect, Cloudflare Workers, and more.
- Also: sampling, audit logs (`log.audit()`), signals (a model judges events to catch the 200s that failed), PR review of logging gaps, the `evlog` CLI (`evlog init`, `evlog map`, `evlog agents`).
- 0 runtime dependencies, MIT, site at evlog.dev. v3 is in beta; the new identity is meant to ship with it.

**The message.** Headline: "Stop digging through logs". Lead: "evlog writes one event per request: every field you set along the way, the error with its why and fix, the status and the duration. You read one event instead of searching twenty lines, and so does your coding agent." The README's line: "Digging through logs is not observability. It's hope." Frame everything around finding bugs faster and not having to go into the logs, not around the term "wide events" alone.

**The story the page tells.** One incident, followed from the hero to its fix: a checkout request (`POST /api/checkout`, user `usr_c7ee`, 3 items, 95.00), slow or failing in one place, and the one event that says where and why. Use problems developers recognise that are not trivial: a card declined by the issuer (402), a tax API cache miss making checkout take 1.90 s, a database unreachable (503).

## 3. Where things are

### The draft PR

- Branch `feat/landing-redesign` on `evloghq/evlog`, draft PR [#1347](https://github.com/evloghq/evlog/pull/1347) into `main` (the PR body has screenshots).
- The landing is `apps/docs/app/pages/index.vue` and its components. Read `AGENTS.md` at the repo root and `apps/docs/AGENTS.md` before changing anything: they carry hard rules on comments, prose, tests and PRs.
- The hero renders with vgpu 0.6 (`vgpu`, `@vgpu/wgsl`), Hugo's own WebGPU library, and falls back to a static poster.

### The sandbox (on Hugo's Mac)

Everything that was explored lives in `~/Debug/sandbox/evlog-brand/`, outside the repo. Ask Hugo for the folders you need.

| Path | What |
|---|---|
| `site/` | Vite site, `npx vite --port 4418`, one folder per round (`r5`, `r8-hero`, `r14-hero`, ..., `r29-board`) |
| `site/r18/` | The full landing page that was ported (sections, design system, compose script, QA scripts) |
| `site/r17-hero/a1-stack/` | The chosen hero |
| `site/r24-hero/event-lab/` | The approved event card (design D, "Sheet") |
| `research/` | Every round's brief (`r10-brief.md` to `r29-board-brief.md`), reference captures, fonts, peers |
| `shots/` | About 2,100 renders and screenshots, named `r<round>-<thing>-<size>@2x.png` |
| `marks-r8/`, `type-r8/`, `wordmark-r7/` | The last symbol, type and wordmark rounds |
| `CONTEXT.md` | The shared context every agent read; partly superseded by this document |

## 4. Design system as it stands

### Colour

| Token | Value | Use |
|---|---|---|
| Ground | `#08080A` | Page background |
| Surface | `#0E0E11` | Cards, panels |
| Foreground | `#EDEDF0`, then `#B4B4BC`, `#85858F`, `#4E4E57` | Text levels |
| Rules | `#1A1A1F`, `#26262C` | Hairlines |
| Accent | `#2853FF`, ink `#6787FF`, ring `#1B359D` | evlog blue, the only accent |
| Alternate accent | `#E1342D`, ink `#F25C53` | Hugo's red, available as a theme (`?accent=red` in the sandbox) |
| Failure | `#E1342D` | Only on what failed. Must read as a true red, never pink |
| Diff | add `#4ADE80`, del `#FF7078` | Terminal and code diffs |

- One accent at a time. The accent marks what is in focus, never decoration.
- No orange anywhere. No purple glow, no rainbow, no bloom haze.
- Red and green stay vivid, never washed out.
- Readable text is at least 6:1 contrast. No faded grey body text.

### Type

- **Geist** for headings (weight 300) and body (400). Geist was questioned early as "Vercel's default voice", and many alternatives were tried and rejected (Mona Sans with Martian Mono, Switzer, General Sans, Satoshi, Inter, and every free face that "looked like Inter"). Geist is what the pages settled on.
- **Commit Mono** for code, events and labels.
- **Never propose ABC Diatype.** Hugo rejected it.
- The headline must stay clear and readable. An earlier round made it hard to read and was rejected for it.

### Surfaces

- Cards are elevated with soft shadows, not hard borders.
- When a border exists, every edge is one even hairline: no heavier top edge, no colour change where borders meet, no doubled lines.
- Surfaces that run past the view fade out with a mask-image edge fade (Linear-style), without hiding the main content.
- At most one card overlaps a product surface.
- No unexpected empty space inside product containers.
- Show one real product surface per section, cropped to its panel. Never whole app clones, never text-only "moments".

### The event card ("Sheet", approved) [21]

The approved way to show an evlog event. Use it as the reference everywhere an event is shown.

- One hairline surface (`#0C0C0F`, 1 px `#1E1E24`, radius 10).
- One mono family in two sizes (13/24 body, the request line 17/28).
- One grid for every line, error included: key, value, source (`8ch 1fr auto`).
- Colour only on what failed. One plain line of code (`throw createError({ message, status: 402, why, fix })`).

```
14:02:11.338  error  shop
POST /api/checkout                                402  1.20s
error   Payment failed                                    stripe
why     Card declined by issuer
fix     Ask the customer for another card
        throw createError({ message, status: 402, why, fix })
user    id=usr_c7ee plan=pro                              auth
cart    items=3 total=95.00                               checkout
payment provider=stripe status=declined                   stripe
```

The rejected predecessor ("Inspector": big red 502, a tinted error box with a nested code box, Lucide icons, cyan/red/purple labels) read as AI-generated. Never nest boxes in cards, never use generic icon sets, never mix label colours or fonts, never use big stat numbers. Build hierarchy from size, weight, alignment and spacing.

### Terminals

Terminal showcases must look real, colour added and removed lines, and make clear which lines are the developer's request, what the agent ran, what production returned, and the diff.

### Performance and craft (part of design quality)

- Verify at device pixel ratio 2 across laptop widths (the QA sweeps covered 900 to 2560 px in 40 px steps at heights 700/800/900/1080/1300, plus 1440×900, 1280×720, 1920×1080, 390×844, 430×932), with automated checks for overflow, overlaps and alignment.
- Zero layout shift. The hero's poster is the LCP and equals frame 0 of the live render. First paint under 300 KB.
- Crisp SVG lines, no blur on content.

## 5. The mark

No mark is approved. What was learned:

- **Rejected first rounds**: marks derived from the old identity (pixel font, blue, gradient, blocky shapes) were heavy and unoriginal. Do not start from the current assets (Geist Pixel wordmark, favicon, `LandingCta` gradient).
- **Readings that killed marks**: an "e" with an extended crossbar reads as "e-minus"; a focal fan of converging lines reads as a whisk; a point on a horizon reads as a slider; a slice reads as Saturn; a rangefinder reads as a glitchy S; a leader reads as √; a striped disc, a circle unrolling into a line, a log roll were "diagrams of the idea, not marks".
- **Round 8** [05] kept round 7's strongest idea (one part of a blurred whole drawn out into a sharp line) and explored 77 marks in 8 territories down to 3 finalists. None was approved. Hugo's verdict on the finalists he was shown: far from good.
- **The circle-with-dot** placeholder used on prototypes is disliked as the logo.
- **Wordmark**: a drawn "Stadium" line wordmark (round 7) was kept as the most promising; the nav in the latest prototypes uses a plain `evlog` wordmark in Geist.

What the mark must be: hyper-minimal, ultra-fine (not thick, not large), original, drawable from memory, usable at 16 px, disruptive compared with other observability brands, with a one-sentence reason behind it. Drawn as real vectors on a grid, never letters typed in a font, no gradient fill, no glow, no glass, no rounded square with initials. Explore wide in a minimal and a bold version, then simplify. Every element gets reworked, the logo included.

## 6. The hero: every round and what it taught

The brand idea that held from the start: **resolve**. Scattered logs are a blurred picture, and evlog brings one request into focus. An image resolves; an incident resolves. One thing is sharp, everything else sits back. A wide event is a line, not a box. Real material: real log lines and real events, never texture.

| Round | What it was | Verdict | Image |
|---|---|---|---|
| R5 | Blurred real log lines converge into one point; one hairline runs over a millisecond ruler, fields hang off it on leaders, one accent dot where the event is emitted | "It's getting better." Carried forward | [01] |
| R8 / R9 | "Depth": sheets of real log lines recede and bend into one point, the event comes out sharp (WebGPU). "Lens": a wall of blurred logs with a focus lens under the cursor | Liked at the time ("a thousand times better" than later rounds, he said much later). Later judged "very simple, the one we expect" | [02] [03] [04] |
| R14 | "Lit": the app as buildings on a plinth, rooms lit as the request passes, one dark building with no logger | First called "prisons, cages". Later: "that was already better" than what followed. The dark uninstrumented building worked | [06] |
| R16 | Glass model, cutaway floor, drawn plan | Glass was interesting "but we weren't quite there yet". Hugo later warned that citing a hero means a minimum to go beyond, not a target | [07] [08] [09] |
| R17 | **A1 stack**: browser windows, the server as a glass stack of routes (one lit blue), Postgres, Redis, Stripe, tax API, the event printed as a tree | His favourite at the time. **Chosen for the PR** | [10] [11] |
| R18 | A1 variants (close-up, exploded view, double exposure) | Variations, none replaced A1 | [12] |
| R19 | Blender renders: a server rack with real devices; an exploded teardown of a board with a chip | Fixed the toy look, but evlog's purpose got lost. The "chip" idea was "cool" | [13] [14] |
| R20 | H1 log tree, H2 before/after terminal, H3 | Explored the product itself; not retained | [15] [16] |
| R21 / R22 | Scroll-driven laptop, real-time, loupe, slips of paper with log lines | Scattered-logs heroes judged visually unappealing | [17] [18] |
| R23 / R24 | A bright studio maquette of the app (Blender), then with an evlog module and scenario buttons | Bright chosen over night-lit (night-lit was too dark to read). R24: clumsy, ugly buttons, circle logo, the failure too far down the chain, not clear that a log passes through | [19] [20] |
| R25 | Four interactive heroes: glass journey, break-it-yourself, a thread of light through glass panes, an x-ray loupe over a checkout | "They are all ugly. Either too simple, or really too ugly with things that don't fit at all." Too interactive, not beautiful, not impressive | `r25-rejected-*` |
| R26 | Still frames: Depth in real 3D, Fanfold (printer paper), Core sample, Spectrum, Long exposure city | Depth "comes back to the one we had at the very beginning, very simple, the one we expect". Fanfold could work with good interaction. The rest off-topic | [22] to [26] |
| R27 | The app as a photoreal circuit board (Blender), then interactive from light passes | Too many elements, hard to read; the engraved text looks buggy zoomed in; not branded or styled; you can't move around it | [27] [28] [29] |
| R28 | A designed, minimal board rendered live in WebGPU, orbit and zoom | "Way too simple, not pretty, not stylish, not realistic" | [30] [31] |
| R29 | Realistic and readable: detailed board, tonal hierarchy, IBL, real-time shadows, orbit, click-to-fail | Shown, then all 3D work was set aside to ship the page with R17 | [32] [33] [34] |

### What every good hero must do

- **Be memorable and sublime at first sight**, with refined effects and layers to discover on a second look. Not an ultra-minimal diagram. The first frame must already be striking, with no slow build-up.
- **Make the problem understood at first sight**, by a newcomer: a request travels through an app that has a server, each part adds its field to one event, the failure shows in red where it happens (early and in plain terms, not at the far end of the system), and an uninstrumented part stays dark.
- **Show that an app with a server is being visualised**, not only a browser or a code snippet.
- **Look premium and considered**, never toy-like, never like a demo, never AI-generated. High level of detail, real materials, real light.
- **Stay clearly lit.** Every part reads at once. Dark, low-key moods where the system is barely visible were rejected.
- **Keep the number of elements low** so it is easy to see, read and understand. Detail is welcome when it is tonal and subordinate, not when it competes with the subject.
- **Be branded and styled**, not plain geometry or an imitation of a real object.
- **Keep text clean**: simple lettering, legible when zoomed, never engraved or distorted.
- **Let the visitor move around the object.** A fixed view was criticised.
- **Interaction: clear and full, but not too much.** R25 was too interactive; R24's choices were too limited and unclear. No ugly buttons, no instruction text. Scroll-driven animation and things that break down are welcome when they explain.
- **Keep the core idea of evlog** in every direction. Evolve good leads rather than jumping to unrelated metaphors (prisms, cities and rock strata were judged off-topic).
- **Visual appeal first.** evlog's purpose can be carried by a beautiful object, the copy and the section below, rather than by scattered logs.

## 7. The landing page

The ported page is R18's: one narrative thread, not a list of features. Order:

1. **Hero**: Stop digging through logs.
2. **Core**: "Set context. Get answers." You build the event with `log.set()`, and `createError()` puts why and fix on the error. [36]
3. **Signals**: catch the 200s that failed.
4. **Agent**: hand the fix to your coding agent; `evlog logs` gives it the same production events. [37]
5. **AI**: AI SDK observability. Always use the most recent model ids, checked at the time of writing. [40]
6. **Drains**: the same events in your tool, with fan-out and resilience. [38]
7. **Sampling**, **Audit** [39], **PR review**: then the on-ramp (onboarding) and the close.

Rules that shaped it:

- Explain what the base library does before anything built on it.
- **Do not promote Evi** (the Slack agent, `@evlog/eve`) on the landing; it belongs on a future evlog.dev/eve page.
- The close and footer must **not** be built around the visitor's own visit printed as an event (tried three times, rejected each time).
- Titles must not read as AI-generated.
- Plan for an agent-facing and a human-facing version of the page, and a marketing and a non-marketing register (Hugo cited Sentry's redesign).

## 8. References and taste

- The bar: Linear, Vercel, SpaceX, with Better Stack as the beauty bar; Clerk for showing real product UI. Not Sentry or Datadog.
- Hugo's own taste: his OSS Board and his portfolio, hugorcd.com.
- Interpret references, never copy them. Round 6 was rejected as "too much a copy of SpaceX" (ruled grid with a tick, highlight boxes, square white and grey buttons, eyebrows with icon tiles, the "choose how to get started" checklist). Round 2 copied Better Stack's frame and the OSS Board's pills.
- Hyper-minimal, ultra-fine, refined, small borders, visible craft. Prefer removing elements over adding them.

## 9. How to work with Hugo

- **Settle the message and what the visual shows before drawing.**
- **Propose render ideas in enough detail to agree on one, then build only that one.** When he asks for ideas, give ideas, not builds.
- **Explore several distinct avenues**, minimal and bold, then simplify. Don't settle on the first direction.
- **Fix every flaw you can see before showing anything.** Never present work with a list of its known weaknesses. "You see it, and on top of that, you don't fix it" is the exact complaint.
- **Present only near-final work.** Never offer a weak candidate as a fallback.
- **Test it.** Screenshot at DPR 2 at many sizes and look at every capture at full size before claiming anything works. Measure performance and layout shift.
- **Go much further than a first pass.** Basic, unrefined output is the thing he explicitly does not want.
- **When he cites a past direction, it is a floor to build past**, not the target to rebuild.
- Commits and PRs follow the repo's `AGENTS.md`: Conventional Commits, lowercase subject, no attribution to any tool or model, nothing pushed without an explicit instruction.

## 10. Open work, in order

1. **The mark.** Wide exploration, three finalists tested at 16 and 32 px, in one colour, next to the Linear, Vercel and Nuxt marks, as a GitHub, npm and X avatar, and in one calm idle loop. Then the lockups with the wordmark.
2. **The hero.** Start from R17 A1 stack [10]. The best ideas that never got finished: the chip/board from R19 and R27 to R29 (a real server with data passing through it, connections to other zones, red where it fails, black where it isn't instrumented), and Fanfold with good interaction. The unsolved tension is realism and richness versus clarity: R27 was rich and unreadable, R28 clear and empty, R29 began to reconcile them through tonal hierarchy (bright subject parts, detail kept close to the board's tone, the lit path as the brightest thing).
3. **The system around them**: OG image template, social avatars, favicon set, app icon, a one-page brand sheet.
4. **Polish of the ported landing** against the sandbox at both 1440 and 390, then the agent-facing and non-marketing versions.
