export const loginCalls = [
  { name: 'useLogger', rule: 'wide-event', weight: 40, code: 'const log = useLogger(event)' },
  { name: 'log.set', rule: 'context', weight: 15, code: 'log.set({ user: { id } })' },
  {
    name: 'log.audit',
    rule: 'audit',
    weight: 25,
    code: `log.audit({
  action: 'auth.login',
  actor: { type: 'user', id },
})`,
  },
] as const

type Call = typeof loginCalls[number]['name']

export function loginExample(enabled: Record<Call, boolean>) {
  const start = `export default defineEventHandler(async (event) => {
  const { id } = await signIn(event)`
  const end = `  return { id }
})`
  const included = loginCalls.filter(call => enabled[call.name])
  const losses = loginCalls.filter(call => !enabled[call.name]).map(call => call.weight)
  return {
    start,
    end,
    source: [start, ...included.map(call => call.code.replace(/^/gm, '  ')), end].join('\n'),
    losses,
    score: losses.reduce((score, weight) => score - weight, 100),
  }
}

export function auditFindings(billing: boolean, profile: boolean) {
  return [
    { route: 'billing', finding: billing ? undefined : 'audit', score: billing ? 100 : 75 },
    { route: 'profile', finding: billing && !profile ? 'audit-coverage' : undefined, score: 100 },
  ] as const
}

export function reviewExample(changes: { login: boolean, checkout: boolean, reports: boolean }, minimum: number) {
  const login = changes.login ? 100 : 75
  const checkout = changes.checkout ? 75 : 100
  const reports = changes.reports ? 45 : 0
  const weight = changes.reports ? 5 : 4
  const score = Math.round((login * 2 + checkout * 2 + reports) / weight)
  const meetsFloor = score >= minimum
  // Only checkout can lose a passing check in this two-route baseline.
  const regressed = changes.checkout
  return { login, checkout, reports, weight, score, meetsFloor, regressed, exit: meetsFloor && !regressed ? 0 : 1 }
}
