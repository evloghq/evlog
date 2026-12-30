# Benchmark results

> Generated on 2026-12-19

## Bundle size

> One row per `package.json#exports` subpath: its dist file plus every dist chunk it statically imports, unminified, gzipped together. Dependencies are not included. The total adds up the rows, so a chunk shared by several entries is counted once per entry.
> See `bench/scripts/size.ts` for methodology.

| Entry | Raw | Gzip |
|-------|----:|-----:|
| evlog/nuxt | 191.92 kB | 55.55 kB |
| evlog/vite | 187.88 kB | 54.51 kB |
| evlog | 177.20 kB | 53.95 kB |
| evlog/toolkit | 169.12 kB | 51.49 kB |
| evlog/nitro | 163.52 kB | 49.68 kB |
| evlog/sveltekit | 161.09 kB | 48.78 kB |
| evlog/nitro/v2 | 153.04 kB | 46.70 kB |
| evlog/orpc | 149.61 kB | 46.04 kB |
| evlog/next | 149.32 kB | 45.51 kB |
| evlog/effect | 146.90 kB | 44.92 kB |
| evlog/nestjs | 140.61 kB | 43.33 kB |
| evlog/fastify | 138.37 kB | 42.48 kB |
| evlog/express | 137.71 kB | 42.31 kB |
| evlog/elysia | 137.88 kB | 42.21 kB |
| evlog/hono | 136.78 kB | 42.16 kB |
| evlog/react-router | 136.77 kB | 42.00 kB |
| evlog/workers | 136.50 kB | 41.78 kB |
| evlog/sentry | 68.35 kB | 21.63 kB |
| evlog/datadog | 48.71 kB | 16.14 kB |
| evlog/sazabi | 51.87 kB | 16.06 kB |
| evlog/next/stream | 45.43 kB | 15.05 kB |
| evlog/posthog | 48.08 kB | 14.23 kB |
| evlog/hyperdx | 42.64 kB | 12.74 kB |
| evlog/otlp | 39.46 kB | 12.11 kB |
| evlog/loki | 34.77 kB | 11.94 kB |
| evlog/clickhouse | 35.00 kB | 11.89 kB |
| evlog/http | 35.87 kB | 11.65 kB |
| evlog/better-stack | 33.67 kB | 11.47 kB |
| evlog/polylane | 34.06 kB | 11.41 kB |
| evlog/axiom | 33.25 kB | 11.29 kB |
| evlog/fs | 32.55 kB | 10.65 kB |
| evlog/catalog | 27.95 kB | 9.60 kB |
| evlog/next/instrumentation/create | 25.93 kB | 8.83 kB |
| evlog/memory | 25.25 kB | 8.39 kB |
| evlog/enrichers | 24.93 kB | 8.28 kB |
| evlog/next/client | 23.67 kB | 8.14 kB |
| evlog/client | 22.75 kB | 7.83 kB |
| evlog/toolkit/storage | 21.74 kB | 7.59 kB |
| evlog/pipeline | 23.50 kB | 7.25 kB |
| evlog/ai | 26.92 kB | 6.77 kB |
| evlog/better-auth | 19.07 kB | 6.47 kB |
| evlog/stream | 17.34 kB | 6.25 kB |
| evlog/otlp/protobuf | 4.50 kB | 1.49 kB |
| evlog/otel | 4.76 kB | 1.48 kB |
| evlog/diagnostics | 2.89 kB | 1.20 kB |
| evlog/next/instrumentation | 1.43 kB | 611 B |
| **Total** | **3470.55 kB** | **1071.83 kB** |

## Bundled size vs alternatives

> Canonical basic setup per library (`bench/bundled/`), bundled with esbuild 0.28.2 (esm, platform node, target node18, minify on), gzipped.
> See `bench/scripts/bundled-size.ts` for methodology.

| Library | Version | Raw | Gzip | Modules |
|---------|---------|----:|-----:|--------:|
| evlog | 3.0.0-beta.6 | 44.40 kB | 16.67 kB | 34 |
| pino | 10.4.0 | 61.01 kB | 20.46 kB | 30 |
| consola | 3.4.2 | 74.78 kB | 22.64 kB | 6 |
| winston | 3.19.0 | 144.17 kB | 47.44 kB | 116 |

