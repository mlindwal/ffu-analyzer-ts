import { assert, describe, it } from '@effect/vitest'
import { pageKey } from './Citations.ts'
import {
  type Milestone,
  missingKeyMilestones,
  type PageText,
  type ProjectFacts,
  type Source,
  verifyProject,
  verifySource,
  verifyTimeline,
} from './Overview.ts'

const AF = '09.1 AF Ekalunds Industriområde.pdf'
const pages: ReadonlyMap<string, PageText> = new Map([
  [pageKey('doc-af', 4), { filename: AF, text: 'AFA.4 Entreprenadform\nUtförandeentreprenad enligt AB04' }],
  [
    pageKey('doc-af', 29),
    {
      filename: AF,
      text: 'AFC.45 Färdigställandetider\nKontraktsarbetena i sin helhet ska vara färdigställda och tillgängliga för slutbesiktning\nsenast 2027-05-21.',
    },
  ],
])

const source = (page: number, quote: string, documentId = 'doc-af'): Source => ({
  documentId,
  filename: 'whatever the model wrote',
  page,
  quote,
})

const milestone = (kind: Milestone['kind'], date: string | null, quote: string, page = 29): Milestone => ({
  kind,
  label: kind,
  date,
  when: date ?? 'not dated',
  changedBy: null,
  source: source(page, quote),
})

describe('verifySource', () => {
  it('keeps a quote found on the cited page, across line breaks, case and dash styles, and takes the real filename', () => {
    assert.deepStrictEqual(verifySource(source(29, 'tillgängliga för  SLUTBESIKTNING senast 2027‑05‑21'), pages), {
      ...source(29, 'tillgängliga för  SLUTBESIKTNING senast 2027‑05‑21'),
      filename: AF,
    })
  })

  it("accepts a quote from the cited document's file name, for drawings whose text is only labels", () => {
    const map: ReadonlyMap<string, PageText> = new Map([
      [pageKey('doc-136', 1), { filename: '13.6 Upplag NV om Ekalund.pdf', text: 'NATUR1\nGATA\nLJUNGBY\nKOMMUN' }],
    ])
    assert.strictEqual(
      verifySource(source(1, 'Upplag NV om Ekalund', 'doc-136'), map)?.filename,
      '13.6 Upplag NV om Ekalund.pdf',
    )
    assert.isNull(verifySource(source(1, 'Upplag Myrebobacken', 'doc-136'), map))
  })

  it('drops a quote that is on another page, a page that was not read, an unknown document or a quote too short to check', () => {
    assert.isNull(verifySource(source(4, 'senast 2027-05-21'), pages))
    assert.isNull(verifySource(source(30, 'senast 2027-05-21'), pages))
    assert.isNull(verifySource(source(29, 'senast 2027-05-21', 'doc-x'), pages))
    assert.isNull(verifySource(source(29, 'sen'), pages))
  })
})

describe('verifyTimeline', () => {
  it('keeps verified milestones in kind order, drops the rest and blanks dates that are not ISO', () => {
    const { facts, dropped } = verifyTimeline(
      {
        milestones: [
          milestone('completion', '2027-05-21', 'senast 2027-05-21'),
          milestone('start', '2025-08', 'invented sentence about the start'),
          milestone('finalInspection', 'maj 2027', 'tillgängliga för slutbesiktning'),
        ],
      },
      pages,
    )
    assert.strictEqual(dropped, 1)
    assert.deepStrictEqual(
      facts.milestones.map((m) => [m.kind, m.date]),
      [
        ['completion', '2027-05-21'],
        ['finalInspection', null],
      ],
    )
    assert.deepStrictEqual(missingKeyMilestones(facts.milestones), ['bidDeadline', 'start', 'warranty'])
  })
})

describe('verifyProject', () => {
  it('clears an unverifiable value instead of keeping an invented one', () => {
    const facts: ProjectFacts = {
      projectName: null,
      description: null,
      client: { value: 'Ljungby kommun', source: source(4, 'Ljungby kommun är beställare') },
      contractForm: { value: 'Utförandeentreprenad (AB 04)', source: source(4, 'Utförandeentreprenad enligt AB04') },
      paymentForm: null,
      sites: [
        { name: 'Myrebobacken', role: 'deposit', description: 'Upplag', source: source(1, 'Myrebobacken', 'doc-x') },
      ],
    }
    const { facts: kept, dropped } = verifyProject(facts, pages)
    assert.strictEqual(dropped, 2)
    assert.isNull(kept.client)
    assert.strictEqual(kept.contractForm?.source.filename, AF)
    assert.lengthOf(kept.sites, 0)
  })
})
