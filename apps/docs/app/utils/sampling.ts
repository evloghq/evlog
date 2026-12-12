import { isLevelEnabled } from 'evlog'

export const sampleRates = { info: 10, warn: 50, debug: 0, error: 100 }

// The example's 500 always matches the status rule if it gets past the floor.
export function floorDecision(call: 'none' | 'warn' | 'error', minLevel: 'info' | 'warn') {
  const level = call === 'none' ? 'info' : call
  return { level, kept: isLevelEnabled(level, minLevel) }
}

function sampleDraw(draw: number, rate: number) {
  const point = draw * 100
  return { draw, kept: point < rate, minimum: Math.floor(point) + 1 }
}

export function sampleBatch(draws: number[], rate: number) {
  return draws.map(draw => sampleDraw(draw, rate))
}

export function samplingOption(rates: typeof sampleRates) {
  const values = Object.entries(rates).map(([level, rate]) => `${level}: ${rate}`)
  return `sampling: { rates: { ${values.join(', ')} } },`
}

export const tailDefaults = { info: sampleRates.info, status: true, duration: 1000, path: true }

// A request uses its fixed draw only if it reaches the rate check.
const requests = [
  { method: 'POST', path: '/api/users', status: 200, duration: 45, draw: 0.42 },
  { method: 'POST', path: '/api/users', status: 500, duration: 45, draw: 0.68 },
  { method: 'GET', path: '/api/products', status: 200, duration: 2300, draw: 0.25 },
  { method: 'POST', path: '/api/payments/charge', status: 200, duration: 234, draw: 0.50 },
  { method: 'POST', path: '/api/checkout', status: 200, duration: 120, draw: 0.08 },
  { method: 'GET', path: '/api/health', status: 200, duration: 12, draw: 0.82 },
]

function firstMatch(request: typeof requests[number], settings: typeof tailDefaults): 'status' | 'duration' | 'path' | undefined {
  if (settings.status && request.status >= 400) return 'status'
  if (settings.duration && request.duration >= settings.duration) return 'duration'
  if (settings.path && request.path.startsWith('/api/payments/')) return 'path'
}

export function tailDecisions(settings: typeof tailDefaults) {
  return requests.map((request) => {
    const rule = firstMatch(request, settings)
    const { kept, minimum } = sampleDraw(request.draw, settings.info)
    return { ...request, rule, minimum, kept: Boolean(rule) || kept }
  })
}

export function tailOption({ info, status, duration, path }: typeof tailDefaults) {
  const keep = []
  if (status) keep.push('{ status: 400 }')
  if (duration) keep.push(`{ duration: ${duration} }`)
  if (path) keep.push('{ path: \'/api/payments/**\' }')
  const rules = keep.length ? `\n  keep: [${keep.join(', ')}],` : ''
  return `sampling: {\n  rates: { info: ${info} },${rules}\n},`
}
