export const examples = {
  core: {
    name: 'Wide events', to: '/learn/wide-events',
    useCase: 'Find a missing support ticket',
    answer: 'Log the order ID on each request. See why the parcel stopped moving and why support never got the ticket.',
    evidence: ['Order  ord_8812', 'Held at depot', 'POST /api/tickets  403'],
  },
  ai: {
    name: 'AI tracing', to: '/use-cases/ai-sdk/overview',
    useCase: 'Check what the assistant did',
    answer: 'Compare the reply with the tool calls. The assistant promised a ticket after the tool failed.',
    evidence: ['POST /api/assistant  200', 'trackOrder   182ms  OK', 'openTicket    47ms  failed'],
  },
  audit: {
    name: 'Audit logs', to: '/use-cases/audit/overview',
    useCase: 'See who changed a role',
    answer: 'Use the bot ID from the denied request to find the admin who changed its role and the reason they gave.',
    evidence: ['member.role  bot_7', 'editor → viewer', 'Changed by Theo Martin'],
  },
  drains: {
    name: 'Drains', to: '/extend/drain-pipeline',
    useCase: 'Route errors to Sentry',
    answer: 'Choose which logs go to each service. Send only errors to Sentry and keep a full copy locally.',
    evidence: ['Axiom        all events', 'Sentry       errors', '.evlog/logs  all events'],
  },
  agent: {
    name: 'Coding agents', to: '/cli/logs',
    useCase: 'Count denied ticket requests',
    answer: 'Your coding agent can filter local events by workspace and bot ID to count denied requests.',
    evidence: ['evlog logs', '403 in Acme    19', 'From bot_7     17'],
  },
  signals: {
    name: 'Signals', to: '/use-cases/signals/overview',
    useCase: 'Flag misleading replies',
    answer: 'Ask a model to flag replies that claim success after a tool failed, even if the chat returned 200.',
    evidence: ['POST /api/assistant  200', 'openTicket failed', 'silent-failure  true'],
  },
  sampling: {
    name: 'Sampling', to: '/learn/sampling',
    useCase: 'Cut log volume',
    answer: 'Log a fraction of successful requests while keeping every error and slow response.',
    evidence: ['Healthy requests    10%', 'Errors             100%', '1 second or more   100%'],
  },
  pr: {
    name: 'Pull requests', to: '/cli/ci',
    useCase: 'Check a pull request for missing logs',
    answer: 'Have evlog check each pull request for routes that need logging, like a role change with no audit trail.',
    evidence: ['evlog map', 'auth.roles.bulk  20/100', 'Missing log.audit()'],
  },
  onboard: {
    name: 'Agent setup', to: '/cli/init',
    useCase: 'Teach your agent to log',
    answer: 'Install evlog and give your coding agent instructions for logging requests and explaining errors.',
    evidence: ['npx evlog init', 'Rules    AGENTS.md', 'Logs     .evlog/logs'],
  },
}
