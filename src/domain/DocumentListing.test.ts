import { assert, describe, it } from '@effect/vitest'
import { entryNumber, groupNumber, parseGroupTitles } from './DocumentListing.ts'

const af = [
  {
    text: [
      'AFB.3 Förfrågningsunderlag',
      'Upphandlingsdokumentet omfattar detta dokument samt till detta dokument',
      'angivna handlingar, se AFB.32.',
      'AFB.32 Förteckning över förfrågningsunderlag',
      'Förfrågningsunderlaget består av följande handlingar:',
      '2. Ändringar i AB 04 som är upptagna i sammanställning i administrativa',
      'föreskrifter, se AFC.111.',
      '6. Särskilda mät- och ersättningsregler',
      '6.1* Mät- och ersättningsregler, MER Anläggning 23 (bifogas ej)',
      '6.3 Avsteg MER Anläggning 23',
      '9. Administrativa föreskrifter, AF',
      '9.1 Administrativa föreskrifter, daterad 2025-04-08',
    ].join('\n'),
  },
  {
    text: [
      'DOKUMENT STATUS',
      'ADMINISTRATIVA FÖRESKRIFTER Upphandlingsdokument',
      'KOD TEXT',
      '10. Ej prissatt mängdförteckning',
      '10.1 Ej prissatt mängdförteckning Mark och VA, daterad 2025-02-13',
      '13. Övriga handlingar',
      '13.1 Anbudsformulär',
      '*) Bifogas ej upphandlingsdokumentet.',
      'AFB.33 Kompletterande förfrågningsunderlag',
      '14. Not a group: the list has ended',
    ].join('\n'),
  },
]

describe('parseGroupTitles', () => {
  it("reads the numbered groups of the AF's list of tender documents, across pages, joining wrapped titles", () => {
    assert.deepStrictEqual(parseGroupTitles(af), [
      {
        number: 2,
        title: 'Ändringar i AB 04 som är upptagna i sammanställning i administrativa föreskrifter, se AFC.111',
      },
      { number: 6, title: 'Särskilda mät- och ersättningsregler' },
      { number: 9, title: 'Administrativa föreskrifter, AF' },
      { number: 10, title: 'Ej prissatt mängdförteckning' },
      { number: 13, title: 'Övriga handlingar' },
    ])
  })

  it('finds nothing in a document without the list', () => {
    assert.deepStrictEqual(parseGroupTitles([{ text: 'AFA.1 Allmän orientering\n1. Inledning' }]), [])
  })
})

describe('groupNumber and entryNumber', () => {
  it('split a section code into its group and its number within the group', () => {
    assert.deepStrictEqual(
      ['09.1', '6.3', '13.10', '13'].map((code) => [groupNumber(code), entryNumber(code)]),
      [
        [9, '1'],
        [6, '3'],
        [13, '10'],
        [13, null],
      ],
    )
  })
})
