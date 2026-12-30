import { describe, expect, it } from 'vitest'
import { faqQuestions } from '../app/utils/docs-faq'

describe('faqQuestions', () => {
  it('reads every accordion item as a question with a plain-text answer', () => {
    const nodes = [
      ['h2', { id: 'faq' }, 'FAQ'],
      [
        'accordion',
        { type: 'single' },
        [
          'accordion-item',
          { label: 'Does Pino support TypeScript?' },
          ['p', {}, 'Yes. Pino ', ['code', {}, '10'], ' ships  first-party\ntypes. See ', ['a', { href: '#types' }, 'Using Pino'], '.'],
          ['p', {}, 'No ', ['strong', {}, '@types/pino'], ' needed.'],
        ],
        ['accordion-item', { label: 'Can I keep Pino?' }, ['p', {}, 'Yes.']],
      ],
    ]

    expect(faqQuestions(nodes)).toEqual([
      { question: 'Does Pino support TypeScript?', answer: 'Yes. Pino 10 ships first-party types. See Using Pino. No @types/pino needed.' },
      { question: 'Can I keep Pino?', answer: 'Yes.' },
    ])
  })

  it('skips items without a label or an answer, and pages without accordions', () => {
    expect(faqQuestions([
      [
        'accordion',
        {},
        ['accordion-item', {}, ['p', {}, 'Orphan answer']],
        ['accordion-item', { label: 'Empty?' }, ['p', {}, '  ']],
      ],
    ])).toEqual([])
    expect(faqQuestions([['h2', {}, 'FAQ'], ['p', {}, '**Is evlog a drop-in replacement?**']])).toEqual([])
    expect(faqQuestions(undefined)).toEqual([])
  })
})
