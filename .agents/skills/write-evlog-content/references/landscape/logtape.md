# LogTape

Checked: 2026-09-08
Sources: https://logtape.org/manual/library, https://logtape.org/manual/contexts, https://logtape.org/manual/testing, https://logtape.org/comparison

## What it does

- Categories let a consuming application configure output for library code. LogTape also supports application logging.
- `logger.with()` provides explicit context. `withContext()` needs configured context-local storage and a compatible runtime.
- Structured records support message templates and properties. Sinks handle delivery.
- Testing packages provide capture and assertions. Redaction is a separate package.

## What comparisons must distinguish

- evlog's accumulator and `fork()` are not the same feature as implicit context propagation.
- evlog provides a memory drain for capturing records. Do not describe it as lacking all testing or capture support.
- A library can accumulate an object and emit once with either logger. Compare the supplied lifecycle and integration code.
- Historical bundle and throughput figures do not establish a winner for current browser imports. Match versions, entry points, workloads, and output before comparing numbers.

## Security

Checked: 2026-12-18 · @logtape/logtape 2.4.3, @logtape/redaction 2.4.3, method in [README.md](./README.md#security)
Sources: https://registry.npmjs.org/@logtape/logtape/2.4.3, https://github.com/advisories, https://github.com/dahlia/logtape/blob/main/SECURITY.md, https://github.com/dahlia/logtape/blob/main/packages/redaction/src/field.ts, https://github.com/dahlia/logtape/blob/main/packages/redaction/src/pattern.ts

- `@logtape/logtape` installs 1 package, with no dependencies, that 1 npm account can publish. It was published from GitHub Actions with provenance.
- No install script. `npm audit` reports nothing for this version.
- Redaction is the separate `@logtape/redaction` package, off until a sink is wrapped with it. `redactByPattern()` takes value patterns, and the package exports ones for email addresses, credit card numbers, JWTs, US SSNs and Korean RRNs. `redactByField()` matches property names, and its default list is substring regexes, among them `/key/i`, `/auth/i`, `/credential/i`, `/private/i`, `/email/i` and `/address/i`.
- A security policy and private vulnerability reporting. Scorecard has not scanned it.
