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
| evlog | 1.83M | 548 ns |
| pino | 1.09M | 918 ns |
| winston | 1.20M | 830 ns |
| consola | 2.79M | 358 ns |

### structured log (5 fields)

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 1.64M | 610 ns |
| pino | 716.1K | 1.40 µs |
| winston | 431.6K | 2.32 µs |
| consola | 1.71M | 585 ns |

### deep nested log

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 1.55M | 643 ns |
| pino | 464.9K | 2.15 µs |
| winston | 164.0K | 6.10 µs |
| consola | 1.01M | 989 ns |

### child / scoped logger

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog (createLogger + set + emit) | 1.70M | 587 ns |
| pino (child.info) | 845.0K | 1.18 µs |
| winston (child.info) | 430.0K | 2.33 µs |
| consola (withTag.info) | 280.4K | 3.57 µs |

### wide event lifecycle (evlog-native pattern)

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog — accumulate + emit (1 event) | 1.58M | 634 ns |
| pino — 4 separate log calls | 205.8K | 4.86 µs |
| winston — 4 separate log calls | 111.9K | 8.94 µs |

### burst — 100 sequential logs

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 17.8K | 56.26 µs |
| pino | 10.3K | 97.47 µs |
| winston | 7.5K | 133.88 µs |
| consola | 39.4K | 25.38 µs |

### logger creation cost

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog — createLogger() | 16.85M | 59 ns |
| pino — pino.child() | 7.50M | 133 ns |
| winston — winston.child() | 5.38M | 186 ns |
| consola — consola.withTag() | 310.3K | 3.22 µs |

## Core benchmarks

> Recorded 2026-12-19 at `8a0de3e` (sandbox VM): Node v24.22.3, AMD EPYC 9655P 96-Core Processor (1 vCPU), Linux 7.3.4 x64. See /reference/benchmarks/core on evlog.dev for every recorded run.
>
> These numbers only compare with a run on the same machine. Another machine, including a GitHub Actions runner, gives different numbers for the same code. The CI `bench` job benchmarks the base branch and the pull request on one runner and compares those two runs, not this baseline.

### multi-step agent flush throughput

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| 6 steps, with subscriber | **11.7K** | 85.82 µs | 869.98 µs | 5,826 |
| 6 steps, no subscriber | **6.7K** | 149.77 µs | 1.638 ms | 3,342 |
| 50 steps, no subscriber | **5.8K** | 172.54 µs | 1.373 ms | 2,898 |
| 50 steps, with subscriber | **3.6K** | 277.03 µs | 3.421 ms | 1,805 |

### client log serialization

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| JSON.stringify — minimal log | **5.14M** | 195 ns | 220 ns | 2,567,541 |
| JSON.stringify — rich log | **1.89M** | 530 ns | 560 ns | 943,601 |
| JSON.stringify — batch of 10 | **251.5K** | 3.98 µs | 7.21 µs | 125,737 |
| JSON.stringify — batch of 50 | **50.7K** | 19.73 µs | 25.21 µs | 25,343 |

### client log formatting

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| build formatted log object (minimal) | **2.95M** | 339 ns | 350 ns | 1,476,711 |
| build formatted log object (with identity spread) | **2.49M** | 402 ns | 430 ns | 1,243,337 |
| build + serialize (rich log) | **1.23M** | 814 ns | 850 ns | 614,521 |

### pipeline — push throughput

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 1 event (no flush) | **116.6K** | 8.58 µs | 20.23 µs | 58,286 |
| push 100 events (no flush) | **12.3K** | 81.09 µs | 2.463 ms | 6,199 |
| push 1000 events (no flush) | **2.1K** | 474.01 µs | 3.159 ms | 1,117 |

### pipeline — push + batch trigger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 200 events (triggers 4 batch flushes) | **4.0K** | 247.61 µs | 7.128 ms | 2,023 |
| push 50 events (triggers 1 batch flush) | **1.5K** | 652.73 µs | 7.802 ms | 771 |

