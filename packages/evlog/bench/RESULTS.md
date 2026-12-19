# Benchmark results

> Generated on 2026-12-19

## Bundle size

> One row per `package.json#exports` subpath: its dist file plus every dist chunk it statically imports, unminified, gzipped together. Dependencies are not included. The total adds up the rows, so a chunk shared by several entries is counted once per entry.
> See `bench/scripts/size.ts` for methodology.

| Entry | Raw | Gzip |
|-------|----:|-----:|
| evlog/nuxt | 234.68 kB | 67.95 kB |
| evlog/eve | 230.97 kB | 65.68 kB |
| evlog/toolkit | 215.97 kB | 65.03 kB |
| evlog/vite | 221.98 kB | 64.19 kB |
| evlog/nitro/v3 | 202.72 kB | 60.48 kB |
| evlog/sveltekit | 199.67 kB | 59.24 kB |
| evlog | 196.63 kB | 58.61 kB |
| evlog/nitro | 192.72 kB | 57.61 kB |
| evlog/orpc | 188.15 kB | 56.60 kB |
| evlog/next | 187.63 kB | 56.28 kB |
| evlog/effect | 185.85 kB | 55.66 kB |
| evlog/nestjs | 179.74 kB | 54.06 kB |
| evlog/fastify | 177.51 kB | 53.25 kB |
| evlog/elysia | 176.79 kB | 53.22 kB |
| evlog/hono | 175.92 kB | 53.18 kB |
| evlog/express | 176.85 kB | 53.04 kB |
| evlog/react-router | 175.91 kB | 52.79 kB |
| evlog/workers | 175.01 kB | 52.38 kB |
| evlog/sentry | 79.25 kB | 24.86 kB |
| evlog/posthog | 68.74 kB | 21.06 kB |
| evlog/sazabi | 62.25 kB | 19.47 kB |
| evlog/hyperdx | 62.40 kB | 19.46 kB |
| evlog/datadog | 58.93 kB | 19.27 kB |
| evlog/otlp | 59.36 kB | 18.83 kB |
| evlog/next/stream | 54.26 kB | 17.63 kB |
| evlog/fs | 51.96 kB | 17.00 kB |
| evlog/loki | 44.99 kB | 15.07 kB |
| evlog/clickhouse | 45.22 kB | 14.99 kB |
| evlog/browser | 46.72 kB | 14.98 kB |
| evlog/memory | 44.99 kB | 14.93 kB |
| evlog/better-stack | 44.46 kB | 14.71 kB |
| evlog/axiom | 43.92 kB | 14.55 kB |
| evlog/polylane | 44.29 kB | 14.54 kB |
| evlog/http | 37.27 kB | 12.18 kB |
| evlog/next/instrumentation/create | 34.77 kB | 11.38 kB |
| evlog/catalog | 27.70 kB | 9.43 kB |
| evlog/enrichers | 26.33 kB | 8.82 kB |
| evlog/toolkit/storage | 22.80 kB | 8.04 kB |
| evlog/next/client | 22.36 kB | 7.74 kB |
| evlog/better-auth | 22.19 kB | 7.52 kB |
| evlog/client | 21.44 kB | 7.43 kB |
| evlog/pipeline | 23.50 kB | 7.25 kB |
| evlog/stream | 17.34 kB | 6.25 kB |
| evlog/ai | 24.45 kB | 6.16 kB |
| evlog/otlp/protobuf | 4.50 kB | 1.49 kB |
| evlog/diagnostics | 2.89 kB | 1.20 kB |
| evlog/next/instrumentation | 1.43 kB | 611 B |
| **Total** | **4595.42 kB** | **1396.06 kB** |

## Bundled size vs alternatives

> Canonical basic setup per library (`bench/bundled/`), bundled with esbuild 0.28.2 (esm, platform node, target node18, minify on), gzipped.
> See `bench/scripts/bundled-size.ts` for methodology.

