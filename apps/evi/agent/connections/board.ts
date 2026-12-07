import { defineMcpClientConnection } from 'eve/connections'
import { adminGatedAuth } from '../lib/connect'
import { eviErrors } from '../lib/errors'

/**
 * Task claims and reports only. Repository, rule and harness management stay
 * with the maintainer, and `manage_tasks` is described as queue-only.
 */
const ALLOWED_TOOLS: string[] = [
  'board_digest',
  'list_tasks',
  'start_task',
  'log_work',
  'finish_task',
  'manage_tasks',
]

const OSS_BOARD_INSTRUCTIONS = [
  '**OSS board connection (board__*, admin only; find the tools with one `eve__search` for `board__`): the maintainer\'s task board, shared with his other agents (Grok Bot, Amp, Claude Code).**',
  '',
  '- `start_task` with `repo` (owner/repo), `harness: \'evi\'`, a short `title` and a one-paragraph `brief` creates and claims a task; pass `taskId` instead to claim a queued one. It returns `taskId`, `token` and `epoch`, which `log_work` and `finish_task` need, and a `fleetContext`: follow its `pinnedRules`, and stop to report when `collisionWarnings` or `activeSiblingTasks` cover the same work.',
  '- `log_work` records a milestone on your task: a PR opened (pass `prUrl`), a blocker.',
  '- `finish_task` closes it with `outcome` (`done`, `failed`, `abandoned`, `handed_off`), a `summary`, and the `prUrl` when there is one. A run that found nothing finishes as `abandoned` with one line saying why.',
  '- `list_tasks` with `state: \'ready\'` lists queued tasks other agents left for you; `board_digest` shows what is active, waiting for approval, or ready to merge across repos.',
  '- `manage_tasks` with `action: \'queue\'` hands a finding that needs a decision or prose to the maintainer or another agent. Search `list_tasks` first. Never cancel, reopen or unblock a task you did not create.',
].join(String.fromCharCode(10))

export default defineMcpClientConnection({
  url: 'https://board.hugorcd.com/mcp',
  description: OSS_BOARD_INSTRUCTIONS,
  tools: { allow: ALLOWED_TOOLS },
  auth: adminGatedAuth(() => ({
    getToken: () => {
      const token = process.env.OSS_BOARD_TOKEN
      return token ? Promise.resolve({ token }) : Promise.reject(eviErrors.OSS_BOARD_NOT_CONFIGURED())
    },
  })),
})