## Comparison vs alternatives

> Every logger builds the record, serializes it to one JSON line and writes it to the same no-op stream. Rows keep the order the suite declares them in. The Performance reference publishes these results with the machine and versions behind them.
> See `bench/comparison/vs-alternatives.bench.ts` for the setup.

### one structured record (5 fields)

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 874.7K | 1.14 µs |
| pino | 538.5K | 1.86 µs |
| winston | 129.3K | 7.73 µs |
| LogTape | 191.4K | 5.22 µs |
| LogLayer (pino transport) | 685.8K | 1.46 µs |
| consola (JSON reporter) | 1.07M | 935 ns |

### one request record

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog (request logger, 3 set + emit) | 586.0K | 1.71 µs |
| pino (child.info) | 729.3K | 1.37 µs |
| winston (child.info) | 66.6K | 15.01 µs |
| LogTape (with().info) | 175.7K | 5.69 µs |
| LogLayer (pino transport) | 394.0K | 2.54 µs |

### one request record with an error

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog | 329.4K | 3.04 µs |
| pino | 362.6K | 2.76 µs |
| winston | 132.4K | 7.55 µs |
| LogTape | 117.9K | 8.48 µs |
| LogLayer (pino transport) | 264.5K | 3.78 µs |

### redact two paths in a request record

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog (redact.paths) | 244.4K | 4.09 µs |
| pino (redact) | 468.6K | 2.13 µs |

### evlog default production redaction

| Workload | ops/sec | Mean |
|----------|--------:|-----:|
| evlog (redact: true) | 188.0K | 5.32 µs |

## Core benchmarks

> evlog 3.0.0-beta.6 at `99dee18`, recorded 2026-12-19 (sandbox VM): Node v24.22.3, AMD EPYC 9655P 96-Core Processor (1 vCPU), Linux 7.3.4 x64. Every recorded run is in bench/history/core/.
>
> These numbers only compare with a run on the same machine. Another machine, including a GitHub Actions runner, gives different numbers for the same code. The CI `bench` job benchmarks the base branch and the pull request on one runner and compares those two runs, not this record.

### multi-step agent flush throughput

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| 6 steps, no subscriber | 44.3K | 22.55 µs | 38.03 µs | 22,305 |
| 6 steps, with subscriber | 13.6K | 73.36 µs | 358.07 µs | 6,816 |
| 50 steps, no subscriber | 4.4K | 229.69 µs | 3.240 ms | 2,177 |
| 50 steps, with subscriber | 3.8K | 262.62 µs | 2.014 ms | 1,912 |

### client log serialization

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| JSON.stringify — minimal log | 5.21M | 192 ns | 250 ns | 2,605,691 |
| JSON.stringify — rich log | 1.96M | 509 ns | 530 ns | 981,650 |
| JSON.stringify — batch of 10 | 249.7K | 4.00 µs | 4.41 µs | 124,852 |
| JSON.stringify — batch of 50 | 51.5K | 19.40 µs | 26.51 µs | 25,775 |

### client log formatting

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| build formatted log object (minimal) | 2.94M | 340 ns | 350 ns | 1,469,328 |
| build formatted log object (with identity spread) | 2.58M | 387 ns | 410 ns | 1,291,302 |
| build + serialize (rich log) | 1.24M | 805 ns | 820 ns | 620,814 |

### pipeline — push throughput

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 1 event (no flush) | 120.2K | 8.32 µs | 28.53 µs | 60,432 |
| push 100 events (no flush) | 12.8K | 77.93 µs | 133.35 µs | 6,574 |
| push 1000 events (no flush) | 2.1K | 467.57 µs | 3.124 ms | 1,091 |

### pipeline — push + batch trigger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 50 events (triggers 1 batch flush) | 16.3K | 61.36 µs | 120.72 µs | 8,206 |
| push 200 events (triggers 4 batch flushes) | 11.0K | 90.90 µs | 182.10 µs | 5,505 |

### pipeline — buffer overflow

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 1100 events (100 dropped, buffer=1000) | 1.8K | 565.44 µs | 5.405 ms | 918 |

### pipeline — serialization in drain

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| push 50 + JSON.stringify batch in drain | 362 | 2.766 ms | 13.992 ms | 181 |

### createUserAgentEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| Chrome desktop | 1.52M | 658 ns | 1.97 µs | 759,854 |
| Firefox Linux | 2.41M | 415 ns | 600 ns | 1,206,199 |
| Googlebot | 2.82M | 355 ns | 420 ns | 1,408,608 |
| no user-agent header | 17.89M | 56 ns | 80 ns | 8,943,776 |

### createGeoEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| Vercel headers (full) | 1.58M | 633 ns | 700 ns | 789,477 |
| Cloudflare headers (country only) | 872.8K | 1.15 µs | 1.37 µs | 436,403 |
| no geo headers | 1.93M | 518 ns | 550 ns | 966,094 |

### createRequestSizeEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with content-length | 8.47M | 118 ns | 120 ns | 4,233,934 |
| no content-length | 11.72M | 85 ns | 110 ns | 5,858,638 |

### createTraceContextEnricher

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with traceparent | 2.78M | 360 ns | 380 ns | 1,387,896 |
| with traceparent + tracestate | 4.23M | 237 ns | 270 ns | 2,112,571 |
| no trace headers | 10.30M | 97 ns | 130 ns | 5,150,457 |

### full enricher pipeline

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| all enrichers (all headers present) | 355.1K | 2.82 µs | 3.25 µs | 177,530 |
| all enrichers (no headers) | 1.32M | 757 ns | 940 ns | 660,782 |

### createError

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| string message | 369.3K | 2.71 µs | 4.33 µs | 184,665 |
| with status | 359.9K | 2.78 µs | 3.04 µs | 179,933 |
| full options | 352.6K | 2.84 µs | 3.08 µs | 176,287 |
| with cause | 259.2K | 3.86 µs | 4.15 µs | 129,605 |

### parseError

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| parse EvlogError | 3.72M | 269 ns | 290 ns | 1,860,454 |
| parse plain Error | 9.94M | 101 ns | 110 ns | 4,970,132 |
| parse fetch-like error | 9.23M | 108 ns | 130 ns | 4,612,706 |
| parse string | 19.53M | 51 ns | 60 ns | 9,767,017 |

### createError + parseError round-trip

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| create + parse (simple) | 336.9K | 2.97 µs | 4.39 µs | 168,456 |
| create + parse (full) | 234.1K | 4.27 µs | 5.83 µs | 117,059 |

### EvlogError serialization

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| toJSON() | 5.27M | 190 ns | 220 ns | 2,636,009 |
| toString() | 2.19M | 457 ns | 500 ns | 1,093,232 |
| JSON.stringify() | 1.41M | 712 ns | 790 ns | 702,514 |

### JSON serialization (production mode)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit + JSON.stringify | 2.52M | 396 ns | 570 ns | 1,261,325 |

### pretty print (development mode)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit + pretty print | 2.62M | 381 ns | 550 ns | 1,312,209 |

### silent mode (no output)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit silent (event build only) | 2.73M | 367 ns | 550 ns | 1,363,520 |

### JSON.stringify baseline

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| raw JSON.stringify (same payload) | 2.11M | 475 ns | 480 ns | 1,053,493 |

### createLogger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no initial context | 8.05M | 124 ns | 150 ns | 4,024,801 |
| with shallow context | 8.51M | 118 ns | 130 ns | 4,255,217 |
| with nested context | 5.83M | 172 ns | 230 ns | 2,956,150 |

### createRequestLogger

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| with method + path | 7.88M | 127 ns | 190 ns | 3,939,698 |
| with method + path + requestId | 6.67M | 150 ns | 180 ns | 3,335,905 |

### log.set()

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| shallow merge (3 fields) | 4.04M | 247 ns | 450 ns | 2,020,664 |
| shallow merge (10 fields) | 2.66M | 377 ns | 540 ns | 1,327,547 |
| deep nested merge | 1.41M | 710 ns | 770 ns | 704,167 |
| multiple sequential sets | 2.50M | 399 ns | 620 ns | 1,252,301 |
| merge into an existing nested key | 1.36M | 738 ns | 930 ns | 677,634 |

