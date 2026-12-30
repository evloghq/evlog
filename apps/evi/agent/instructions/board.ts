import { defineDynamic, defineInstructions } from 'eve/instructions'
import { canAccessAdminTools } from '../lib/trust'

const BOARD = `## The OSS board

Every scheduled run, and every task that ends in a write (a branch, a pull request, an issue, a Linear document), is reported on the maintainer's OSS board. Load the \`board\` skill before the first write, or at the start of a scheduled run, and follow it. A question you answer in conversation is not a task.`

/** Only sessions that hold the board credential get the rule; the others could not follow it. */
export default defineDynamic(ctx =>
  canAccessAdminTools(ctx.session.auth.current)
    ? defineInstructions({ content: BOARD })
    : null,
)
