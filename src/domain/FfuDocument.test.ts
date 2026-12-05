import { assert, describe, it } from '@effect/vitest'
import { Effect, Schema } from 'effect'
import { type FfuDocumentRef, latestRevisions, parseFilename, revisionKey } from './FfuDocument.ts'

// Real filenames from the sample FFU package (data/ffu).
const cases: ReadonlyArray<{ filename: string; expected: Omit<FfuDocumentRef, 'filename'> }> = [
  {
    filename: '09.1 AF Ekalunds Industriområde.pdf',
    expected: { kind: 'section', code: '09.1', title: 'AF Ekalunds Industriområde', revisedOn: null },
  },
  {
    filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf',
    expected: {
      kind: 'section',
      code: '10.1',
      title: 'Ej prissatt mängdbeskrivning Mark och VA',
      revisedOn: '2025-05-13' as FfuDocumentRef['revisedOn'],
    },
  },
  {
    filename: '13.1 Anbudsformulär Ekalund Industriområde.xlsx',
    expected: { kind: 'section', code: '13.1', title: 'Anbudsformulär Ekalund Industriområde', revisedOn: null },
  },
  {
    filename: 'KFU 2 Ändrings PM 2025-05-21.pdf',
    expected: {
      kind: 'changeMemo',
      code: 'KFU 2',
      title: 'Ändrings PM',
      revisedOn: '2025-05-21' as FfuDocumentRef['revisedOn'],
    },
  },
  {
    filename: 'Eka 3-3 3-6 Dispens odlingsröse.pdf',
    expected: { kind: 'other', code: null, title: 'Eka 3-3 3-6 Dispens odlingsröse', revisedOn: null },
  },
]

describe('parseFilename', () => {
  it.each(cases)('$filename', ({ filename, expected }) => {
    assert.deepStrictEqual(parseFilename(filename), { filename, ...expected })
  })

  it.effect.prop('is total and keeps the filename', [Schema.String], ([filename]) =>
    Effect.sync(() => {
      const ref = parseFilename(filename)
      assert.strictEqual(ref.filename, filename)
      assert.isTrue(ref.kind !== 'section' || ref.code !== null)
    }),
  )
})

describe('latestRevisions', () => {
  it('keeps only the newest revision of each document', () => {
    const refs = [
      '6.3 Avsteg MER Anläggning 23.pdf',
      '6.3 Avsteg MER Anläggning 23 rev. 2025-05-21.pdf',
      '6.3 Avsteg MER Anläggning 23 rev. 2025-05-13.pdf',
      '12.1 Ritningsförteckning rev. 2025-05-13.pdf',
      '12.2 Ritningsförteckning Belysning.pdf',
      'KFU 1 Ändrings PM 2025-05-13.pdf',
      'KFU 2 Ändrings PM 2025-05-21.pdf',
    ].map(parseFilename)

    const latest = latestRevisions(refs)
      .map((ref) => ref.filename)
      .sort()

    assert.deepStrictEqual(latest, [
      '12.1 Ritningsförteckning rev. 2025-05-13.pdf',
      '12.2 Ritningsförteckning Belysning.pdf',
      '6.3 Avsteg MER Anläggning 23 rev. 2025-05-21.pdf',
      'KFU 1 Ändrings PM 2025-05-13.pdf',
      'KFU 2 Ändrings PM 2025-05-21.pdf',
    ])
  })

  it('treats change memos as separate documents, not revisions of each other', () => {
    const [kfu1, kfu2] = ['KFU 1 Ändrings PM 2025-05-13.pdf', 'KFU 2 Ändrings PM 2025-05-21.pdf'].map(parseFilename)
    assert.notStrictEqual(kfu1 && revisionKey(kfu1), kfu2 && revisionKey(kfu2))
  })

  it('normalizes decomposed (macOS) filenames to NFC', () => {
    const decomposed = '13.7 Sysselsättningskrav.pdf'.normalize('NFD')
    const ref = parseFilename(decomposed)
    assert.strictEqual(ref.filename, '13.7 Sysselsättningskrav.pdf')
    assert.strictEqual(ref.title, 'Sysselsättningskrav')
    assert.isTrue(ref.filename.includes('Sysselsättningskrav'))
  })
})