### pipeline — buffer overflow

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 1100 events (100 dropped, buffer=1000) | **582** | 1.717 ms | 29.453 ms | 293 |

### pipeline — serialization in drain

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 50 + JSON.stringify batch in drain | **5.6K** | 177.56 µs | 6.974 ms | 2,816 |

### createUserAgentEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no user-agent header | **17.80M** | 56 ns | 80 ns | 8,899,984 |
| Googlebot | **2.92M** | 342 ns | 400 ns | 1,460,220 |
| Firefox Linux | **2.42M** | 413 ns | 570 ns | 1,211,658 |
| Chrome desktop | **1.52M** | 659 ns | 1.20 µs | 758,985 |

### createGeoEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no geo headers | **1.92M** | 521 ns | 620 ns | 959,747 |
| Vercel headers (full) | **1.54M** | 649 ns | 830 ns | 770,700 |
| Cloudflare headers (country only) | **846.8K** | 1.18 µs | 1.70 µs | 423,398 |

### createRequestSizeEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no content-length | **11.50M** | 87 ns | 150 ns | 5,750,995 |
| with content-length | **8.88M** | 113 ns | 140 ns | 4,441,084 |

### createTraceContextEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no trace headers | **10.32M** | 97 ns | 190 ns | 5,158,330 |
| with traceparent + tracestate | **4.26M** | 235 ns | 320 ns | 2,130,339 |
| with traceparent | **2.67M** | 374 ns | 410 ns | 1,336,165 |

### full enricher pipeline

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| all enrichers (no headers) | **1.33M** | 749 ns | 1.15 µs | 667,496 |
| all enrichers (all headers present) | **352.0K** | 2.84 µs | 4.43 µs | 176,003 |

### createError

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| string message | **361.4K** | 2.77 µs | 4.23 µs | 180,717 |
| with status | **352.6K** | 2.84 µs | 4.35 µs | 176,285 |
| full options | **351.7K** | 2.84 µs | 4.27 µs | 175,834 |
| with cause | **263.5K** | 3.79 µs | 4.16 µs | 131,775 |

### parseError

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| parse string | **19.50M** | 51 ns | 60 ns | 9,750,749 |
| parse plain Error | **9.95M** | 101 ns | 150 ns | 4,973,472 |
| parse fetch-like error | **8.02M** | 125 ns | 140 ns | 4,011,336 |
| parse EvlogError | **4.66M** | 215 ns | 260 ns | 2,327,552 |

### createError + parseError round-trip

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| create + parse (simple) | **340.7K** | 2.93 µs | 3.61 µs | 170,369 |
| create + parse (full) | **237.4K** | 4.21 µs | 5.38 µs | 118,676 |

### EvlogError serialization

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| toJSON() | **6.20M** | 161 ns | 190 ns | 3,098,219 |
| toString() | **2.27M** | 441 ns | 470 ns | 1,133,708 |
| JSON.stringify() | **1.50M** | 665 ns | 680 ns | 752,224 |

### JSON serialization (production mode)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit + JSON.stringify | **2.21M** | 453 ns | 710 ns | 1,104,560 |

### pretty print (development mode)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit + pretty print | **2.26M** | 442 ns | 660 ns | 1,129,992 |

### silent mode (no output)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit silent (event build only) | **2.32M** | 430 ns | 630 ns | 1,162,231 |

### JSON.stringify baseline

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| raw JSON.stringify (same payload) | **1.98M** | 506 ns | 490 ns | 988,882 |

### createLogger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with shallow context | **8.51M** | 117 ns | 140 ns | 4,256,448 |
| no initial context | **8.50M** | 118 ns | 160 ns | 4,250,713 |
| with nested context | **5.15M** | 194 ns | 250 ns | 2,574,063 |

### createRequestLogger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with method + path | **7.95M** | 126 ns | 190 ns | 3,977,394 |
| with method + path + requestId | **5.90M** | 169 ns | 200 ns | 2,952,421 |

