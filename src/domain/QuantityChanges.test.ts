import { assert, describe, it } from '@effect/vitest'
import { Effect, Schema } from 'effect'
import { diffRevisions, type RevisionSource, unmarkedChanges } from './QuantityChanges.ts'
import { type ParsedItem, type ParsedQuantities, QuantityUnit, type UnitlessLine } from './QuantityItems.ts'

const item = (code: string, text: string, quantity: number, unit: QuantityUnit, page: number): ParsedItem => ({
  code,
  heading: `${code} heading`,
  text,
  unit,
  quantity,
  page,
})

const parsed = (
  items: ReadonlyArray<ParsedItem>,
  extra: Partial<Pick<ParsedQuantities, 'revision' | 'markedCodes' | 'unitless'>> = {},
): ParsedQuantities => ({ items, disciplines: [], revision: null, markedCodes: [], unitless: [], ...extra })

const original = (items: ReadonlyArray<ParsedItem>): RevisionSource => ({
  document: { documentId: 'old', filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf', revisedOn: null },
  parsed: parsed(items),
})

const revisionA = (
  items: ReadonlyArray<ParsedItem>,
  markedCodes: ReadonlyArray<string>,
  unitless: ReadonlyArray<UnitlessLine> = [],
): RevisionSource => ({
  document: {
    documentId: 'new',
    filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf',
    revisedOn: '2025-05-13',
  },
  parsed: parsed(items, { revision: 'A', markedCodes, unitless }),
})

describe('diffRevisions', () => {
  it('pairs items by code, text and unit, and totals each changed code over all its items', () => {
    const changes = diffRevisions(
      original([
        item('CEC.3111', 'Fall A', 21000, 'm3', 52),
        item('CEC.3111', 'Fall B', 5110, 'm3', 52),
        item('CBC.112', 'Fall A', 26159, 'm3', 44),
        item('PBB.421', 'D150BTG', 680, 'm', 95),
      ]),
      revisionA(
        [
          item('CBC.112', 'Fall A', 26159, 'm3', 44),
          item('CBC.112', 'Bergs överyta, bergschaktdjup < 1,0m', 8650, 'm2', 44),
          item('CEC.3111', 'Fall A', 24900, 'm3', 52),
          item('CEC.3111', 'Fall B', 1210, 'm3', 52),
          item('PBB.421', 'D150BTG', 680, 'm', 95),
        ],
        ['CBC.112', 'CEC.3111'],
      ),
    )
    assert.deepStrictEqual(
      changes.codes.map((code) => [
        code.code,
        code.items.map((change) => [change.text, change.before?.quantity ?? null, change.after?.quantity ?? null]),
        code.totals,
      ]),
      [
        [
          'CBC.112',
          [['Bergs överyta, bergschaktdjup < 1,0m', null, 8650]],
          [
            { unit: 'm2', before: 0, after: 8650 },
            { unit: 'm3', before: 26159, after: 26159 },
          ],
        ],
        [
          'CEC.3111',
          [
            ['Fall A', 21000, 24900],
            ['Fall B', 5110, 1210],
          ],
          [{ unit: 'm3', before: 26110, after: 26110 }],
        ],
      ],
    )
    assert.strictEqual(changes.revision, 'A')
    assert.strictEqual(unmarkedChanges(changes), 0)
  })

  it('counts a split the revision did not mark, as DCK.252 in 10.1 rev. A', () => {
    const text = 'Avser ER3 utförs med F-lager 0-90 tjocklek 200mm'
    const changes = diffRevisions(
      original([item('DCK.252', text, 2320, 'm3', 71)]),
      revisionA(
        [item('DCK.252', `${text} Fall A`, 2000, 'm3', 71), item('DCK.252', `${text} Fall B`, 320, 'm3', 71)],
        [],
      ),
    )
    assert.deepStrictEqual(
      changes.codes[0]?.items.map((change) => [change.before?.quantity ?? null, change.after?.quantity ?? null]),
      [
        [null, 2000],
        [null, 320],
        [2320, null],
      ],
    )
    assert.deepStrictEqual(changes.codes[0]?.totals, [{ unit: 'm3', before: 2320, after: 2320 }])
    assert.strictEqual(unmarkedChanges(changes), 3)
  })

  it('takes the unit of a line that lost it from the previous revision, as CEB.11222 in 10.1 rev. A', () => {
    const changes = diffRevisions(
      original([
        item('CEB.11222', 'Fall A', 8224, 'm3', 46),
        item('CEB.11222', 'Fall A krossat berg', 10700, 'm3', 46),
      ]),
      revisionA(
        [],
        ['CEB.11222'],
        [{ code: 'CEB.11222', heading: 'CEB.11222 heading', text: 'Fall A', quantity: 18924, page: 47 }],
      ),
    )
    assert.deepStrictEqual(
      changes.codes[0]?.items.map((change) => [change.text, change.after?.quantity ?? null, change.unitAssumed]),
      [
        ['Fall A', 18924, true],
        ['Fall A krossat berg', null, false],
      ],
    )
    assert.deepStrictEqual(changes.codes[0]?.totals, [{ unit: 'm3', before: 18924, after: 18924 }])
  })

  it.effect.prop(
    'finds no change between a list and itself',
    [
      Schema.Array(
        Schema.Struct({
          code: Schema.Literals(['CEC.3111', 'DCB.212', 'PBB.421']),
          text: Schema.Literals(['Fall A', 'Fall B', '']),
          unit: QuantityUnit,
          quantity: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100000 })),
        }),
      ),
    ],
    ([rows]) =>
      Effect.sync(() => {
        const items = rows.map((row) => item(row.code, row.text, row.quantity, row.unit, 1))
        assert.deepStrictEqual(diffRevisions(original(items), revisionA(items, [])).codes, [])
      }),
  )
})