| Library | Version | Raw | Gzip | Modules |
|---------|---------|----:|-----:|--------:|
| evlog | 2.41.0 | 47.05 kB | 17.29 kB | 30 |
| pino | 10.4.0 | 61.01 kB | 20.46 kB | 30 |
| consola | 3.4.2 | 74.78 kB | 22.64 kB | 6 |
| winston | 3.19.0 | 144.17 kB | 47.44 kB | 116 |

## Comparison vs alternatives

> These workloads use different output paths, so the numbers do not rank the libraries. Pino serializes JSON and writes to /dev/null, Winston serializes to a no-op stream, and silent evlog and the no-op Consola reporter skip console serialization. The lifecycle group compares one evlog event with several records from the other libraries.
> See `bench/comparison/vs-alternatives.bench.ts` for the setup.

### simple string log

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 1.83M | 548ns |
| pino | 1.09M | 918ns |
| winston | 1.20M | 830ns |
| consola | 2.79M | 358ns |

### structured log (5 fields)

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 1.64M | 610ns |
| pino | 716.1K | 1.40µs |
| winston | 431.6K | 2.32µs |
| consola | 1.71M | 585ns |

### deep nested log

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 1.55M | 643ns |
| pino | 464.9K | 2.15µs |
| winston | 164.0K | 6.10µs |
| consola | 1.01M | 989ns |

### child / scoped logger

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog (createLogger + set + emit) | 1.70M | 587ns |
| pino (child.info) | 845.0K | 1.18µs |
| winston (child.info) | 430.0K | 2.33µs |
| consola (withTag.info) | 280.4K | 3.57µs |

### wide event lifecycle (evlog-native pattern)

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog — accumulate + emit (1 event) | 1.58M | 634ns |
| pino — 4 separate log calls | 205.8K | 4.86µs |
| winston — 4 separate log calls | 111.9K | 8.94µs |

### burst — 100 sequential logs

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 17.8K | 56.26µs |
| pino | 10.3K | 97.47µs |
| winston | 7.5K | 133.88µs |
| consola | 39.4K | 25.38µs |

### logger creation cost

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog — createLogger() | 16.85M | 59ns |
| pino — pino.child() | 7.50M | 133ns |
| winston — winston.child() | 5.38M | 186ns |
| consola — consola.withTag() | 310.3K | 3.22µs |

## Core benchmarks

> Recorded 2026-11-11 at `7407ea9` (sandbox VM): Node v24.22.2, Intel(R) Xeon(R) Processor @ 2.50GHz (4 vCPU), Debian GNU/Linux 12 (bookworm), Linux 6.18.56 x86_64. See /reference/benchmarks/core on evlog.dev for every recorded run.
>
> These numbers only compare with a run on the same machine. Another machine, including a GitHub Actions runner, gives different numbers for the same code. The CI `bench` job benchmarks the base branch and the pull request on one runner and compares those two runs, not this baseline.

### multi-step agent flush throughput

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| 6 steps, with subscriber | **3.5K** | 283.48µs | 470.83µs | 1,764 |
| 6 steps, no subscriber | **3.4K** | 297.05µs | 528.84µs | 1,684 |
| 50 steps, no subscriber | **1.6K** | 637.75µs | 988.27µs | 785 |
| 50 steps, with subscriber | **1.2K** | 814.63µs | 3.324ms | 614 |

### client log serialization

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| JSON.stringify — minimal log | **1.59M** | 628ns | 1.20µs | 795,875 |
| JSON.stringify — rich log | **583.6K** | 1.71µs | 3.85µs | 291,819 |
| JSON.stringify — batch of 10 | **69.7K** | 14.34µs | 34.72µs | 34,864 |
| JSON.stringify — batch of 50 | **14.9K** | 66.92µs | 162.62µs | 7,472 |

### client log formatting

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| build formatted log object (minimal) | **863.0K** | 1.16µs | 2.27µs | 431,498 |
| build formatted log object (with identity spread) | **705.6K** | 1.42µs | 2.55µs | 352,795 |
| build + serialize (rich log) | **405.2K** | 2.47µs | 4.30µs | 202,624 |

