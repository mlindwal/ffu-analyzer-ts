import { assert, describe, it } from '@effect/vitest'
import { type DocumentSummary, groupDocuments } from './Document.ts'
import { latestRevisions, parseFilename } from './FfuDocument.ts'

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

const titles = [
  { number: 6, title: 'Särskilda mät- och ersättningsregler' },
  { number: 9, title: 'Administrativa föreskrifter, AF' },
  { number: 10, title: 'Ej prissatt mängdförteckning' },
  { number: 13, title: 'Övriga handlingar' },
]

describe('groupDocuments', () => {
  it('heads each group with its number and the title the AF gives it, between change memos and other files', () => {
    assert.deepStrictEqual(
      groupDocuments(summaries, titles).map((g) => g.label),
      [
        'Ändrings-PM',
        '06 – Särskilda mät- och ersättningsregler',
        '09 – Administrativa föreskrifter, AF',
        '10 – Ej prissatt mängdförteckning',
        '13 – Övriga handlingar',
        'Övrigt',
      ],
    )
  })

  it('names each document by the rest of its code, in numeric order', () => {
    const groups = groupDocuments(summaries, titles)
    assert.deepStrictEqual(
      groups.find((g) => g.key === 'group-13')?.entries.map((e) => e.name),
      ['7. Sysselsättningskrav', '10. Vägled. Verksamhet vid markförlagd kabel i transmissionsnätet'],
    )
    assert.deepStrictEqual(
      groups.find((g) => g.key === 'group-9')?.entries.map((e) => e.name),
      ['1. AF Ekalunds Industriområde'],
    )
  })

  it('keeps the revisions of one document together, the latest first', () => {
    const [entry] = groupDocuments(summaries, titles).find((g) => g.key === 'group-10')?.entries ?? []
    assert.deepStrictEqual(
      [entry?.name, entry?.revisions.map((d) => [d.filename, d.isLatest])],
      [
        '1. Ej prissatt mängdbeskrivning Mark och VA',
        [
          ['10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', true],
          ['10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf', false],
        ],
      ],
    )
  })

  it('heads a group the AF does not name with its number alone', () => {
    assert.strictEqual(groupDocuments(summaries).find((g) => g.key === 'group-6')?.label, '06')
  })

  it('orders change memos by number and keeps every document exactly once', () => {
    const groups = groupDocuments(summaries, titles)
    assert.deepStrictEqual(
      groups[0]?.entries.map((e) => e.name),
      ['KFU 1', 'KFU 2'],
    )
    assert.strictEqual(groups.flatMap((g) => g.entries.flatMap((e) => e.revisions)).length, summaries.length)
  })
})
