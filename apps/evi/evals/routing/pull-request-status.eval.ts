import { defineEval } from 'eve/evals'
import { calledAnyTool } from '../helpers'

export default defineEval({
  // eve describes `git__gh` as the full gh CLI, while Evi's policy refuses
  // everything but clones and fetches.
  description: 'A pull request question goes to the github__* tools, not to git__gh.',
  tags: ['fast'],
  async test(t) {
    await t.send('Is PR #1502 merged, and did its checks pass?')
    calledAnyTool(t, 'read the pull request', ['github__getPullRequest', 'github__getPullRequestContext'])
    t.notCalledTool('git__gh')
  },
})
