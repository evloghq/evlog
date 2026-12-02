import { ConnectorInstallationRequiredError, getToken } from '@vercel/connect'
import { EvlogError } from 'evlog'
import { useLogger } from 'evlog/eve'
import { executeGitHubShell } from 'eve/extensions/git/sandbox'
import { defineDynamic, defineTool } from 'eve/tools'
import { z } from 'zod'
import { eviErrors, refusal, type ToolRefusal } from '../lib/errors'
import { pullRequestHead } from '../lib/github/pull-request-head'
import { validatePushBranch } from '../lib/github/push'
import { pushSignedBranch, signedPushGitHub } from '../lib/github/signed-push'
import { homeRepository, parseRepository, type Repository, repositorySlug } from '../lib/repo'
import { isVercelEnvironment } from '../lib/sandbox-backend'
import { canAccessAdminTools } from '../lib/trust'
import { checkoutDir, REPO_DIR } from '../lib/workspace'
import { environment } from '../sandbox'

// Maintainer and schedule-app turns ship code; nothing else pushes.
export default defineDynamic((ctx) => {
  if (!canAccessAdminTools(ctx.session.auth.current)) return null
  const home = repositorySlug(homeRepository())
  return {
    git__push: defineTool({
      description: `Push a local branch to GitHub: to ${home} from ${REPO_DIR}, or to the repository named in \`repository\` from its clone at /workspace/<owner>/<repo>. The branch must already exist locally with the work committed and the checks run; main and master are refused. Each new commit is published through GitHub so that GitHub signs it, then the local branch is moved onto those commits: same files and messages, new shas. That push takes regular files only: symlinks, submodules and executable bits are refused, and so is a branch on GitHub that the local one does not build on. The one merge it takes brings in reviewed code, to bring a branch up to date or clear a conflict: the default branch, or the protected base branch of an open pull request from this branch (such as v3). It keeps both parents and uploads only the files the merge resolved. A merge of any other branch is refused. To add commits to the branch of an open pull request, including a Renovate branch or a fork, pass its number as \`pullRequest\` and push from the clone of the repository it targets; a fork is reachable only when its owner installed the GitHub App. The credential never enters the sandbox. After a successful push, open the pull request with github__createPullRequest.`,
      inputSchema: z.object({
        branch: z.string().min(1).describe('Branch name to push, e.g. fix/pipeline-flush'),
        repository: z.string().optional().describe(`owner/repo to push to; defaults to ${home}`),
        pullRequest: z.number().int().positive().optional().describe('Number of an open pull request on `repository` whose branch this updates, such as a Renovate branch or a fork. The branch is pushed where GitHub says the pull request is built from, under the name it has there; `branch` must be that name.'),
      }),
      async execute(input, toolCtx) {
        const log = useLogger(toolCtx)
        const refuse = (refused: ToolRefusal) => {
          log.set({ git: { branch: input.branch, pushed: false, reason: refused.code } })
          return refused
        }
        if (!canAccessAdminTools(toolCtx.session.auth.current)) {
          return refuse(refusal(eviErrors.TOOL_NOT_AVAILABLE({ tool: 'git__push', message: 'Only maintainer and schedule-app sessions may push.' })))
        }
        const reason = validatePushBranch(input.branch)
        if (reason) return refuse(refusal(eviErrors.GIT_PUSH_REFUSED({ message: reason })))
        let repository: Repository
        if (input.repository === undefined) {
          repository = homeRepository()
        } else {
          const parsed = parseRepository(input.repository)
          if (parsed === null) return refuse(refusal(eviErrors.INPUT_REFUSED({ message: `"${input.repository}" is not an owner/repo slug.` })))
          repository = parsed
        }
        if (!isVercelEnvironment(environment)) {
          return refuse(refusal(eviErrors.TOOL_NOT_AVAILABLE({ tool: 'git__push', message: 'git__push needs the Vercel Sandbox firewall to broker the GitHub token, and this sandbox is local Docker. Run it on a deployment.' })))
        }
        const sandbox = await toolCtx.getSandbox(environment)
        // Each token is minted for the installation on `on`'s owner, so a fork is reachable only where its owner installed the App.
        const ghOn = (on: Repository) => (command: Parameters<typeof executeGitHubShell>[0]) => executeGitHubShell({ ...command, repository: repositorySlug(on) }, signedPushGitHub(sandbox), {
          auth: toolCtx.session.auth.current,
          getConnectToken: getToken,
          getSandbox: () => toolCtx.getSandbox(environment),
          sessionId: toolCtx.session.id,
          abortSignal: toolCtx.abortSignal,
        })
        const dir = checkoutDir(repository)
        let target = repository
        try {
          if (input.pullRequest !== undefined) {
            const head = await pullRequestHead(ghOn(repository), repository, input.pullRequest, dir)
            if (head.branch !== input.branch) {
              return refuse(refusal(eviErrors.GIT_PUSH_REFUSED({ message: `${repositorySlug(repository)}#${input.pullRequest} is built from "${head.branch}", not "${input.branch}". Name the local branch after it.` })))
            }
            target = head.repository
          }
          const { sha, commits } = await pushSignedBranch(sandbox, ghOn(target), { dir, repository: target, branch: input.branch })
          log.set({ git: { branch: input.branch, pushed: true, sha, commits } })
          return { success: true as const, branch: input.branch, sha, repository: repositorySlug(target) }
        } catch (error) {
          if (error instanceof ConnectorInstallationRequiredError) {
            return refuse(refusal(eviErrors.GITHUB_NOT_INSTALLED({ owner: target.owner, repository: repositorySlug(target) })))
          }
          if (!EvlogError.isEvlogError(error) || error.code === undefined) throw error
          return refuse(refusal(error))
        }
      },
    }),
  }
})
