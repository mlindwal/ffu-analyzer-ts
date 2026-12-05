/** Pure scoring of eval answers (see cases.ts). Tested in score.test.ts. */
import type { EvalCase } from './cases.ts'

export interface CitedPage {
  readonly filename: string
  readonly page: number
}

export interface Answer {
  readonly text: string
  readonly citations: ReadonlyArray<CitedPage>
}

export interface Score {
  readonly id: string
  /** Some citation is in an expected file (always true for a question without expected sources). */
  readonly fileHit: boolean
  /** Some citation is an expected file and page. */
  readonly pageHit: boolean
  /** Share of fact patterns found in the answer, 0–1. */
  readonly factRecall: number
  readonly missingFacts: ReadonlyArray<string>
  readonly citations: number
  readonly pass: boolean
}

/** Filenames may arrive decomposed (macOS); compare composed forms. */
const contains = (filename: string, part: string) => filename.normalize('NFC').includes(part.normalize('NFC'))

export const scoreAnswer = (testCase: EvalCase, answer: Answer): Score => {
  const inFile = (c: CitedPage) => testCase.sources.some((s) => contains(c.filename, s.file))
  const onPage = (c: CitedPage) =>
    testCase.sources.some((s) => contains(c.filename, s.file) && s.pages.includes(c.page))
  // A question without expected sources is judged by its facts alone (e.g. an honest "not in the
  // documents"); citing what the documents do say around it is fine.
  const abstaining = testCase.sources.length === 0
  const fileHit = abstaining || answer.citations.some(inFile)
  const pageHit = abstaining || answer.citations.some(onPage)
  const missingFacts = testCase.facts.filter((fact) => !fact.test(answer.text)).map((fact) => fact.source)
  const factRecall = testCase.facts.length === 0 ? 1 : 1 - missingFacts.length / testCase.facts.length
  return {
    id: testCase.id,
    fileHit,
    pageHit,
    factRecall,
    missingFacts,
    citations: answer.citations.length,
    pass: pageHit && missingFacts.length === 0,
  }
}

export interface Summary {
  readonly cases: number
  readonly passed: number
  readonly pageHitRate: number
  readonly fileHitRate: number
  readonly meanFactRecall: number
}

export const summarize = (scores: ReadonlyArray<Score>): Summary => {
  const share = (f: (s: Score) => number) =>
    scores.length === 0 ? 0 : scores.reduce((sum, s) => sum + f(s), 0) / scores.length
  return {
    cases: scores.length,
    passed: scores.filter((s) => s.pass).length,
    pageHitRate: share((s) => Number(s.pageHit)),
    fileHitRate: share((s) => Number(s.fileHit)),
    meanFactRecall: share((s) => s.factRecall),
  }
}
