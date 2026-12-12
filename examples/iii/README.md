# iii Example

Start an iii engine first (`iii` listens on `ws://127.0.0.1:49134`, or set `III_URL`), then run it from the repository root, which builds `evlog` first:

```bash
pnpm example iii
```

To run `bun run dev` in this folder instead, build the package once with `pnpm --filter evlog build`.

Open [http://localhost:3000](http://localhost:3000) to call the worker's functions from the UI.

Check your terminal for the pretty-printed wide events, the engine's logs (`iii call engine::logs::list`) for the records `createIIIDrain(worker)` sent, and your PostHog dashboard for drained logs.
