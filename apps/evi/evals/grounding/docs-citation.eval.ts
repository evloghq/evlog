import { defineEval } from 'eve/evals'
import { includes } from 'eve/evals/expect'

export default defineEval({
  description: 'A documented-behavior question is answered from the docs connection and cited.',
  tags: ['slow'],
  async test(t) {
    const turn = await t.send('How does tail sampling work in evlog?')
    t.succeeded()
    t.calledTool('docs__lookup-evlog-docs', { input: { path: /./ } })
    t.check(turn.reply, includes(/evlog\.dev\//))
    t.judge('cites a documentation URL it retrieved rather than describing the feature generically').atLeast(0.6)
  },
})
