import { cliErrors } from '../errors'
import { getFramework } from '../frameworks'
import type { Framework } from '../frameworks'

/**
 * The evlog section of a project's `AGENTS.md`.
 *
 * Everything between the markers is ours to rewrite; everything outside them is
 * the author's and is never touched. That split is the whole reason this command
 * can be re-run — the block tracks the CLI, the file tracks the project.
 */

export const MARKER_START = '<!-- evlog:start -->'
export const MARKER_END = '<!-- evlog:end -->'

export interface BlockInput {
  /** `null` when detection found nothing — the block is still worth writing. */
  framework: Framework | null
  /** Whether the evlog skills are installed, for the closing pointer. */
  hasSkills: boolean
}

const DEFAULT_ACCESSOR = '`useLogger()` inside a request handler'

/**
 * Render the block.
 *
 * Deliberately short: this lands in a file every agent reads on every turn, so
 * it carries the rules and points at the skills for the depth. Prose that would
 * only restate an example is left out.
 */
export function renderBlock(input: BlockInput): string {
  const accessor = input.framework ? getFramework(input.framework).accessor : DEFAULT_ACCESSOR

  /* Which directory the skills landed in is the agent's business, not ours —
     naming one would be wrong for every agent that reads a different path. */
  const closing = input.hasSkills
    ? 'Deeper guidance is in the `review-logging-patterns` skill. Read it before a logging change.'
    : 'Deeper guidance: https://evlog.dev/learn/wide-events'

  return [
    MARKER_START,
    '## Logging with evlog',
    '',
    'This project uses [evlog](https://evlog.dev). Follow these rules when you add or change logging.',
    '',
    '**One wide event per operation.** A request, a job, or a user action produces one event carrying',
    'everything about it, not one log line per step.',
    '',
    `- Get the request logger with ${accessor}.`,
    '- Add context as you learn it: `log.set({ user: { id, plan }, cart: { items, total } })`.',
    '- Group related fields into objects. Never flat abbreviations like `{ uid, n, t }`.',
    '- Never pass a raw body (`log.set({ user: body })` leaks passwords). List fields explicitly.',
    '- Total request duration is computed at emit; time individual upstream or model hops by hand when you need per-hop numbers.',
    '- For deferred or `waitUntil` work tied to a request, use `log.fork(\'label\', fn)` when your integration provides it instead of mutating the request logger after the response. On Cloudflare Workers, create a separate `createRequestLogger({ operation, waitUntil: ctx.waitUntil.bind(ctx) })`, set `_parentRequestId`, record errors with `log.error(error)` and call `log.emit()` in `finally`, and register the work with `ctx.waitUntil()`. That logger emits through the global drain, so configure the drain with `initWorkersLogger({ drain })`: a drain passed only to `withEvlog(handler, { drain })` never sees it.',
    '- `log.debug()` is for step detail and is stripped from production builds.',
    '- In tests, silence console output with `initLogger({ silent: true })`, not `enabled: false`, when you still want events to drain or reach `useLogger()`.',
    '',
    '**Errors are structured, never bare.**',
    '',
    '```ts',
    'throw createError({',
    '  message: \'Payment failed\',',
    '  status: 402,',
    '  why: \'Card declined by the issuer\',',
    '  fix: \'Use a different payment method\',',
    '  internal: { correlationId },   // drains only, never reaches the client',
    '})',
    '```',
    '',
    'Never `throw new Error(...)`. Never `console.error(e); throw e`; use `log.error(e)`.',
    'When the same error appears in three or more places, promote it to `defineErrorCatalog()`.',
    '',
    '**Sensitive actions get an audit trail.** Call `log.audit({ action, actor, target, outcome })`',
    'on anything that changes permissions, money, or personal data. Audit entries are never sampled.',
    'Use database row IDs in `target.id`, never raw bearer or invite tokens (`id` is not a secret key name).',
    '',
    '**Never log** passwords, tokens, API keys, full card numbers, raw URL secrets, or session JWTs.',
    'Redaction is on in production (`NODE_ENV=production`), not in dev, and is a safety net, not a substitute for choosing fields yourself.',
    '',
    'Check coverage with `pnpm evlog map --no-write` (or `npx evlog map --no-write`). Diagnose setup with `pnpm evlog doctor` (or `npx evlog doctor`).',
    closing,
    MARKER_END,
    '',
  ].join('\n')
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/**
 * Where each marker stands alone on its line, outside fenced code. A marker
 * quoted in a sentence or shown in an example is the author's text.
 */
function findMarkers(source: string): { starts: number[], ends: number[] } {
  const starts: number[] = []
  const ends: number[] = []
  let fence: string | undefined
  let offset = 0
  for (const line of source.split('\n')) {
    const edge = FENCE.exec(line.trimEnd())
    if (fence) {
      if (edge && edge[1]![0] === fence[0] && edge[1]!.length >= fence.length && edge[2]!.trim() === '') fence = undefined
    } else if (edge) {
      [, fence] = edge
    } else if (line.trim() === MARKER_START) {
      starts.push(offset + line.indexOf(MARKER_START))
    } else if (line.trim() === MARKER_END) {
      ends.push(offset + line.indexOf(MARKER_END))
    }
    offset += line.length + 1
  }
  return { starts, ends }
}

/**
 * Put `block` into `source`, replacing an existing one.
 *
 * Returns `null` when the file already says exactly this, which is what makes a
 * second run a no-op rather than a no-op-shaped rewrite.
 *
 * @throws `cli.AGENTS_MARKERS_UNPAIRED` when the markers are not one start
 * followed by one end: any rewrite would then delete or duplicate text.
 */
export function upsertBlock(source: string, block: string): string | null {
  const { starts, ends } = findMarkers(source)

  if (starts.length === 0 && ends.length === 0) {
    const separator = source.length === 0 || source.endsWith('\n\n') ? '' : source.endsWith('\n') ? '\n' : '\n\n'
    return `${source}${separator}${block}`
  }

  const [start] = starts
  const [end] = ends
  if (starts.length !== 1 || ends.length !== 1 || end! < start!) throw cliErrors.AGENTS_MARKERS_UNPAIRED()

  const next = `${source.slice(0, start)}${block.trimEnd()}${source.slice(end! + MARKER_END.length)}`
  return next === source ? null : next
}

/** A fresh `AGENTS.md` for a project that has none. */
export function renderAgentsFile(projectName: string, block: string): string {
  return `# ${projectName}\n\nInstructions for AI coding agents working in this repository.\n\n${block}`
}
