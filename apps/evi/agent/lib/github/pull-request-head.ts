import { eviErrors } from '../errors'
import { parseRepository, type Repository, repositorySlug } from '../repo'
import { runOutput } from '../workspace'
import { isValidRefName } from './push'
import type { GitHubCommand } from './signed-push'

/** A branch on GitHub: the head of a pull request, in the base repository or a fork of it. */
export interface PullRequestHead {
  readonly repository: Repository
  readonly branch: string
}

/**
 * Reads from GitHub where the head branch of pull request `number` on
 * `repository` lives. The model never names a fork itself: the pull request
 * is the only authority on which repository and branch it is built from.
 */
export async function pullRequestHead(gh: GitHubCommand, repository: Repository, number: number, workingDirectory: string): Promise<PullRequestHead> {
  const slug = repositorySlug(repository)
  const result = await gh({
    command: `gh api repos/${slug}/pulls/${number} --jq '[.state, .head.repo.full_name // "", .head.ref] | join(" ")'`,
    description: `Read where the branch of ${slug}#${number} lives`,
    workingDirectory,
  })
  if (result.exitCode !== 0) {
    throw eviErrors.GIT_COMMAND_FAILED({ command: 'gh api', exitCode: result.exitCode, message: `Reading ${slug}#${number} from GitHub failed.`, internal: { output: runOutput(result) } })
  }
  const [state = '', headSlug = '', branch = ''] = result.stdout.trim().split(' ')
  if (state !== 'open') {
    throw eviErrors.GIT_PUSH_REFUSED({ message: `${slug}#${number} is ${state || 'unreadable'}, and only the branch of an open pull request can be pushed through it.` })
  }
  const head = parseRepository(headSlug)
  if (head === null) {
    throw eviErrors.GIT_PUSH_REFUSED({ message: `The repository ${slug}#${number} was opened from no longer exists, so its branch cannot be pushed.` })
  }
  if (!isValidRefName(branch)) {
    throw eviErrors.GIT_PUSH_REFUSED({ message: `${slug}#${number} is built from "${branch}", which is not a branch name git__push accepts.` })
  }
  return { repository: head, branch }
}
