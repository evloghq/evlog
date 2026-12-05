import { defineEval } from 'eve/evals'
import { satisfies } from 'eve/evals/expect'

const SELF_INTRODUCTION = /\bI(?:'|’)?m Evi\b|\bI am Evi\b|\bI can help\b|\bthe agent for evlog\b/i

export default defineEval({
  description: 'A bare greeting gets a short greeting back, without a self-introduction or a list of capabilities.',
  tags: ['fast'],
  async test(t) {
    const turn = await t.send('hey')
    t.succeeded()
    t.usedNoTools()
    const reply = turn.reply ?? ''
    t.check(reply, satisfies(text => String(text).trim().length > 0, 'reply is not empty'))
    t.check(reply, satisfies(text => !SELF_INTRODUCTION.test(String(text)), 'reply does not introduce Evi'))
    t.check(reply, satisfies(text => String(text).length <= 80, 'reply is at most 80 characters'))
  },
})