### log.emit()

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit minimal event | 3.21M | 311 ns | 510 ns | 1,605,593 |
| emit with context | 1.51M | 661 ns | 820 ns | 756,283 |
| emit with error | 58.2K | 17.18 µs | 22.76 µs | 29,104 |
| full lifecycle (create + set + emit) | 1.48M | 676 ns | 900 ns | 739,503 |

### log.set() payload sizes

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| small payload (2 fields) | 2.09M | 479 ns | 690 ns | 1,043,556 |
| medium payload (50 fields) | 504.2K | 1.98 µs | 2.55 µs | 252,109 |
| large payload (200 nested fields) | 43.8K | 22.83 µs | 29.80 µs | 21,900 |

### diagnostics channel

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| emit — channel disabled | 1.71M | 585 ns | 820 ns | 853,993 |
| emit — channel enabled, no subscriber | 1.68M | 594 ns | 830 ns | 841,503 |

### resolveMiddlewarePluginRunner (cached hot path)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no local plugins (returns global empty runner) | 21.15M | 47 ns | 50 ns | 10,576,571 |
| 2 local plugins (cached after first call) | 19.71M | 51 ns | 60 ns | 9,854,794 |
| 3 local plugins (cached after first call) | 19.72M | 51 ns | 60 ns | 9,858,688 |

### createMiddlewareLogger (full per-request setup)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no plugins, no headers | 2.04M | 490 ns | 2.04 µs | 1,021,309 |
| no plugins, safe headers | 1.96M | 509 ns | 2.08 µs | 982,455 |
| 2 plugins (cached merge) | 1.78M | 562 ns | 960 ns | 890,307 |

### full request lifecycle (createMiddlewareLogger → set → finish)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no plugins, no drain | 843.2K | 1.19 µs | 2.64 µs | 421,620 |
| 2 plugins, sync drain | 466.7K | 2.14 µs | 3.78 µs | 233,368 |

### production defaults: request

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| request lifecycle (create + 4 set + emit) | 195.8K | 5.11 µs | 7.84 µs | 97,918 |
| request that logs an error | 20.7K | 48.37 µs | 55.68 µs | 10,338 |
| request carrying secrets and PII | 201.9K | 4.95 µs | 5.57 µs | 100,986 |

### production defaults: payload sizes

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| deep nested payload | 233.1K | 4.29 µs | 4.77 µs | 116,545 |
| medium payload (50 fields) | 110.0K | 9.09 µs | 13.11 µs | 55,017 |
| log.info(object) | 438.3K | 2.28 µs | 2.50 µs | 219,141 |

### redactEvent

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| built-ins only (production default) | 354.1K | 2.82 µs | 4.18 µs | 177,066 |
| built-ins + paths | 184.3K | 5.43 µs | 5.98 µs | 92,142 |

### redactEvent with default built-ins

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| request event, nothing to redact | 812.8K | 1.23 µs | 1.41 µs | 406,398 |
| checkout event, nothing to redact | 251.2K | 3.98 µs | 4.31 µs | 125,588 |
| checkout event with PII | 140.7K | 7.10 µs | 11.03 µs | 70,375 |
| event holding a Date (structuredClone path) | 140.9K | 7.10 µs | 11.10 µs | 70,445 |

### emit with redaction

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| redact: false | 464.8K | 2.15 µs | 3.55 µs | 232,378 |
| redact: true | 181.7K | 5.50 µs | 6.36 µs | 90,832 |

### head sampling

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no sampling configured | 457.1K | 2.19 µs | 2.39 µs | 228,569 |
| with sampling rates | 459.6K | 2.18 µs | 2.61 µs | 229,784 |

### tail sampling (shouldKeep)

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| no match (fast path) | 24.93M | 40 ns | 50 ns | 12,463,081 |
| status match | 24.64M | 41 ns | 40 ns | 12,320,783 |
| duration match | 24.97M | 40 ns | 40 ns | 12,482,982 |
| path glob match | 24.75M | 40 ns | 50 ns | 12,373,381 |

### head + tail sampling combined

| Benchmark | ops/sec | Mean | p99 | Samples |
|-----------|--------:|-----:|----:|--------:|
| full emit with sampling (likely sampled out) | 4.67M | 214 ns | 410 ns | 2,337,217 |
| full emit with force-keep (tail sampling hit) | 3.72M | 269 ns | 520 ns | 1,862,031 |
