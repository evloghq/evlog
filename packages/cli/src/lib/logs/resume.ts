/**
 * The flags a resumed `evlog logs --follow` may carry, with how many values
 * each takes. The Rex trust rule lists the same ones, so a follow is reported
 * only when the terminal would run it again as typed.
 */
export const RESUMED_FLAGS: Record<string, 0 | 1> = {
  '--follow': 0,
  '-f': 0,
  '--no-header': 0,
  '--cwd': 1,
  '--dir': 1,
  '--url': 1,
  '--level': 1,
  '--path': 1,
  '--status': 1,
  '--where': 1,
  '--limit': 1,
}

/**
 * The command that brings a follow back after a restart, as typed, since Rex
 * refuses a report whose flags differ from the launch. `undefined` when an
 * argument is outside {@link RESUMED_FLAGS}: a view or request id, or a window
 * relative to when it ran, such as `--since 15m`.
 */
export function followResumeArgv(entry: string, rawArgs: string[]): string[] | undefined {
  for (let index = 0; index < rawArgs.length; index++) {
    const arg = rawArgs[index]!
    const flag = arg.split('=', 1)[0]!
    if (!Object.hasOwn(RESUMED_FLAGS, flag)) return undefined
    if (RESUMED_FLAGS[flag] === 1 && !arg.includes('=')) index++
  }
  return [entry, 'logs', ...rawArgs]
}
