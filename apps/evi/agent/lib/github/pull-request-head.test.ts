import { describe, expect, it } from 'vitest'
import { pullRequestHead } from './pull-request-head'
import type { GitHubCommand } from './signed-push'

const BASE = { owner: 'evloghq', repo: 'evlog' }

function github(stdout: string, exitCode = 0): { gh: GitHubCommand, commands: string[] } {
  const commands: string[] = []
  const gh: GitHubCommand = ({ command }) => {
    commands.push(command)
    return Promise.resolve({ exitCode, stdout, stderr: exitCode === 0 ? '' : 'HTTP 404', truncated: false })
  }
  return { gh, commands }
}

describe('pullRequestHead', () => {
  it('reads the fork and branch a pull request is built from, on the base repository', async () => {
    const { gh, commands } = github('open someone/evlog-fork fix/flush\n')
    await expect(pullRequestHead(gh, BASE, 42, '/workspace/repo')).resolves.toEqual({ repository: { owner: 'someone', repo: 'evlog-fork' }, branch: 'fix/flush' })
    expect(commands[0]).toContain('repos/evloghq/evlog/pulls/42')
  })

  it('returns the base repository for an in-repo branch', async () => {
    const { gh } = github('open evloghq/evlog renovate/lock-file-maintenance')
    await expect(pullRequestHead(gh, BASE, 1226, '/workspace/repo')).resolves.toEqual({ repository: BASE, branch: 'renovate/lock-file-maintenance' })
  })

  it.each([
    ['a closed pull request', 'closed evloghq/evlog fix/flush', 'closed'],
    ['a deleted fork', 'open  fix/flush', 'no longer exists'],
    ['a branch name git__push would not accept', 'open someone/evlog ../main', 'not a branch name'],
  ])('refuses %s', async (_, stdout, reason) => {
    const { gh } = github(stdout)
    await expect(pullRequestHead(gh, BASE, 7, '/workspace/repo')).rejects.toThrow(reason)
  })

  it('fails when GitHub cannot read the pull request', async () => {
    const { gh } = github('', 1)
    const error = await pullRequestHead(gh, BASE, 7, '/workspace/repo').catch((e: unknown) => e)
    expect(error).toMatchObject({ message: 'Reading evloghq/evlog#7 from GitHub failed.', internal: { output: 'HTTP 404' } })
    expect(JSON.stringify(error)).not.toContain('HTTP 404')
  })
})
