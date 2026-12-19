export function formatHz(hz: number): string {
  if (hz >= 1_000_000) return `${(hz / 1_000_000).toFixed(2)}M`
  if (hz >= 1_000) return `${(hz / 1_000).toFixed(1)}K`
  return hz.toFixed(0)
}

export function formatNs(ms: number): string {
  const ns = ms * 1_000_000
  if (ns < 1000) return `${ns.toFixed(0)} ns`
  if (ns < 1_000_000) return `${(ns / 1000).toFixed(2)} µs`
  return `${ms.toFixed(3)} ms`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(2)} kB`
}

/** Locale-independent, so generated files do not change with the machine that writes them. */
export function formatCount(count: number): string {
  return String(count).replace(/\B(?=(\d{3})+$)/g, ',')
}
