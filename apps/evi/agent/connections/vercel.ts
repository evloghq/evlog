import { defineMcpClientConnection } from 'eve/connections'
import { adminOnlyAppConnection } from '../lib/connect'

const { VERCEL_TEAM_ID, EVI_VERCEL_DOCS_PROJECT_ID } = process.env

// Vercel refuses project-scoped routes (`mcp.vercel.com/<team>/<project>`):
// the team and project travel as tool arguments instead.
const VERCEL_MCP_URL = 'https://mcp.vercel.com'

const ALLOWED_TOOLS: string[] = [
  'search_vercel_documentation',
  'count_pageviews',
  'aggregate_pageviews',
  'count_events',
  'aggregate_events',
  'create_observability_query',
  'list_teams',
  'list_projects',
  'get_project',
  'list_deployments',
  'get_deployment',
  'list_deployment_events',
  'get_runtime_logs',
  'get_runtime_errors',
  'list_agent_run_projects',
  'list_agent_runs',
  'get_agent_run',
]

// get_agent_run_trace is deliberately absent: run-level metadata only, never
// conversation content (see AGENTS.md, What reaches PostHog). Purchase and
// deploy tools are absent: the connection is read-only.

// The description must stay non-empty at build time, when the ids are absent;
// they are only interpolated here, never gated on.
const TEAM_ID = VERCEL_TEAM_ID ?? 'the teamId from VERCEL_TEAM_ID'
const DOCS_PROJECT_ID = EVI_VERCEL_DOCS_PROJECT_ID
  ?? `the projectId from EVI_VERCEL_DOCS_PROJECT_ID`

const VERCEL_MCP_INSTRUCTIONS = [
  '**Vercel MCP connection (vercel__*, admin only): read-only, use judiciously.**',
  '',
  `- Scoped to the evlog team (${ TEAM_ID }). The connection covers several evlog projects, so pass \`teamId\` and the project id whenever the tool takes them; find ids with \`list_teams\` and \`list_projects\`.`,
  '- Discover exact schemas with `eve__search` for `vercel__`, then call each tool with `eve__tool({ name: \'vercel__<tool>\', input })`.',
  '',
  '**Self-diagnosis (deployments and builds):**',
  '- `list_deployments` per project filtered by `state` and `sha`, `get_deployment` for one deployment, `list_deployment_events` for the build output of a failed deploy: pass the deployment id as `idOrUrl`, `builds: 1`, `direction: \'backward\'` and `limit: 100` to get the last lines first. The line marked `error` often only says the command exited with 1; the cause is usually in the unmarked lines printed just before it. Read the logs before proposing a fix.',
  '- `get_runtime_errors` first, then `get_runtime_logs` for runtime behavior; follow those tools\' schemas for explicit ids.',
  '',
  '**Traffic:**',
  `- Browser traffic: call \`count_pageviews\` for totals and \`aggregate_pageviews\` for grouped rows. Pass \`projectId='${ DOCS_PROJECT_ID }'\` and \`teamId='${ TEAM_ID }'\`; do not pass \`slug\`. Custom events use \`count_events\` and \`aggregate_events\`. \`filter\` is OData, e.g. \`requestPath eq '/docs'\`. Web Analytics is browser-oriented and must not be used to estimate curl, MCP, or raw Markdown traffic.`,
  `- Agent-facing HTTP usage (includes CDN/static requests Web Analytics misses): call \`create_observability_query\` with \`requestBody={ metric: 'vercel.request.count', aggregation: 'sum', startTime, endTime, scope: { type: 'project', ownerId: '${ TEAM_ID }', projectIds: ['<project id>'] } }\` and \`teamId='${ TEAM_ID }'\`. Use the docs site project ${ DOCS_PROJECT_ID } unless asked for another.`,
  '- Recipes: MCP transport `request_path eq \'/mcp\' and environment eq \'production\'`. Raw content `endswith(request_path, \'.md\')`. Negotiated Markdown `contains(http_accept, \'text/markdown\')`. Discovery/intake paths: `/llms.txt`, `/llms-full.txt`, `/sitemap.md`, `/.well-known/mcp/server-card.json`. Useful groupings: `client_user_agent`, `bot_category`, `bot_name`, `request_path`, `request_method`, `http_status`, `content_type`.',
  '- Tool-call concurrency limits are not a total-query budget: send subsequent read-only calls until every required metric is collected.',
  '- If a response says `truncated: true` or reports `truncation.omittedArrayItems`, only the returned timeseries was shortened. Use the ungrouped `summary` for the complete total; do not call that a traffic/data gap.',
  '- Be precise: `vercel.request.count` counts HTTP requests, not logical tool calls or unique agents. A `.md` path or a `curl/*` user agent alone does not prove AI usage. Treat explicit `Accept: text/markdown`, known AI bot categories, and POST `/mcp` as the stronger signals.',
  '',
  `- Evi's own Agent Runs use the same teamId but a DIFFERENT projectId, the eve service, not the app. Call \`list_agent_run_projects\` first and use that id on \`list_agent_runs\` / \`get_agent_run\`. Still NOT tokens/cost: use \`ai_gateway__*\` for that. Never fetch traces (\`get_agent_run_trace\` is not allowlisted).`,
  '- `search_vercel_documentation` needs no ids: general Vercel platform docs search.',
  '',
  '**Writes:** this connection is read-only. The one write surface is the `set_vercel_env` tool, which upserts a single non-secret environment variable on one project and is policy-gated (allowlisted agent-config keys on writable projects run on their own; anything else raises an Approve card; secret-shaped keys are refused outright). When a Vercel write is needed, call `set_vercel_env` and wait for the approval, instead of explaining CLI commands or asking the user to paste values.',
].join(String.fromCharCode(10))

export default defineMcpClientConnection({
  url: VERCEL_MCP_URL,
  description: VERCEL_MCP_INSTRUCTIONS,
  tools: { allow: ALLOWED_TOOLS },
  auth: adminOnlyAppConnection('vercel/evlog'),
})
