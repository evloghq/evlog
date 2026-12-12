export const examples = {
  core: {
    name: 'Wide events', to: '/learn/wide-events',
    useCase: 'Debug a failed payment',
    answer: 'evlog puts the customer, cart and payment error in one log entry for each checkout request.',
    evidence: ['POST /api/checkout  402', 'usr_c7ee  ·  3 items', 'Card declined by issuer'],
  },
  sampling: {
    name: 'Sampling', to: '/learn/sampling',
    useCase: 'Cut log volume',
    answer: 'Log a fraction of successful requests while keeping every error and slow response.',
    evidence: ['Healthy requests    10%', 'Errors             100%', '1 second or more   100%'],
  },
  drains: {
    name: 'Drains', to: '/extend/drain-pipeline',
    useCase: 'Route errors to Sentry',
    answer: 'Choose which logs go to each service. Send only errors to Sentry and keep a full copy locally.',
    evidence: ['Axiom        all events', 'Sentry       errors', '.evlog/logs  all events'],
  },
  agent: {
    name: 'Coding agents', to: '/cli/logs',
    useCase: 'Find slow checkouts',
    answer: 'Your coding agent can search local logs for slow requests and find what they have in common.',
    evidence: ['evlog logs slow', 'Slow checkouts   2,914', 'Tax cache misses 2,914'],
  },
  signals: {
    name: 'Signals', to: '/use-cases/signals/overview',
    useCase: 'Catch failures behind a 200 OK',
    answer: 'Ask an AI model to flag checkouts that never created an order, even if the server reported success.',
    evidence: ['POST /api/checkout  200', 'Payment pending', 'No order created'],
  },
  ai: {
    name: 'AI tracing', to: '/use-cases/ai-sdk/overview',
    useCase: 'Trace AI tool calls',
    answer: 'See which tools your assistant called, how long each took and whether it worked.',
    evidence: ['POST /api/assistant', 'lookupOrder   182ms  OK', 'refundOrder   4.81s  failed'],
  },
  audit: {
    name: 'Audit logs', to: '/use-cases/audit/overview',
    useCase: 'Audit refunds',
    answer: 'Record who issued each refund, which order they changed and the reason they gave.',
    evidence: ['order.refund     €129', 'Order    ord_8812', 'Issued by Theo Martin'],
  },
  pr: {
    name: 'Pull requests', to: '/cli/ci',
    useCase: 'Check log coverage in CI',
    answer: 'Have evlog check each pull request for routes that need logging, like a refund with no audit trail.',
    evidence: ['evlog map', 'refund-partial   20/100', 'Missing log.audit()'],
  },
  onboard: {
    name: 'Agent setup', to: '/cli/init',
    useCase: 'Teach your agent to log',
    answer: 'Install evlog and give your coding agent instructions for logging requests and explaining errors.',
    evidence: ['npx evlog init', 'Rules    AGENTS.md', 'Logs     .evlog/logs'],
  },
}
