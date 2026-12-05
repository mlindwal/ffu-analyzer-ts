import { assert, describe, it } from '@effect/vitest'
import { ABSTAIN, type EvalCase } from './cases.ts'
import { scoreAnswer, summarize } from './score.ts'

const warranty: EvalCase = {
  id: 'warranty',
  question: 'Hur lång är garantitiden?',
  sources: [{ file: '09.1 AF', pages: [29] }],
  facts: [/fem år|5 år/i],
}
const af = (page: number) => ({ filename: '09.1 AF Ekalunds Industriområde.pdf', page })

describe('scoreAnswer', () => {
  it('passes a correct answer that cites the right page', () => {
    const score = scoreAnswer(warranty, { text: 'Garantitiden är fem år [1].', citations: [af(29)] })
    assert.deepInclude(score, { fileHit: true, pageHit: true, factRecall: 1, pass: true })
  })

  it('fails the right fact from the wrong page, and the right page without the fact', () => {
    assert.deepInclude(scoreAnswer(warranty, { text: 'Fem år [1].', citations: [af(30)] }), {
      fileHit: true,
      pageHit: false,
      pass: false,
    })
    assert.deepInclude(scoreAnswer(warranty, { text: 'Två år [1].', citations: [af(29)] }), {
      factRecall: 0,
      missingFacts: ['fem år|5 år'],
      pass: false,
    })
  })

  it('passes an honest "not in the documents" for an unanswerable question, with or without context', () => {
    const unanswerable: EvalCase = { id: 'u', question: 'Fasadfärg?', sources: [], facts: [ABSTAIN] }
    assert.isTrue(scoreAnswer(unanswerable, { text: 'Det framgår inte av underlaget.', citations: [] }).pass)
    assert.isTrue(
      scoreAnswer(unanswerable, { text: 'Jag hittar ingen kulör; stationen har fibercement [1].', citations: [af(7)] })
        .pass,
    )
    assert.isFalse(scoreAnswer(unanswerable, { text: 'Fasaden ska vara röd [1].', citations: [af(3)] }).pass)
  })

  it('matches decomposed (macOS) filenames', () => {
    const employment: EvalCase = {
      id: 'e',
      question: '?',
      sources: [{ file: '13.7 Sysselsättningskrav', pages: [1] }],
      facts: [],
    }
    const cited = { filename: '13.7 Sysselsättningskrav.pdf'.normalize('NFD'), page: 1 }
    assert.isTrue(scoreAnswer(employment, { text: '', citations: [cited] }).pageHit)
  })
})

describe('summarize', () => {
  it('averages over cases', () => {
    const pass = scoreAnswer(warranty, { text: 'Fem år [1].', citations: [af(29)] })
    const fail = scoreAnswer(warranty, { text: 'Okänt.', citations: [] })
    assert.deepStrictEqual(summarize([pass, fail]), {
      cases: 2,
      passed: 1,
      pageHitRate: 0.5,
      fileHitRate: 0.5,
      meanFactRecall: 0.5,
    })
  })
})