### log.set()

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| shallow merge (3 fields) | **2.07M** | 482 ns | 670 ns | 1,036,660 |
| multiple sequential sets | **1.30M** | 772 ns | 1.06 µs | 647,513 |
| deep nested merge | **1.18M** | 846 ns | 1.12 µs | 591,136 |
| shallow merge (10 fields) | **951.6K** | 1.05 µs | 1.29 µs | 475,786 |
| merge into an existing nested key | **887.0K** | 1.13 µs | 1.33 µs | 443,515 |

### log.emit()

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit minimal event | **2.80M** | 357 ns | 590 ns | 1,399,815 |
| emit with context | **1.18M** | 849 ns | 1.23 µs | 588,633 |
| full lifecycle (create + set + emit) | **1.03M** | 972 ns | 1.54 µs | 514,549 |
| emit with error | **55.6K** | 17.97 µs | 23.80 µs | 27,824 |

### log.set() payload sizes

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| small payload (2 fields) | **1.48M** | 675 ns | 870 ns | 741,232 |
| medium payload (50 fields) | **188.3K** | 5.31 µs | 8.46 µs | 94,165 |
| large payload (200 nested fields) | **28.0K** | 35.65 µs | 42.00 µs | 14,024 |

### diagnostics channel

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit — channel disabled | **1.36M** | 737 ns | 900 ns | 678,753 |
| emit — channel enabled, no subscriber | **1.35M** | 743 ns | 900 ns | 672,882 |

### resolveMiddlewarePluginRunner (cached hot path)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no local plugins (returns global empty runner) | **20.48M** | 49 ns | 50 ns | 10,239,214 |
| 2 local plugins (cached after first call) | **18.78M** | 53 ns | 60 ns | 9,391,248 |
| 3 local plugins (cached after first call) | **18.78M** | 53 ns | 60 ns | 9,388,774 |

### createMiddlewareLogger (full per-request setup)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| 2 plugins (cached merge) | **1.66M** | 603 ns | 1.60 µs | 829,293 |
| no plugins, safe headers | **1.63M** | 614 ns | 1.61 µs | 814,550 |
| no plugins, no headers | **1.61M** | 623 ns | 1.47 µs | 802,844 |

### full request lifecycle (createMiddlewareLogger → set → finish)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no plugins, no drain | **731.6K** | 1.37 µs | 2.45 µs | 365,814 |
| 2 plugins, sync drain | **424.6K** | 2.36 µs | 3.77 µs | 213,393 |

### redactEvent with default built-ins

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| request event, nothing to redact | **723.4K** | 1.38 µs | 1.90 µs | 361,677 |
| checkout event, nothing to redact | **197.4K** | 5.07 µs | 5.55 µs | 98,717 |
| checkout event with PII | **122.1K** | 8.19 µs | 11.64 µs | 61,054 |
| event holding a Date (structuredClone path) | **109.8K** | 9.11 µs | 13.27 µs | 54,889 |

### emit with redaction

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| redact: false | **462.6K** | 2.16 µs | 2.99 µs | 231,295 |
| redact: true | **188.6K** | 5.30 µs | 6.19 µs | 94,276 |

### head sampling

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with sampling rates | **473.4K** | 2.11 µs | 3.61 µs | 236,679 |
| no sampling configured | **444.0K** | 2.25 µs | 3.66 µs | 221,994 |

### tail sampling (shouldKeep)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no match (fast path) | **24.68M** | 41 ns | 40 ns | 12,342,443 |
| status match | **24.68M** | 41 ns | 40 ns | 12,339,661 |
| path glob match | **24.53M** | 41 ns | 40 ns | 12,262,874 |
| duration match | **24.35M** | 41 ns | 40 ns | 12,175,933 |

### head + tail sampling combined

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| full emit with sampling (likely sampled out) | **4.50M** | 222 ns | 440 ns | 2,248,093 |
| full emit with force-keep (tail sampling hit) | **2.66M** | 377 ns | 600 ns | 1,327,568 |
