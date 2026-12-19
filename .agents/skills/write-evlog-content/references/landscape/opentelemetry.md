# OpenTelemetry

Checked: 2026-09-08 · Source: https://opentelemetry.io/docs/

Not a competitor, and the page that treats it as one loses the reader who runs a collector. evlog ships an OTLP drain, so the true relationship is "evlog speaks this".

## What it does

- Three signals: traces, metrics, logs. A span carries a name, a duration, a status, and attributes.
- Semantic conventions standardize shared attributes such as `http.request.method`, `server.address`, and `error.type`. Custom application attributes are valid too. Query support depends on the backend.
- SDKs instrument the runtime; the Collector receives, processes, and exports. OTLP is the wire protocol, over gRPC or HTTP.
- Trace sampling can be head-based at the SDK or tail-based in the Collector. Do not equate trace sampling with log-event sampling.
- Context propagation carries `traceparent` across services.

## Where evlog sits

- A wide event is a log record, while a span represents a timed operation in a trace. Both can carry application attributes. evlog does not create spans or metrics.
- `evlog/otlp` exports logs over OTLP HTTP to `/v1/logs`, not to gRPC-only endpoints, so an evlog event lands next to spans the rest of the stack already emits.
- The `TraceContext` enricher reads the incoming `traceparent`, which can associate an event with a trace someone else started. Its incoming parent span ID is not necessarily the active server span ID. Use the active OTel SDK context for that association.

## What we must never say

- That OpenTelemetry is heavy, complicated, or overkill. That is a positioning line, not a claim, and the reader running a collector reads it as ignorance.
- That evlog replaces it. It exports to it.
- That attribute naming is arbitrary. Semantic conventions exist and a page inventing field names next to them is teaching the reader a habit their vendor will punish.

## Security

Checked: 2026-12-18 · @opentelemetry/api 1.10.0, @opentelemetry/api-logs 0.223.0, @opentelemetry/sdk-logs 3.2.0, @opentelemetry/exporter-logs-otlp-http 0.303.0, method in [README.md](./README.md#security)
Sources: https://registry.npmjs.org/@opentelemetry/sdk-logs/3.2.0 and the registry entry of every package in the tree, https://github.com/advisories, https://github.com/open-telemetry/.github/blob/main/SECURITY.md, https://scorecard.dev/viewer/?uri=github.com/open-telemetry/opentelemetry-js, https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/processor/redactionprocessor

- Measured as the four packages a Node app installs to export logs over OTLP HTTP: 11 packages that 6 npm accounts can publish into, all 11 with provenance, each top-level version published from GitHub Actions.
- No install scripts in the tree. `npm audit` reports nothing for these versions.
- No redaction in the SDK packages. Redaction lives in the Collector, as the `redaction` processor in opentelemetry-collector-contrib.
- opentelemetry-js has private vulnerability reporting and takes its policy from the `open-telemetry` organization. OpenSSF Scorecard: 7.2.
- evlog exports to this stack rather than replacing it, so a security sentence compares evlog's own install with the SDK's, never with the Collector.