### pipeline — push throughput

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 1 event (no flush) | **316.6K** | 3.16µs | 8.08µs | 158,304 |
| push 100 events (no flush) | **7.7K** | 129.63µs | 205.35µs | 3,857 |
| push 1000 events (no flush) | **1.9K** | 534.95µs | 540.42µs | 935 |

### pipeline — push + batch trigger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 50 events (triggers 1 batch flush) | **39.3K** | 25.42µs | 50.82µs | 19,673 |
| push 200 events (triggers 4 batch flushes) | **2.9K** | 340.49µs | 5.821ms | 1,763 |

### pipeline — buffer overflow

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 1100 events (100 dropped, buffer=1000) | **3.0K** | 328.38µs | 668.96µs | 1,594 |

### pipeline — serialization in drain

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 50 + JSON.stringify batch in drain | **8.8K** | 113.59µs | 512.85µs | 4,454 |

### createUserAgentEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no user-agent header | **6.49M** | 154ns | 296ns | 3,247,045 |
| Googlebot | **1.19M** | 841ns | 1.37µs | 594,648 |
| Firefox Linux | **1.07M** | 933ns | 1.60µs | 535,901 |
| Chrome desktop | **680.7K** | 1.47µs | 3.56µs | 340,351 |

### createGeoEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| Vercel headers (full) | **1.04M** | 965ns | 1.56µs | 517,909 |
| no geo headers | **562.4K** | 1.78µs | 3.37µs | 281,182 |
| Cloudflare headers (country only) | **245.4K** | 4.08µs | 6.48µs | 122,690 |

### createRequestSizeEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no content-length | **3.90M** | 256ns | 443ns | 1,949,539 |
| with content-length | **3.02M** | 332ns | 560ns | 1,508,232 |

### createTraceContextEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no trace headers | **3.24M** | 308ns | 516ns | 1,621,487 |
| with traceparent + tracestate | **1.45M** | 692ns | 1.02µs | 722,954 |
| with traceparent | **1.09M** | 920ns | 1.29µs | 543,723 |

### full enricher pipeline

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| all enrichers (no headers) | **441.7K** | 2.26µs | 3.49µs | 220,871 |
| all enrichers (all headers present) | **121.9K** | 8.20µs | 17.91µs | 60,975 |

### createError

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| string message | **145.1K** | 6.89µs | 18.33µs | 72,538 |
| with status | **136.0K** | 7.35µs | 16.93µs | 67,988 |
| full options | **130.3K** | 7.67µs | 20.10µs | 65,171 |
| with cause | **107.5K** | 9.30µs | 21.18µs | 53,743 |

### parseError

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| parse string | **8.78M** | 114ns | 233ns | 4,389,754 |
| parse plain Error | **8.10M** | 123ns | 267ns | 4,050,565 |
| parse fetch-like error | **5.18M** | 193ns | 318ns | 2,591,595 |
| parse EvlogError | **1.81M** | 553ns | 815ns | 904,225 |

### createError + parseError round-trip

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| create + parse (simple) | **140.2K** | 7.13µs | 13.37µs | 70,105 |
| create + parse (full) | **101.4K** | 9.86µs | 20.86µs | 50,691 |

### EvlogError serialization

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| toJSON() | **2.04M** | 490ns | 661ns | 1,019,683 |
| toString() | **1.03M** | 974ns | 2.07µs | 513,580 |
| JSON.stringify() | **593.8K** | 1.68µs | 2.73µs | 296,892 |

### JSON serialization (production mode)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit + JSON.stringify | **326.5K** | 3.06µs | 5.80µs | 163,648 |

### pretty print (development mode)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit + pretty print | **278.9K** | 3.59µs | 6.05µs | 139,624 |

### silent mode (no output)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit silent (event build only) | **301.3K** | 3.32µs | 5.70µs | 150,637 |

### JSON.stringify baseline

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| raw JSON.stringify (same payload) | **679.9K** | 1.47µs | 2.63µs | 339,929 |

### createLogger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no initial context | **2.10M** | 475ns | 1.16µs | 1,052,033 |
| with shallow context | **1.26M** | 791ns | 1.78µs | 632,114 |
| with nested context | **616.8K** | 1.62µs | 3.38µs | 308,408 |

