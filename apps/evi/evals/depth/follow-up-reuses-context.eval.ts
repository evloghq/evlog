import { defineEval } from 'eve/evals'

export default defineEval({
  // "Expand from what you already have." Escalating from the docs to the source
  // on a follow-up is legitimate — the page may genuinely not cover the
  // internals. Re-discovering the connection or searching the docs again is not:
  // that is the same retrieval paid for twice, on every follow-up of every
  // conversation. Reading another page by path stays allowed.
  description: 'A follow-up builds on retrieved material instead of restarting retrieval.',
  tags: ['slow'],
  async test(t) {
    const first = await t.send('How does tail sampling work in evlog?')
    first.calledTool('docs__lookup-evlog-docs', { input: { path: /./ } })

    const followUp = await first.session.send('Give me more detail on how the decision is made.')
    followUp.notCalledTool('eve__search')
    followUp.calledTool('docs__lookup-evlog-docs', { input: { query: /./ }, count: 0 })

    t.succeeded()
    t.judge('adds detail about the sampling decision rather than restating the previous answer', { on: followUp.reply })
      .atLeast(0.6)
  },
})
