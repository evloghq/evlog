import { defineMcpClientConnection } from 'eve/connections'
import { adminOnlyAppConnection } from '../lib/connect'

/**
 * The writes Evi's workflows need, plus the reads those workflows depend on:
 * `RetrieveEntities` turns a search or list row into detail, including an
 * issue's comments, and `DescribeEntityTypes` names the fields the reads
 * accept. One list, maintained here: a `linear__` tool joins it in the same PR
 * that names it in a skill, an instruction, or this connection's description,
 * so the allowlist never carries more than the described surface. Deletes and
 * structural writes (projects, releases, milestones) stay excluded.
 *
 * Linear renames these without notice, and a name it no longer serves is
 * dropped silently: when none match, the connection reports "has no tools".
 * `agent/schedules/connection-check.ts` posts the missing names daily.
 */
const ALLOWED_TOOLS: string[] = [
  // Reads
  'DescribeEntityTypes',
  'ListIssueLabels',
  'ListIssues',
  'RetrieveEntities',
  'SearchEntities',
  // Writes
  'CreateDocument',
  'CreateInitiative',
  'CreateInitiativeUpdate',
  'CreateIssue',
  'CreateProjectUpdate',
  'EditComment',
  'PostComment',
  'UpdateDocument',
  'UpdateInitiative',
  'UpdateIssue',
]

/**
 * Linear's hosted MCP. The bearer token comes from the Linear channel's
 * app-actor connector (`linear/evi`), so Linear attributes the content Evi
 * creates to Evi, the app user, not to the user who authorized the MCP's OAuth
 * connector. Linear accepts the token directly in the Authorization header.
 */
export default defineMcpClientConnection({
  url: 'https://mcp.linear.app/mcp',
  description: 'The evlog Linear workspace (admin only): the authority on what is planned, in progress, or decided. The evlog team has the key EVL. Find issues and documents with SearchEntities, enumerate issues with ListIssues and labels with ListIssueLabels, and read one in full, comments included, with RetrieveEntities; DescribeEntityTypes lists the fields these reads accept. Write via CreateIssue and UpdateIssue, PostComment and EditComment, CreateDocument and UpdateDocument, CreateInitiative and UpdateInitiative, and CreateProjectUpdate or CreateInitiativeUpdate (a status update with a health signal). Documents are the home for recurring reports like weekly digests, where formatting beats a chat message. Deletes and structural writes for projects, releases, and milestones stay excluded.',
  tools: { allow: ALLOWED_TOOLS },
  auth: adminOnlyAppConnection('linear/evi'),
})