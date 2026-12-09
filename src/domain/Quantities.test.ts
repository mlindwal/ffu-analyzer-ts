import { assert, describe, it } from '@effect/vitest'
import { applyGrouping, groupDisciplines, type QuantityDocument, totalsOf, ungroupedItems } from './Quantities.ts'
import type { ParsedItem } from './QuantityItems.ts'

const item = (code: string, text: string, quantity: number, unit: ParsedItem['unit'], page = 1): ParsedItem => ({
  code,
  heading: 'Heading',
  text,
  unit,
  quantity,
  page,
})

const markOchVa: QuantityDocument = {
  documentId: 'doc-101',
  filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf',
  code: '10.1',
  title: 'Ej prissatt mängdbeskrivning Mark och VA',
  parsed: {
    revision: null,
    markedCodes: [],
    unitless: [],
    disciplines: [{ letter: 'P', heading: 'APPARATER, LEDNINGAR M M I RÖRSYSTEM', page: 94 }],
    items: [
      item('PBB.421', 'D150BTG', 680, 'm', 95),
      item('PBB.421', 'D225BTG', 50, 'm', 95),
      item('PBB.421', 'TRUMÖGA 150BTG', 28, 'st', 96),
      item('YHB.1251', 'D315PP', 230, 'm', 122),
    ],
  },
}

const belysning: QuantityDocument = {
  documentId: 'doc-102',
  filename: '10.2 - Ej prissatt mängdbeskrivning Belysning.pdf',
  code: '10.2',
  title: 'Ej prissatt mängdbeskrivning Belysning',
  parsed: {
    revision: null,
    markedCodes: [],
    unitless: [],
    disciplines: [],
    items: [item('SBC.21', '"S6" typ Cetong 127/1300', 63, 'st', 7)],
  },
}

const [pipes, documentation, lighting] = groupDisciplines([markOchVa, belysning])

describe('groupDisciplines', () => {
  it("groups items by the document's own discipline headings, else by document, numbering items across documents", () => {
    assert.deepStrictEqual(
      [pipes, documentation, lighting].map((d) => [d?.key, d?.heading, d?.items.map((i) => i.id)]),
      [
        ['10.1-P', 'Apparater, ledningar m m i rörsystem', [1, 2, 3]],
        ['10.1-all', 'Mark och VA', [4]],
        ['10.2-all', 'Belysning', [5]],
      ],
    )
  })
})

describe('applyGrouping', () => {
  it('adds up the grouped items per unit and ignores ids that are unknown or already counted', () => {
    if (pipes === undefined) return assert.fail('no pipes discipline')
    const { discipline, dropped } = applyGrouping(pipes, {
      name: 'Pipes and utilities',
      materials: [
        { name: 'Concrete pipes', description: 'Pipes', itemIds: [1, 2, 99] },
        { name: 'Culvert ends', description: 'Ends', itemIds: [3, 1] },
        { name: 'Nothing real', description: 'Invented', itemIds: [42] },
      ],
    })
    assert.strictEqual(dropped, 3)
    assert.strictEqual(discipline.name, 'Pipes and utilities')
    assert.deepStrictEqual(
      discipline.materials.map((m) => [m.name, m.itemIds, m.totals]),
      [
        ['Concrete pipes', [1, 2], [{ unit: 'm', quantity: 730 }]],
        ['Culvert ends', [3], [{ unit: 'st', quantity: 28 }]],
      ],
    )
    assert.deepStrictEqual(ungroupedItems(discipline), [])
  })

  it('keeps the document heading when the model gives no name, and leaves ungrouped items listed', () => {
    if (pipes === undefined) return assert.fail('no pipes discipline')
    const { discipline } = applyGrouping(pipes, { name: ' ', materials: [] })
    assert.strictEqual(discipline.name, 'Apparater, ledningar m m i rörsystem')
    assert.lengthOf(ungroupedItems(discipline), 3)
  })
})

describe('totalsOf', () => {
  it('keeps units apart and rounds away floating-point noise', () => {
    const [first] = groupDisciplines([
      {
        ...belysning,
        parsed: {
          revision: null,
          markedCodes: [],
          unitless: [],
          disciplines: [],
          items: [item('A.1', 'a', 0.1, 'ton'), item('A.1', 'b', 0.2, 'ton'), item('A.1', 'c', 2, 'm2')],
        },
      },
    ])
    assert.deepStrictEqual(totalsOf(first?.items ?? []), [
      { unit: 'ton', quantity: 0.3 },
      { unit: 'm2', quantity: 2 },
    ])
  })
})
