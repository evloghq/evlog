# winston

Checked: 2026-08-14 · Source: https://github.com/winstonjs/winston

The incumbent. A reader naming winston usually inherited it rather than chose it, which changes what the page owes them: a migration path, not an argument.

## What it does

- `winston.createLogger({ level, format, transports })`. Multiple transports on one logger, each with its own level.
- Formats compose through `logform`: `combine`, `timestamp`, `json`, `printf`, and custom formats.
- Transports ship for console, file, and HTTP, with a large third-party set (`winston-transport` is the base class).
- Profiling helpers (`logger.profile`), child loggers (`logger.child`), and exception and rejection handlers.
- Levels follow npm's by default, and custom level sets are supported.

## What evlog does differently

- winston's unit is the message with metadata attached. evlog's unit is the request, and the message is one field of it.
- Format composition happens per write. evlog shapes the event once, at emit.
- winston has no sampling and no per-drain retry policy. A user builds those into a custom transport.

## What we must never say

- That winston cannot do structured output. `format.json()` is core.
- That it is unmaintained. Check the repository before writing anything about its activity.
- Anything about its overhead without a number and a source, this file included. Overhead is the claim a reader checks first, and the published comparisons are pino's ([benchmarks](https://github.com/pinojs/pino/blob/main/docs/benchmarks.md)), which name their setup. Reproduce one against the versions you are writing about, cite what you ran, or leave the subject alone.

## Security

Checked: 2026-12-18 · winston 3.19.0, method in [README.md](./README.md#security)
Sources: https://registry.npmjs.org/winston/3.19.0 and the registry entry of every package in the tree, https://github.com/advisories/GHSA-j8fv-6x8p-p766, https://github.com/advisories/GHSA-ch7m-m9rf-8gvv, https://github.com/advisories/GHSA-m99c-cfww-cxqx, https://github.com/advisories/GHSA-286p-vc9p-p5qv, https://github.com/winstonjs/winston/blob/master/SECURITY.md, https://scorecard.dev/viewer/?uri=github.com/winstonjs/winston

- `winston` installs 29 packages that 91 npm accounts can publish into. None of the 29 carries provenance. winston 3.19.0 was published by the `dabh` account.
- No install scripts in the tree. `npm audit` reports nothing for these versions.
- `color`, `color-convert`, `color-name` and `color-string`, all in winston's tree today, had malware versions after an npm account takeover on 8 Sep 2025. winston's tree only moved to `color` 5 on 30 Sep 2025, when `@dabh/diagnostics` 2.0.5 replaced `colorspace`, on `color` 3, with `@so-ric/colorspace`, on `color` `^5.0.2`.
- No redaction: nothing in `winston` or `logform` redacts fields. A user writes a custom format.
- A security policy, no private vulnerability reporting. OpenSSF Scorecard: 4.3.
- Do not present the September 2025 malware as a winston compromise. During the takeover winston's tree resolved `color` 3, which none of the malware versions belong to.
