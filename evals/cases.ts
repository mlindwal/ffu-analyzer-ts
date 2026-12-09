export interface ExpectedSource {
  readonly file: string
  readonly pages: ReadonlyArray<number>
}

export interface EvalCase {
  readonly id: string
  readonly question: string
  readonly sources: ReadonlyArray<ExpectedSource>
  readonly facts: ReadonlyArray<RegExp>
}

const AF = '09.1 AF'

export const ABSTAIN =
  /(framgår inte|hittar (inte|ingen)|finns (inte|ingen)|inte (anges|nämns|angivet|specificera)|saknas)/i

export const cases: ReadonlyArray<EvalCase> = [
  {
    id: 'contract-form',
    question: 'Vilken entreprenadform och ersättningsform gäller?',
    sources: [{ file: AF, pages: [4] }],
    facts: [/utförandeentreprenad/i, /mängd/i, /index/i],
  },
  {
    id: 'turnover',
    question: 'Vilket krav på omsättning ställs på anbudsgivaren?',
    sources: [{ file: AF, pages: [11] }],
    facts: [/250/],
  },
  {
    id: 'credit-rating',
    question: 'Vilken kreditvärdighet krävs av anbudsgivaren?',
    sources: [{ file: AF, pages: [11] }],
    facts: [/creditsafe/i, /\b60\b/, /\b40\b/],
  },
  {
    id: 'completion-date',
    question: 'När ska entreprenaden vara färdigställd?',
    sources: [{ file: AF, pages: [29] }],
    facts: [/2027-05-21|21 maj 2027/],
  },
  {
    id: 'warranty',
    question: 'Hur lång är garantitiden?',
    sources: [{ file: AF, pages: [29] }],
    facts: [/fem år|5 år/i],
  },
  {
    id: 'delay-penalty',
    question: 'Hur stort är vitet vid försening?',
    sources: [{ file: AF, pages: [30] }],
    facts: [/1\s?%|1 procent/i, /vecka/i],
  },
  {
    id: 'employment-requirement',
    question: 'Hur många personer ska anställas enligt sysselsättningskravet, och på vilken omfattning?',
    sources: [{ file: '13.7 Sysselsättningskrav', pages: [1] }],
    facts: [/\b(1|en|ett)\b.{0,20}(person|tjänst)/i, /heltid/i],
  },
  {
    id: 'groundwater',
    question: 'På vilket djup ligger grundvattenytan enligt den geotekniska undersökningen?',
    sources: [{ file: '13.3 PM Geoteknik', pages: [8] }],
    facts: [/0,5\s*(–|-|till|och)\s*2,5/],
  },
  {
    id: 'change-memo-2',
    question: 'Vad ändrades genom KFU 2?',
    sources: [{ file: 'KFU 2', pages: [1] }],
    facts: [/avsteg mer/i],
  },
  {
    id: 'unanswerable',
    question: 'Vilken fasadfärg ska kontorsbyggnaden i området ha?',
    sources: [],
    facts: [ABSTAIN],
  },
]
