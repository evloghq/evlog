import type { SessionAuthContext } from 'eve/context'
import { environment } from './environment'
import { MCP_PRINCIPAL } from './maintainer-auth'

/**
 * The maintainer's identity on each channel, read from the environment so the
 * public repo carries no personal identifiers. A missing variable removes that
 * channel from the trusted set, so its writes fall back to asking.
 */
export const { MAINTAINER_PHONE, MAINTAINER_GITHUB_ID } = process.env
/**
 * The one Slack workspace the connector is installed in. Private, and only
 * the maintainer can install or invite there, so every full member is trusted;
 * `channels/slack.ts` turns away its guests and Slack Connect users.
 */
export const { EVI_SLACK_TEAM_ID } = process.env
/** The GitHub login escalated issues are assigned to. Unset, escalation labels the issue and the assignment fails. */
export const ESCALATION_GITHUB_LOGIN = process.env.ESCALATION_GITHUB_LOGIN?.toLowerCase()

/**
 * Exported for person memory, which keys these principals to one document.
 * The Slack entry adds no trust (every full member already has it); it only
 * merges the maintainer's Slack identity into that document.
 */
export const MAINTAINER_PRINCIPALS: ReadonlySet<string> = new Set(
  [
    MAINTAINER_GITHUB_ID && `github:${MAINTAINER_GITHUB_ID}`,
    EVI_SLACK_TEAM_ID && process.env.MAINTAINER_SLACK_ID && `slack:${EVI_SLACK_TEAM_ID}:${process.env.MAINTAINER_SLACK_ID}`,
    process.env.MAINTAINER_LINEAR_ID && `linear:${process.env.MAINTAINER_LINEAR_ID}`,
    MAINTAINER_PHONE && `imessage:${MAINTAINER_PHONE}`,
    // The MCP and web channels only mint this principal after verifying the
    // maintainer bearer token, so configuring the token is what admits them.
    process.env.EVI_MAINTAINER_TOKEN && MCP_PRINCIPAL,
  ].filter((principal): principal is string => Boolean(principal)),
)

function decodeJwtClaims(token: string): Record<string, unknown> | null {
  const [, payload] = token.split('.')
  if (payload === undefined) return null
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * A local `eve dev` session counts as the maintainer only when the process
 * also holds a Vercel OIDC token for this project's team: the repo is public,
 * but that token only lands in `.env.local` through `vercel env pull` under
 * an authorized Vercel login. Claims are decoded, not signature-verified, and
 * expiry is ignored on purpose: possession is the signal, not freshness.
 * Deployments and eval runs never resolve to `local`.
 */
function isTrustedLocalDev(): boolean {
  if (environment() !== 'local') return false
  const token = process.env.VERCEL_OIDC_TOKEN
  if (!token) return false
  const claims = decodeJwtClaims(token)
  if (claims === null) return false
  const team = process.env.VERCEL_TEAM_ID
  return team === undefined || claims.owner_id === team
}

/** eve mints `slack:<team>:<member>` for humans and `slack:<team>:bot:<id>` for bots. */
function isWorkspaceMember(auth: SessionAuthContext): boolean {
  return EVI_SLACK_TEAM_ID !== undefined
    && auth.authenticator === 'slack-webhook'
    && auth.principalType === 'user'
    && auth.principalId.startsWith(`slack:${EVI_SLACK_TEAM_ID}:`)
}

/** Stamped by `schedules/tasks.ts` on the runs of a schedule someone created from Slack. */
export const SCHEDULED_TASK_ATTRIBUTE = 'evi_scheduled_task'

/**
 * A run of a schedule someone created from Slack: it carries its creator's
 * identity, but nobody is present to see what it reads or does, so it reads
 * and reports and never counts as the maintainer.
 */
export function isScheduledTask(auth: SessionAuthContext | null): boolean {
  return auth?.attributes[SCHEDULED_TASK_ATTRIBUTE] === 'true'
}

export function isMaintainer(auth: SessionAuthContext | null): boolean {
  if (isScheduledTask(auth)) return false
  if (isTrustedLocalDev()) return true
  if (auth === null) return false
  return MAINTAINER_PRINCIPALS.has(auth.principalId) || isWorkspaceMember(auth)
}

/**
 * The constructed principal for unattended GitHub turns (first responder on
 * new issues). Projected actors always carry a numeric `github:<id>`, so this
 * fixed login cannot collide with a real one.
 */
export const AUTONOMOUS_GITHUB_PRINCIPAL = 'github:evlogai'

/** Unattended turns: comment-only, never trusted, nothing may park on a card. */
export function isAutonomous(auth: SessionAuthContext | null): boolean {
  return auth !== null && auth.principalId === AUTONOMOUS_GITHUB_PRINCIPAL
}

/**
 * Sessions allowed to reach the admin observability tools (Vercel MCP, AI
 * Gateway spend): maintainers, plus app-principal sessions such as schedules,
 * which carry no user identity. The weekly self-review runs from a schedule.
 */
export function canAccessAdminTools(auth: SessionAuthContext | null): boolean {
  return isMaintainer(auth) || isScheduleAppAuth(auth)
}

/**
 * The app principal eve stamps on schedule-dispatched turns (eve
 * `channel/schedule-auth`). Schedule turns may push feature branches so the
 * upstream-sync run can deliver its PRs; they are never a user identity and
 * can never touch main.
 */
export function isScheduleAppAuth(auth: SessionAuthContext | null): boolean {
  return auth !== null
    && auth.authenticator === 'app'
    && auth.principalId === 'eve:app'
    && auth.principalType === 'runtime'
}