### createRequestLogger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with method + path | **1.43M** | 701ns | 1.36µs | 712,880 |
| with method + path + requestId | **1.01M** | 994ns | 1.69µs | 502,777 |

### log.set()

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| shallow merge (3 fields) | **693.3K** | 1.44µs | 2.17µs | 346,638 |
| multiple sequential sets | **337.3K** | 2.96µs | 4.51µs | 168,653 |
| shallow merge (10 fields) | **279.6K** | 3.58µs | 6.19µs | 139,818 |
| merge into an existing nested key | **233.9K** | 4.27µs | 6.31µs | 116,965 |
| deep nested merge | **159.3K** | 6.28µs | 12.36µs | 79,647 |

### log.emit()

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit minimal event | **613.4K** | 1.63µs | 2.44µs | 309,027 |
| emit with context | **243.2K** | 4.11µs | 6.32µs | 121,616 |
| full lifecycle (create + set + emit) | **203.9K** | 4.90µs | 5.76µs | 101,939 |
| emit with error | **18.1K** | 55.24µs | 95.87µs | 9,052 |

### log.set() payload sizes

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| small payload (2 fields) | **365.4K** | 2.74µs | 4.10µs | 182,710 |
| medium payload (50 fields) | **54.9K** | 18.21µs | 37.52µs | 27,462 |
| large payload (200 nested fields) | **4.2K** | 239.97µs | 277.78µs | 2,084 |

### diagnostics channel

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit — channel disabled | **295.2K** | 3.39µs | 5.14µs | 147,603 |
| emit — channel enabled, no subscriber | **289.8K** | 3.45µs | 5.40µs | 144,922 |

### resolveMiddlewarePluginRunner (cached hot path)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no local plugins (returns global empty runner) | **9.16M** | 109ns | 227ns | 4,578,892 |
| 3 local plugins (cached after first call) | **7.84M** | 127ns | 260ns | 3,922,212 |
| 2 local plugins (cached after first call) | **7.65M** | 131ns | 256ns | 3,826,325 |

### createMiddlewareLogger (full per-request setup)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no plugins, no headers | **429.0K** | 2.33µs | 6.58µs | 214,518 |
| no plugins, safe headers | **421.7K** | 2.37µs | 6.12µs | 211,346 |
| 2 plugins (cached merge) | **354.2K** | 2.82µs | 6.79µs | 177,125 |

### full request lifecycle (createMiddlewareLogger → set → finish)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no plugins, no drain | **188.3K** | 5.31µs | 13.84µs | 94,155 |
| 2 plugins, sync drain | **122.0K** | 8.20µs | 19.82µs | 61,008 |

### redactEvent with default built-ins

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| request event, nothing to redact | **374.1K** | 2.67µs | 4.72µs | 187,067 |
| checkout event, nothing to redact | **110.2K** | 9.08µs | 18.91µs | 55,093 |
| checkout event with PII | **58.8K** | 17.00µs | 34.63µs | 29,417 |
| event holding a Date (structuredClone path) | **43.8K** | 22.82µs | 51.04µs | 21,916 |

### emit with redaction

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| redact: false | **135.0K** | 7.41µs | 14.81µs | 67,493 |
| redact: true | **65.4K** | 15.30µs | 31.94µs | 32,679 |

### head sampling

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with sampling rates | **186.5K** | 5.36µs | 10.36µs | 93,246 |
| no sampling configured | **149.7K** | 6.68µs | 11.19µs | 74,854 |

### tail sampling (shouldKeep)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| duration match | **12.11M** | 83ns | 136ns | 6,056,470 |
| path glob match | **11.60M** | 86ns | 112ns | 5,797,825 |
| status match | **11.59M** | 86ns | 174ns | 5,793,917 |
| no match (fast path) | **10.68M** | 94ns | 185ns | 5,340,278 |

### head + tail sampling combined

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| full emit with sampling (likely sampled out) | **1.02M** | 985ns | 2.00µs | 507,729 |
| full emit with force-keep (tail sampling hit) | **670.4K** | 1.49µs | 2.63µs | 335,210 |
