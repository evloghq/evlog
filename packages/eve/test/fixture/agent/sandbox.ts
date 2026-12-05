import { defineSandbox } from 'eve/sandbox'
import { DockerSandbox } from 'eve/sandbox/docker'

// Pinned: the tests set VERCEL=1 to exercise the logs tool's Vercel source,
// and the default sandbox would then open a Vercel Sandbox with a fake token.
export const environment = DockerSandbox.environment()

export default defineSandbox(() => environment.open())
