// Median µs per JSON record on an M4 Pro, from the comparison suite in /reference/performance.
function benchmark(work: string, node24: Record<string, number>, node26: Record<string, number>) {
  const runs = [
    { node: '24.22', times: node24 },
    { node: '26.7', times: node26 },
  ].map(({ node, times }) => ({ node, entries: Object.entries(times).sort((a, b) => a[1] - b[1]) }))
  return { work, runs, max: Math.max(...Object.values(node24), ...Object.values(node26)) }
}

export const benchmarks = [
  benchmark('Request',
    { evlog: 1.22, Pino: 1.02, LogLayer: 1.80, LogTape: 4.09, Winston: 5.18 },
    { evlog: 0.98, Pino: 0.84, LogLayer: 1.71, LogTape: 4.57, Winston: 5.64 }),
  benchmark('Five fields',
    { evlog: 0.67, Pino: 0.59, Consola: 0.57, LogLayer: 0.98, LogTape: 3.14, Winston: 2.84 },
    { evlog: 0.57, Pino: 0.62, LogLayer: 1.03, LogTape: 3.31, Winston: 3.20 }),
  benchmark('With an error',
    { evlog: 1.99, Pino: 1.80, LogLayer: 2.61, LogTape: 5.71, Winston: 4.65 },
    { evlog: 1.21, Pino: 2.25, LogLayer: 3.21, LogTape: 6.13, Winston: 4.64 }),
]
