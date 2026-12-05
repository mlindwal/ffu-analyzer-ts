import { assert, describe, it } from '@effect/vitest'
import { type DocumentSummary, groupDocuments } from './Document.ts'
import { latestRevisions, parseFilename } from './FfuDocument.ts'

// Real filenames from the Ekalund FFU, in upload order.
const filenames = [
  '13.7 Sysselsättningskrav.pdf',
  '6.3 Avsteg MER Anläggning 23.pdf',
  'KFU 2 Ändrings PM 2025-05-21.pdf',
  '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf',
  'Eka 3-3 3-6 Dispens odlingsröse.pdf',
  '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf',
  '09.1 AF Ekalunds Industriområde.pdf',
  'KFU 1 Ändrings PM 2025-05-13.pdf',
  '13.10 Vägled. Verksamhet vid markförlagd kabel i transmissionsnätet.pdf',
]

const summaries: Array<DocumentSummary> = (() => {
  const refs = filenames.map(parseFilename)
  const latest = new Set(latestRevisions(refs).map((r) => r.filename))
  return refs.map((ref, i) => ({ ...ref, id: `doc-${i + 1}`, pageCount: 1, isLatest: latest.has(ref.filename) }))
})()

describe('groupDocuments', () => {
  it('puts change memos first, sections by numeric code, other files last', () => {
    assert.deepStrictEqual(
      groupDocuments(summaries).map((g) => g.label),
      [
        'Ändrings-PM',
        '6.3 Avsteg MER Anläggning 23',
        '09.1 AF Ekalunds Industriområde',
        '10.1 Ej prissatt mängdbeskrivning Mark och VA',
        '13.7 Sysselsättningskrav',
        '13.10 Vägled. Verksamhet vid markförlagd kabel i transmissionsnätet',
        'Övrigt',
      ],
    )
  })

  it('lists the latest revision first within a section', () => {
    const section = groupDocuments(summaries).find((g) => g.key === 'section-10.1')
    assert.deepStrictEqual(
      section?.documents.map((d) => [d.filename, d.isLatest]),
      [
        ['10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', true],
        ['10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf', false],
      ],
    )
  })

  it('orders change memos by number and keeps every document exactly once', () => {
    const groups = groupDocuments(summaries)
    assert.deepStrictEqual(
      groups[0]?.documents.map((d) => d.code),
      ['KFU 1', 'KFU 2'],
    )
    assert.strictEqual(groups.flatMap((g) => g.documents).length, summaries.length)
  })
})
